//! The window's contract: every value the host sends the window, as a
//! command result or an event, the event names, the commands the window may
//! call and their arguments. With the `ts` feature, the window's TypeScript
//! types are generated from these (`bindings`), so serde's attributes here
//! decide the wire shape for both.

#[cfg(feature = "ts")]
mod bindings;
mod command_args;
mod command_names;
mod debug;
mod debug_collect;
mod startup;
#[cfg(test)]
mod wire_tests;

use serde::Serialize;

use crate::host::{EnginePhase, EngineStatus, HostModeKind, LocalSession, StopCause};

#[cfg(feature = "ts")]
pub use bindings::{window_bindings, BINDINGS_FILE};
pub use command_args::{
    BootCommandArgs, ChooseHostModeArgs, ConfirmAddressArgs, EnqueueShoutoutArgs,
    FinishAppLinkArgs, OpenExternalUrlArgs, OpenTwitchSignInArgs, RemoveShoutoutArgs,
    ReorderShoutoutsArgs, SetEndpointEnabledArgs, SetSharePasswordArgs, TestEndpointArgs,
    UseDiscoveredArgs,
};
pub use debug::{
    take_debug_snapshot, DebugApp, DebugEngine, DebugLogFile, DebugLogLine, DebugPaths, DebugPhase,
    DebugProbe, DebugReady, DebugService, DebugServiceStatus, DebugSession, DebugSessionKind,
    DebugSnapshot, EngineDebugInput,
};
pub use debug_collect::ReadyProbe;
pub use startup::{StartupProgress, StartupStage, StartupStep, StartupTrouble, StepState};

/// The largest integer a JavaScript number holds exactly, 2^53 - 1
/// (`Number.MAX_SAFE_INTEGER`). The window's bindings type every integer
/// the host sends as `number`, so none may exceed it; a value that could
/// must be sent as a string instead.
pub const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;

macro_rules! command_name_list {
    ($($name:ident($args:ty) -> $result:ty),* $(,)?) => {
        &[$(stringify!($name)),*]
    };
}

/// Every command a window may call, in the order the host registers them.
pub const COMMAND_NAMES: &[&str] = crate::with_command_names!(command_name_list);

/// The mode this app runs in, and whether the streamer chose it. Until they
/// have, it runs its build's default and the dashboard asks.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct HostModeView {
    pub mode: HostModeKind,
    pub chosen: bool,
}

/// What the dashboard needs to decide whether to make this computer the
/// companion of the instance it is signed in to, and to ask Convex to.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct CompanionLinkStatus {
    /// The instance this computer is the confirmed companion of, if any.
    pub linked: Option<LinkedInstance>,
    pub installation_id: String,
    pub device_name: String,
    pub companion_version: String,
}

/// A confirmed pairing's instance. `instance_id` is missing only for a
/// pairing stored before the id was kept, until Convex next names it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct LinkedInstance {
    pub instance_id: Option<String>,
    pub instance_name: String,
}

/// A fresh companion token, held by the host until the link finishes. Only
/// its hash leaves the host, with the details Convex records beside it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AppLinkStart {
    pub token_hash: String,
    pub installation_id: String,
    pub device_name: String,
    pub companion_version: String,
}

/// Whether this computer is linked to an instance as its companion.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum CompanionState {
    Starting,
    /// A stored token exists but Convex has not answered yet, so whether it
    /// is still paired cannot be told.
    Offline,
    Unpaired,
    #[serde(rename_all = "camelCase")]
    Paired {
        instance_name: String,
        cloud_connected: bool,
    },
    Error {
        message: String,
    },
}

impl CompanionState {
    /// The one-line summary on the tray menu.
    pub fn tray_label(&self) -> String {
        match self {
            CompanionState::Starting => "Starting…".to_string(),
            CompanionState::Offline => "Offline".to_string(),
            CompanionState::Unpaired | CompanionState::Error { .. } => "Not paired".to_string(),
            CompanionState::Paired {
                instance_name,
                cloud_connected: true,
            } => format!("Paired with {instance_name}"),
            CompanionState::Paired {
                cloud_connected: false,
                ..
            } => "Offline".to_string(),
        }
    }
}

