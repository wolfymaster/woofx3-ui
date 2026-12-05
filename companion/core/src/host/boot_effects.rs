//! Performs a boot's effects on the engine sidecar and the window.
//!
//! The sidecar supervises the orchestrator's process on its own: it starts
//! it when launched, starts it again after a failure, and on a stop request
//! closes its stdin and kills its tree once its stop grace is over. So the
//! boot's first `SpawnEngine` is already done when the boot asks for it, and
//! a later one (the person retrying a failed boot) is a restart request.
//! `CloseEngineStdin` is the sidecar's stop request. `KillEngine` needs
//! nothing more: the sidecar kills the tree itself, at its stop grace on a
//! stop and before it starts the engine again on a restart. The window opens
//! the app from the boot's view, so the hand-off needs nothing either.

use std::sync::Arc;

use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

use super::sidecar::{EngineCommand, RestartRequest};
use crate::boot::{BootEffect, BootEffects, BootError};

/// The window, as far as the boot acts on it.
pub trait BootWindow: Send + Sync {
    /// Shows the developer overlay. The error says why it could not be.
    fn open_debug_overlay(&self) -> Result<(), String>;
}

pub struct SidecarBootEffects {
    commands: mpsc::UnboundedSender<EngineCommand>,
    restarts: mpsc::UnboundedSender<RestartRequest>,
    /// The sidecar's stop request: closes the orchestrator's stdin.
    engine_stop: CancellationToken,
    window: Arc<dyn BootWindow>,
    /// The sidecar started the engine for the boot's first spawn.
    first_spawn_done: bool,
}

impl SidecarBootEffects {
    /// Acts on the sidecar through its command and restart channels and its
    /// stop token, and on `window`.
    pub fn new(
        commands: mpsc::UnboundedSender<EngineCommand>,
        restarts: mpsc::UnboundedSender<RestartRequest>,
        engine_stop: CancellationToken,
        window: Arc<dyn BootWindow>,
    ) -> Self {
        SidecarBootEffects {
            commands,
            restarts,
            engine_stop,
            window,
            first_spawn_done: false,
        }
    }
}

