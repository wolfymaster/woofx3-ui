//! What a transition asks the outside world to do.

use super::event::BootTimer;
use crate::host::EngineCommand;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BootEffect {
    /// Find the engine release and start its orchestrator.
    SpawnEngine,
    /// Write a command to the orchestrator's stdin.
    SendCommand(EngineCommand),
    /// Ask the orchestrator to stop: closing its stdin is the stop request.
    CloseEngineStdin,
    /// Kill the orchestrator's process tree.
    KillEngine,
    ArmTimer(BootTimer),
    DisarmTimer(BootTimer),
    /// Open the app. `degraded` when an optional service is down.
    HandOffToApp {
        degraded: bool,
    },
    OpenDebugOverlay,
    /// Start the optional services that are down again.
    RestartOptionalServices,
}

impl BootEffect {
    /// The effect's name, for errors.
    pub fn name(self) -> &'static str {
        match self {
            BootEffect::SpawnEngine => "spawn the engine",
            BootEffect::SendCommand(_) => "send a command to the engine",
            BootEffect::CloseEngineStdin => "close the engine's stdin",
            BootEffect::KillEngine => "kill the engine",
            BootEffect::ArmTimer(_) => "arm a timer",
            BootEffect::DisarmTimer(_) => "disarm a timer",
            BootEffect::HandOffToApp { .. } => "hand off to the app",
            BootEffect::OpenDebugOverlay => "open the debug overlay",
            BootEffect::RestartOptionalServices => "restart the optional services",
        }
    }
}
