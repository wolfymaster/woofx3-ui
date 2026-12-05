//! What moves the boot: the engine process, its status lines, the person,
//! and the timers the states arm.

use serde::Deserialize;

use crate::host::StatusEvent;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BootEvent {
    Engine(EngineEvent),
    User(UserCommand),
    Timer(BootTimer),
}

/// What the engine sidecar reports.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EngineEvent {
    Spawned,
    SpawnFailed {
        reason: String,
    },
    Exited {
        reason: String,
    },
    /// One status line the orchestrator wrote.
    Status(StatusEvent),
}

/// What the person asks for. The window sends these (`boot_command`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum UserCommand {
    Retry,
    ChangePort,
    ConfirmChange,
    Back,
    UrlsAcknowledged,
    OpenDiagnostics,
    Quit,
}

/// The timers states arm on entry and disarm on exit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum BootTimer {
    StartupTimeout,
    RetryTimeout,
    ChangeTimeout,
    StopGrace,
}

impl BootEvent {
    /// The event's name in the statechart.
    pub fn name(&self) -> &'static str {
        match self {
            BootEvent::Engine(EngineEvent::Spawned) => "engine.spawned",
            BootEvent::Engine(EngineEvent::SpawnFailed { .. }) => "engine.spawn_failed",
            BootEvent::Engine(EngineEvent::Exited { .. }) => "engine.exited",
            BootEvent::Engine(EngineEvent::Status(status)) => match status {
                StatusEvent::Service { .. } => "status.service",
                StatusEvent::Ready { .. } => "status.ready",
                StatusEvent::Stopped => "status.stopped",
                StatusEvent::Error { .. } => "status.failure",
                StatusEvent::NeedsDecision(_) => "status.needs_decision",
                StatusEvent::ConflictCleared => "status.conflict_cleared",
                StatusEvent::PortChanged(_) => "status.port_changed",
            },
            BootEvent::User(command) => match command {
                UserCommand::Retry => "user.retry",
                UserCommand::ChangePort => "user.change_port",
                UserCommand::ConfirmChange => "user.confirm_change",
                UserCommand::Back => "user.back",
                UserCommand::UrlsAcknowledged => "user.urls_acknowledged",
                UserCommand::OpenDiagnostics => "user.open_diagnostics",
                UserCommand::Quit => "user.quit",
            },
            BootEvent::Timer(timer) => match timer {
                BootTimer::StartupTimeout => "after startupTimeout",
                BootTimer::RetryTimeout => "after retryTimeout",
                BootTimer::ChangeTimeout => "after changeTimeout",
                BootTimer::StopGrace => "after stopGrace",
            },
        }
    }
}
