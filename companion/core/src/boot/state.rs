//! Where the boot stands: its state, one of a closed set, and the context
//! the statechart's actions record and its guards read.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use serde::Serialize;

use crate::host::{EnginePorts, PortChange, PortDiagnosis, ServiceStatus};

/// The statechart's states. `Ready` and `Stopped` are final.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BootState {
    /// Finding the engine and starting its process.
    Preparing,
    /// The engine runs and starts its services.
    Starting,
    /// The engine holds the boot on a port it cannot bind, until the person
    /// decides what to do.
    PortConflict(PortConflict),
    /// Handed off to the app with every service up.
    Ready,
    /// Handed off to the app with an optional service down.
    Degraded,
    /// The boot failed; the person may try again.
    Failed,
    /// Asked the engine to stop, waiting for it to exit.
    Stopping,
    Stopped,
}

/// The steps of a port conflict.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum PortConflict {
    /// The person is shown the diagnosis and chooses retry or change port.
    Deciding,
    /// The engine was asked to check the port again.
    Retrying,
    /// The person is warned that existing browser sources stop working.
    ConfirmingChange,
    /// The engine was asked for a new browser source port.
    Changing,
    /// The new browser source URLs are shown to copy, while the engine
    /// keeps booting.
    ShowingUrls,
}

impl BootState {
    /// A final state takes no more events: the boot is over.
    pub fn is_final(self) -> bool {
        matches!(self, BootState::Ready | BootState::Stopped)
    }
}

/// The statechart's own names, so errors read like the chart.
impl fmt::Display for BootState {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            BootState::Preparing => "preparing",
            BootState::Starting => "starting",
            BootState::PortConflict(PortConflict::Deciding) => "port_conflict.deciding",
            BootState::PortConflict(PortConflict::Retrying) => "port_conflict.retrying",
            BootState::PortConflict(PortConflict::ConfirmingChange) => {
                "port_conflict.confirming_change"
            }
            BootState::PortConflict(PortConflict::Changing) => "port_conflict.changing",
            BootState::PortConflict(PortConflict::ShowingUrls) => "port_conflict.showing_urls",
            BootState::Ready => "ready",
            BootState::Degraded => "degraded",
            BootState::Failed => "failed",
            BootState::Stopping => "stopping",
            BootState::Stopped => "stopped",
        })
    }
}

/// Why the boot failed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum BootFailure {
    /// The engine's process could not be started.
    SpawnFailed { reason: String },
    /// A required service, or the orchestrator itself (`service` unset),
    /// failed. `diagnosis` is set when the cause is a port.
    ServiceFailed {
        service: Option<String>,
        message: String,
        diagnosis: Option<PortDiagnosis>,
    },
    /// The engine exited before the boot finished.
    EngineExited { reason: String },
    /// The engine did not become ready in time.
    StartupTimedOut,
}

/// What the conflict view adds to the diagnosis after a step that did not
/// resolve it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum ConflictNotice {
    /// The engine checked again and the port is still unavailable; the
    /// diagnosis shown is the new one.
    FreshDiagnosis,
    /// The engine did not answer the retry in time.
    RetryTimedOut,
    /// The engine did not answer the port change in time.
    ChangeTimedOut,
}

/// What the boot has learned so far.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct BootContext {
    /// Each service's last reported status.
    pub services: BTreeMap<String, ServiceStatus>,
    /// Services that reported a failure and have not been healthy since.
    pub failed_services: BTreeSet<String>,
    /// The ports the engine reported with `ready`, when it reports them.
    pub ports: Option<EnginePorts>,
    /// The port the engine holds the boot on, or last held it on.
    pub conflict: Option<PortDiagnosis>,
    pub notice: Option<ConflictNotice>,
    /// The browser source port the engine replaced: the old and new port.
    pub port_change: Option<PortChange>,
    /// The browser source URLs in use before a port change.
    pub browser_source_urls: Vec<String>,
    /// `browser_source_urls` on the new port, one for each.
    pub new_source_urls: Vec<String>,
    /// The engine reported ready while the new URLs were showing.
    pub ready_pending: bool,
    pub failure: Option<BootFailure>,
}

impl BootContext {
    /// A fresh boot that knows which browser source URLs are in use.
    pub fn with_browser_source_urls(browser_source_urls: Vec<String>) -> Self {
        BootContext {
            browser_source_urls,
            ..BootContext::default()
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Boot {
    pub state: BootState,
    pub context: BootContext,
}