/// Where the link stands, plus the update waiting to be installed, if any.
/// The link state's fields sit at the top level next to `update`.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct WindowState {
    #[serde(flatten)]
    pub state: CompanionState,
    pub update: Option<ReadyUpdate>,
    pub activity: UpdateActivity,
}

/// What the updater is doing right now, apart from the update it holds ready.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum UpdateActivity {
    Idle,
    /// A newer release is being downloaded in the background. `percent` is
    /// absent until the download says how large it is.
    Downloading {
        version: String,
        percent: Option<u8>,
    },
    /// The app is stopping its engine and handing over to the installer, which
    /// closes the app and starts the new version.
    Installing {
        version: String,
    },
}

impl UpdateActivity {
    /// The download's state after `downloaded` of `total` bytes. Never reads
    /// 100 before the download has ended, which is when the activity goes
    /// back to idle.
    pub fn downloading(version: &str, downloaded: u64, total: Option<u64>) -> Self {
        let percent = total.filter(|total| *total > 0).map(|total| {
            let whole = downloaded.min(total).saturating_mul(100) / total;
            u8::try_from(whole.min(99)).unwrap_or(99)
        });
        UpdateActivity::Downloading {
            version: version.to_string(),
            percent,
        }
    }
}

/// A newer release, downloaded and verified, that installs on Restart to
/// update. `product_name` is the running app's, which the window names the
/// update with.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ReadyUpdate {
    pub product_name: String,
    pub version: String,
}

impl ReadyUpdate {
    /// The tray menu item that installs it.
    pub fn tray_label(&self) -> String {
        format!("Restart to update to {}", self.version)
    }
}

/// Carries [`WindowState`] after every change.
pub const STATE_EVENT: &str = "companion://state";

/// Carries [`IntegrationsView`] after every change.
pub const INTEGRATIONS_EVENT: &str = "companion://integrations";

/// Carries the shoutout queue's view after every change. Local mode
/// only.
pub const SHOUTOUT_QUEUE_EVENT: &str = "companion://shoutout-queue";

/// Asks the window to show its developer overlay, with no payload. Sent when
/// the person asks the boot for diagnostics.
pub const DEBUG_OVERLAY_EVENT: &str = "companion://debug-overlay";

/// What the Integrations tab and the Status tab's relay row render. Sent on
/// its own event, apart from `WindowState`, because it changes with every
/// relay reconnect and discovery pass.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct IntegrationsView {
    pub availability: Availability,
    /// Whether this woofx3 offers the companion relay at all.
    pub relay_available: bool,
    pub relay: RelayView,
    pub modules: Vec<ModuleView>,
}

