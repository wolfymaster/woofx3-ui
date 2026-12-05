//! Performs a boot's effects on the engine sidecar.
//!
//! The sidecar supervises the orchestrator's process on its own: it starts it
//! when launched, restarts it after a failure, and closes its stdin and kills
//! its tree when cancelled. So starting the engine is already done when the
//! boot asks for it, and the window still opens the app from
//! `LocalEngineSession`, so the hand-off needs nothing more. The effects that
//! would take the process away from the sidecar's supervision, and the
//! person-facing ones no window asks for yet, are refused as not wired
//! rather than pretended.

use tokio::sync::mpsc;

use super::sidecar::EngineCommand;
use crate::boot::{BootEffect, BootEffects, BootError};

pub struct SidecarBootEffects {
    commands: mpsc::UnboundedSender<EngineCommand>,
}

impl SidecarBootEffects {
    /// Sends commands on the sidecar's command channel.
    pub fn new(commands: mpsc::UnboundedSender<EngineCommand>) -> Self {
        SidecarBootEffects { commands }
    }
}

impl BootEffects for SidecarBootEffects {
    fn perform(&mut self, effect: BootEffect) -> Result<(), BootError> {
        let refused = |reason: &str| BootError::EffectFailed {
            effect: effect.name(),
            reason: reason.to_string(),
        };
        match effect {
            BootEffect::SendCommand(command) => self
                .commands
                .send(command)
                .map_err(|_| refused("the engine sidecar has stopped")),
            BootEffect::SpawnEngine | BootEffect::HandOffToApp { .. } => Ok(()),
            BootEffect::CloseEngineStdin | BootEffect::KillEngine => {
                Err(refused("the engine sidecar owns the process; not wired"))
            }
            BootEffect::OpenDebugOverlay => Err(refused("no window asks for it yet; not wired")),
            BootEffect::RestartOptionalServices => {
                Err(refused("the engine has no command for it; not wired"))
            }
            BootEffect::ArmTimer(_) | BootEffect::DisarmTimer(_) => {
                Err(refused("timers are the boot driver's own"))
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use tokio_util::sync::CancellationToken;

    use super::*;
    use crate::boot::{run_boot, BootContext, BootDriver, BootTimeouts, BootTimer};
    use crate::clock::SystemClock;

    /// The desktop host runs the boot this way on a multi-threaded runtime,
    /// which needs the run to be `Send`.
    #[tokio::test]
    async fn test_sidecar_boot_runs_as_a_spawned_task() {
        let (commands, _sent) = mpsc::unbounded_channel();
        let (_events, inbox) = mpsc::unbounded_channel();
        let driver = BootDriver::start(
            BootContext::default(),
            BootTimeouts::default(),
            Arc::new(SystemClock),
            SidecarBootEffects::new(commands),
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
    async fn test_sidecar_boot_effects_send_commands_and_refuse_what_is_not_wired() {
        let (commands, mut sent) = mpsc::unbounded_channel();
        let mut effects = SidecarBootEffects::new(commands);
        effects
            .perform(BootEffect::SendCommand(EngineCommand::ChangePort))
            .expect("sent");
        assert_eq!(sent.recv().await, Some(EngineCommand::ChangePort));
        for performed in [
            BootEffect::SpawnEngine,
            BootEffect::HandOffToApp { degraded: true },
        ] {
            assert_eq!(effects.perform(performed), Ok(()), "{performed:?}");
        }
        for refused in [
            BootEffect::CloseEngineStdin,
            BootEffect::KillEngine,
            BootEffect::OpenDebugOverlay,
            BootEffect::RestartOptionalServices,
            BootEffect::ArmTimer(BootTimer::StartupTimeout),
            BootEffect::DisarmTimer(BootTimer::StartupTimeout),
        ] {
            assert!(
                matches!(
                    effects.perform(refused),
                    Err(BootError::EffectFailed { .. })
                ),
                "{refused:?}"
            );
        }
        drop(sent);
        assert!(matches!(
            effects.perform(BootEffect::SendCommand(EngineCommand::Retry)),
            Err(BootError::EffectFailed { .. })
        ));
    }
}