impl BootEffects for SidecarBootEffects {
    fn perform(&mut self, effect: BootEffect) -> Result<(), BootError> {
        let failed = |reason: &str| BootError::EffectFailed {
            effect: effect.name(),
            reason: reason.to_string(),
        };
        match effect {
            BootEffect::SendCommand(command) => self
                .commands
                .send(command)
                .map_err(|_| failed("the engine sidecar has stopped")),
            BootEffect::SpawnEngine if !self.first_spawn_done => {
                self.first_spawn_done = true;
                Ok(())
            }
            BootEffect::SpawnEngine => self
                .restarts
                .send(RestartRequest)
                .map_err(|_| failed("the engine sidecar has stopped")),
            BootEffect::CloseEngineStdin => {
                self.engine_stop.cancel();
                Ok(())
            }
            BootEffect::KillEngine | BootEffect::HandOffToApp { .. } => Ok(()),
            BootEffect::OpenDebugOverlay => self
                .window
                .open_debug_overlay()
                .map_err(|reason| failed(&reason)),
            BootEffect::ArmTimer(_) | BootEffect::DisarmTimer(_) => {
                Err(failed("timers are the boot driver's own"))
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicUsize, Ordering};

    use super::*;
    use crate::boot::{run_boot, BootContext, BootDriver, BootTimeouts, BootTimer};
    use crate::clock::SystemClock;

    /// Counts the overlays it was asked to open; refuses them when `broken`.
    #[derive(Default)]
    struct FakeWindow {
        overlays: AtomicUsize,
        broken: bool,
    }

    impl BootWindow for FakeWindow {
        fn open_debug_overlay(&self) -> Result<(), String> {
            if self.broken {
                return Err("the window is gone".to_string());
            }
            self.overlays.fetch_add(1, Ordering::SeqCst);
            Ok(())
        }
    }

    struct Sidecar {
        commands: mpsc::UnboundedReceiver<EngineCommand>,
        restarts: mpsc::UnboundedReceiver<RestartRequest>,
        engine_stop: CancellationToken,
    }

    fn effects(window: Arc<dyn BootWindow>) -> (SidecarBootEffects, Sidecar) {
        let (commands_tx, commands) = mpsc::unbounded_channel();
        let (restarts_tx, restarts) = mpsc::unbounded_channel();
        let engine_stop = CancellationToken::new();
        (
            SidecarBootEffects::new(commands_tx, restarts_tx, engine_stop.clone(), window),
            Sidecar {
                commands,
                restarts,
                engine_stop,
            },
        )
    }

    /// The desktop host runs the boot this way on a multi-threaded runtime,
    /// which needs the run to be `Send`.
    #[tokio::test]
    async fn test_sidecar_boot_runs_as_a_spawned_task() {
        let (effects, _sidecar) = effects(Arc::new(FakeWindow::default()));
        let (_events, inbox) = mpsc::unbounded_channel();
        let driver = BootDriver::start(
            BootContext::default(),
            BootTimeouts::default(),
            Arc::new(SystemClock),
            effects,
        )
        .expect("started");
        let cancel = CancellationToken::new();
        let run = tokio::spawn(run_boot(
            driver,
            inbox,
            cancel.clone(),
            |_view| {},
            |_error| {},
        ));
        cancel.cancel();
        run.await.expect("the run ends once cancelled");
    }

    #[tokio::test]
    async fn test_sidecar_boot_effects_act_on_the_sidecar_and_the_window() {
        let window = Arc::new(FakeWindow::default());
        let (mut effects, mut sidecar) = effects(window.clone());

        effects
            .perform(BootEffect::SendCommand(EngineCommand::ChangePort))
            .expect("sent");
        assert_eq!(
            sidecar.commands.recv().await,
            Some(EngineCommand::ChangePort)
        );

        effects.perform(BootEffect::SpawnEngine).expect("first");
        assert!(
            sidecar.restarts.try_recv().is_err(),
            "the sidecar spawns first itself"
        );
        effects.perform(BootEffect::SpawnEngine).expect("again");
        assert_eq!(sidecar.restarts.recv().await, Some(RestartRequest));

        for done in [
            BootEffect::KillEngine,
            BootEffect::HandOffToApp { degraded: true },
        ] {
            assert_eq!(effects.perform(done), Ok(()), "{done:?}");
        }

        effects
            .perform(BootEffect::OpenDebugOverlay)
            .expect("opened");
        assert_eq!(window.overlays.load(Ordering::SeqCst), 1);

        assert!(!sidecar.engine_stop.is_cancelled());
        effects.perform(BootEffect::CloseEngineStdin).expect("stop");
        assert!(sidecar.engine_stop.is_cancelled());

        for timer in [
            BootEffect::ArmTimer(BootTimer::StartupTimeout),
            BootEffect::DisarmTimer(BootTimer::StartupTimeout),
        ] {
            assert!(
                matches!(effects.perform(timer), Err(BootError::EffectFailed { .. })),
                "{timer:?}"
            );
        }
    }

    #[test]
    fn test_sidecar_boot_effects_fail_once_the_sidecar_or_window_is_gone() {
        let window = Arc::new(FakeWindow {
            broken: true,
            ..FakeWindow::default()
        });
        let (mut effects, sidecar) = effects(window);
        effects.perform(BootEffect::SpawnEngine).expect("first");
        drop(sidecar);
        for refused in [
            BootEffect::SendCommand(EngineCommand::Retry),
            BootEffect::SpawnEngine,
            BootEffect::OpenDebugOverlay,
        ] {
            assert!(
                matches!(
                    effects.perform(refused),
                    Err(BootError::EffectFailed { .. })
                ),
                "{refused:?}"
            );
        }
    }
}