impl IntegrationsView {
    pub fn off() -> Self {
        IntegrationsView {
            availability: Availability::Off,
            relay_available: false,
            relay: RelayView::NotNeeded,
            modules: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Availability {
    /// Not paired and confirmed, so integrations are not running.
    Off,
    Loading,
    Ready,
    /// The woofx3 this companion talks to predates companion integrations.
    Unavailable,
    Failed {
        message: String,
    },
}

/// The companion's connection to the relay.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RelayView {
    /// No enabled endpoint needs it.
    NotNeeded,
    /// Endpoints are enabled, but this woofx3 does not offer the relay.
    Unavailable,
    Connecting,
    Connected,
    /// `retry_at` is milliseconds since the epoch on this PC's clock.
    #[serde(rename_all = "camelCase")]
    Retrying {
        retry_at: u64,
        error: String,
    },
    /// Another companion connection for this instance took over. The
    /// companion does not take it back on its own.
    Displaced,
    /// woofx3 would not issue a relay credential.
    Refused,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ModuleView {
    pub module_id: String,
    pub module_name: String,
    pub endpoints: Vec<EndpointView>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EndpointView {
    pub id: String,
    pub name: String,
    /// Only WebSocket endpoints can be carried over the relay today.
    pub bridgeable: bool,
    /// The built-in discoverer serving this endpoint, when one does. The
    /// window keys its discoverer-specific hints by it.
    pub discoverer: Option<String>,
    pub discovery: DiscoveryView,
    /// The address the bridge dials, once discovered or confirmed.
    pub address: Option<AddressView>,
    pub enabled: bool,
    pub share_password: bool,
    /// The endpoint has a password setting and its discoverer reads one.
    pub can_share_password: bool,
    /// The streamer typed the password into the module's settings, so the
    /// companion leaves it alone.
    pub password_set_by_hand: bool,
    /// Why the last attempt to fill in the module's settings failed.
    pub report_error: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct AddressView {
    /// `host:port`, with brackets around an IPv6 host.
    pub display: String,
    pub origin: crate::AddressOrigin,
}

/// What discovery found for an endpoint.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum DiscoveryView {
    /// The endpoint declares no discovery: its address is entered by hand.
    Manual,
    /// It names a discoverer this companion does not have.
    Unsupported,
    /// It names a discoverer this companion has, which does not serve its
    /// module.
    NotPermitted,
    /// Discovery has not run yet.
    Searching,
    NotFound,
    /// The server is configured but switched off.
    ServerOff {
        port: u16,
    },
    #[serde(rename_all = "camelCase")]
    Found {
        port: u16,
        has_password: bool,
    },
    /// The discoverer's source exists but could not be read.
    Unreadable,
}

/// The result of the Test button.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum TestResult {
    Ok { protocol: Option<String> },
    Refused { reason: String },
    TimedOut,
}

/// What the window needs to open its own capnweb session with the local
/// engine: the engine's `/api` URL and the client credentials this host
/// registered.
#[derive(Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum LocalEngineSession {
    /// Companion mode: this host runs no engine.
    NotLocal,
    /// The engine is starting, or this host is registering with it.
    /// `progress` says which steps are done and whether it is having trouble.
    Starting { progress: StartupProgress },
    #[serde(rename_all = "camelCase")]
    Ready {
        api_url: String,
        client_id: String,
        client_secret: String,
    },
    /// Registering failed; it is tried again while the engine runs.
    Failed { reason: String },
    /// The engine stopped and will not start again on its own, as when its
    /// database migration failed.
    Stopped { reason: String },
}

impl LocalEngineSession {
    /// What the window is told, from where the engine stands and where this
    /// host's registration with it stands. The engine's own state comes
    /// first: registration waits for the engine and cannot say why.
    pub fn from_engine(
        engine: &EngineStatus,
        session: &LocalSession,
        api_url: impl FnOnce() -> String,
    ) -> Self {
        let progress = || StartupProgress::from_engine(engine, session);
        match &engine.phase {
            EnginePhase::Migrating { .. } => {
                return LocalEngineSession::Starting {
                    progress: progress(),
                }
            }
            EnginePhase::Stopped(
                StopCause::MigrationFailed { reason } | StopCause::ExitedOnItsOwn { reason },
            ) => {
                return LocalEngineSession::Stopped {
                    reason: reason.clone(),
                }
            }
            EnginePhase::Starting { .. }
            | EnginePhase::Ready
            | EnginePhase::Restarting { .. }
            | EnginePhase::Stopping
            | EnginePhase::Stopped(StopCause::Requested) => {}
        }
        match session {
            LocalSession::Starting => LocalEngineSession::Starting {
                progress: progress(),
            },
            LocalSession::Ready(credentials) => LocalEngineSession::Ready {
                api_url: api_url(),
                client_id: credentials.client_id.clone(),
                client_secret: credentials.client_secret.clone(),
            },
            LocalSession::Failed { reason } => LocalEngineSession::Failed {
                reason: reason.clone(),
            },
        }
    }
}

/// Never prints the client secret.
impl std::fmt::Debug for LocalEngineSession {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            LocalEngineSession::NotLocal => f.write_str("NotLocal"),
            LocalEngineSession::Starting { progress } => f
                .debug_struct("Starting")
                .field("progress", progress)
                .finish(),
            LocalEngineSession::Ready {
                api_url, client_id, ..
            } => f
                .debug_struct("Ready")
                .field("api_url", api_url)
                .field("client_id", client_id)
                .field("client_secret", &"<redacted>")
                .finish(),
            LocalEngineSession::Failed { reason } => {
                f.debug_struct("Failed").field("reason", reason).finish()
            }
            LocalEngineSession::Stopped { reason } => {
                f.debug_struct("Stopped").field("reason", reason).finish()
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;
    use crate::host::ClientCredentials;

    #[test]
    fn test_local_engine_session_from_engine_puts_the_engine_first() {
        let ready = LocalSession::Ready(ClientCredentials {
            client_id: "id".into(),
            client_secret: "secret".into(),
        });
        let api_url = || "http://127.0.0.1:5050/api".to_string();
        let failed_migration = EnginePhase::Stopped(StopCause::MigrationFailed {
            reason: "the database migration failed".into(),
        });
        let cases = [
            (
                EnginePhase::Migrating { attempt: 0 },
                LocalSession::Starting,
                None,
            ),
            (
                failed_migration.clone(),
                LocalSession::Starting,
                Some(LocalEngineSession::Stopped {
                    reason: "the database migration failed".into(),
                }),
            ),
            (
                EnginePhase::Stopped(StopCause::ExitedOnItsOwn {
                    reason: "no services".into(),
                }),
                LocalSession::Starting,
                Some(LocalEngineSession::Stopped {
                    reason: "no services".into(),
                }),
            ),
            (
                EnginePhase::Starting { attempt: 1 },
                LocalSession::Starting,
                None,
            ),
            (
                EnginePhase::Restarting {
                    attempt: 1,
                    after: Duration::from_secs(1),
                    reason: "crashed".into(),
                },
                LocalSession::Failed { reason: "r".into() },
                Some(LocalEngineSession::Failed { reason: "r".into() }),
            ),
            (
                EnginePhase::Ready,
                ready.clone(),
                Some(LocalEngineSession::Ready {
                    api_url: api_url(),
                    client_id: "id".into(),
                    client_secret: "secret".into(),
                }),
            ),
            (
                EnginePhase::Stopped(StopCause::Requested),
                LocalSession::Starting,
                None,
            ),
        ];
        for (phase, session, expected) in cases {
            let engine = EngineStatus {
                phase,
                services: Default::default(),
                ports: None,
                kill_failure: None,
            };
            let got = LocalEngineSession::from_engine(&engine, &session, api_url);
            match expected {
                Some(expected) => assert_eq!(got, expected, "{engine:?} {session:?}"),
                None => assert!(
                    matches!(got, LocalEngineSession::Starting { .. }),
                    "{engine:?} {session:?} gave {got:?}"
                ),
            }
        }
    }

    #[test]
    fn test_local_engine_session_debug_output_redacts_the_secret() {
        let printed = format!(
            "{:?}",
            LocalEngineSession::Ready {
                api_url: "http://127.0.0.1:5050/api".into(),
                client_id: "id".into(),
                client_secret: "secret".into(),
            }
        );
        assert!(printed.contains("id"));
        assert!(!printed.contains("\"secret\""));
    }

    #[test]
    fn test_update_activity_downloading_reports_whole_percent_below_100() {
        let percent =
            |downloaded, total| match UpdateActivity::downloading("1.2.3", downloaded, total) {
                UpdateActivity::Downloading { percent, .. } => percent,
                other => panic!("not downloading: {other:?}"),
            };
        assert_eq!(percent(0, Some(200)), Some(0));
        assert_eq!(percent(50, Some(200)), Some(25));
        assert_eq!(percent(199, Some(200)), Some(99));
        assert_eq!(percent(200, Some(200)), Some(99));
        assert_eq!(percent(500, Some(200)), Some(99));
        assert_eq!(percent(10, None), None);
        assert_eq!(percent(10, Some(0)), None);
    }

    #[test]
    fn names_the_version_on_the_tray_item() {
        let update = ReadyUpdate {
            product_name: "woofx3".into(),
            version: "1.2.3".into(),
        };
        assert_eq!(update.tray_label(), "Restart to update to 1.2.3");
    }
}
