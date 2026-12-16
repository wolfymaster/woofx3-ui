//! Runs the boot machine: owns the boot, keeps the timers its states arm on
//! the injected clock, and hands every other effect to an executor.

use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::Duration;

use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

use super::effect::BootEffect;
use super::event::{BootEvent, BootTimer};
use super::machine::{start, step, BootError};
use super::state::{Boot, BootContext};
use super::view::BootView;
use crate::clock::{millis, Clock, EpochMillis};

/// How long each timer the boot arms runs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BootTimeouts {
    /// From the engine's start to its ready. A cold first start on a slow
    /// Windows machine migrates the database and starts every service,
    /// which has taken minutes.
    pub startup: Duration,
    /// For the engine to answer a retry of a held port.
    pub retry: Duration,
    /// For the engine to answer a browser source port change.
    pub change: Duration,
    /// From the stop request to killing the process tree. Matches the
    /// sidecar's own stop grace.
    pub stop_grace: Duration,
}

impl Default for BootTimeouts {
    fn default() -> Self {
        BootTimeouts {
            startup: Duration::from_secs(300),
            retry: Duration::from_secs(15),
            change: Duration::from_secs(15),
            stop_grace: Duration::from_secs(35),
        }
    }
}

impl BootTimeouts {
    fn of(&self, timer: BootTimer) -> Duration {
        match timer {
            BootTimer::StartupTimeout => self.startup,
            BootTimer::RetryTimeout => self.retry,
            BootTimer::ChangeTimeout => self.change,
            BootTimer::StopGrace => self.stop_grace,
        }
    }
}

/// Performs the effects the driver does not keep itself: every one but the
/// timers.
// stylegate:ignore ANY-ABS-003 reason="the seam between the Tauri-free boot and the engine sidecar, so the driver is tested against a fake executor"
pub trait BootEffects {
    fn perform(&mut self, effect: BootEffect) -> Result<(), BootError>;
}

pub struct BootDriver<E> {
    boot: Boot,
    timeouts: BootTimeouts,
    clock: Arc<dyn Clock>,
    /// Each armed timer's deadline.
    timers: BTreeMap<BootTimer, EpochMillis>,
    effects: E,
}

impl<E: BootEffects> BootDriver<E> {
    /// Starts a boot from `context`, performing its first effects.
    pub fn start(
        context: BootContext,
        timeouts: BootTimeouts,
        clock: Arc<dyn Clock>,
        effects: E,
    ) -> Result<Self, BootError> {
        let (boot, first) = start(context);
        let mut driver = BootDriver {
            boot,
            timeouts,
            clock,
            timers: BTreeMap::new(),
            effects,
        };
        driver.perform(first)?;
        Ok(driver)
    }

    /// Takes `event`. A refused event changes nothing. When an effect fails
    /// the transition has still happened, and the rest of its effects are
    /// still performed, so timers stay in step with the state.
    pub fn handle(&mut self, event: &BootEvent) -> Result<(), BootError> {
        let (boot, effects) = step(&self.boot, event)?;
        self.boot = boot;
        self.perform(effects)
    }

    pub fn boot(&self) -> &Boot {
        &self.boot
    }

    pub fn view(&self) -> BootView {
        BootView::of(&self.boot)
    }

    pub fn is_finished(&self) -> bool {
        self.boot.state.is_final()
    }

    /// When the next armed timer fires.
    pub fn next_deadline(&self) -> Option<EpochMillis> {
        self.timers.values().min().copied()
    }

    /// The armed timer with the earliest deadline at or before now, disarmed.
    pub fn take_due_timer(&mut self) -> Option<BootTimer> {
        let now = self.clock.now();
        let (timer, _) = self
            .timers
            .iter()
            .filter(|(_, deadline)| **deadline <= now)
            .min_by_key(|(_, deadline)| **deadline)?;
        let timer = *timer;
        self.timers.remove(&timer);
        Some(timer)
    }

    fn perform(&mut self, effects: Vec<BootEffect>) -> Result<(), BootError> {
        let mut first_failure = None;
        for effect in effects {
            let performed = match effect {
                BootEffect::ArmTimer(timer) => {
                    let deadline = self
                        .clock
                        .now()
                        .saturating_add(millis(self.timeouts.of(timer)));
                    self.timers.insert(timer, deadline);
                    Ok(())
                }
                BootEffect::DisarmTimer(timer) => {
                    self.timers.remove(&timer);
                    Ok(())
                }
                other => self.effects.perform(other),
            };
            if let Err(err) = performed {
                first_failure.get_or_insert(err);
            }
        }
        first_failure.map_or(Ok(()), Err)
    }
}

/// Feeds `events` and the driver's timers to the driver until the boot is
/// over, `events` closes or `cancel` fires. Every new view goes to
/// `view_changed`, the first one included, and every event the machine
/// refused or effect that failed to `refused`.
pub async fn run_boot<E: BootEffects>(
    mut driver: BootDriver<E>,
    mut events: mpsc::UnboundedReceiver<BootEvent>,
    cancel: CancellationToken,
    mut view_changed: impl FnMut(&BootView),
    mut refused: impl FnMut(&BootError),
) {
    let mut shown = driver.view();
    view_changed(&shown);
    while !driver.is_finished() {
        let deadline = driver.next_deadline();
        let clock = Arc::clone(&driver.clock);
        let timer_due = async move {
            match deadline {
                Some(deadline) => clock.sleep_until(deadline).await,
                None => std::future::pending().await,
            }
        };
        let event = tokio::select! {
            _ = cancel.cancelled() => return,
            event = events.recv() => match event {
                Some(event) => event,
                None => return,
            },
            _ = timer_due => match driver.take_due_timer() {
                Some(timer) => BootEvent::Timer(timer),
                // The clock moved back while sleeping; wait again.
                None => continue,
            },
        };
        if let Err(err) = driver.handle(&event) {
            refused(&err);
        }
        let view = driver.view();
        if view != shown {
            view_changed(&view);
            shown = view;
        }
    }
}

#[cfg(test)]
#[path = "driver_tests.rs"]
mod tests;
