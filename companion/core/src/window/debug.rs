//! What the hidden developer overlay shows: where the engine stands in
//! detail, what its `/ready` says, and the tails of its logs. Unlike the
//! startup screen, nothing here is worded for a viewer; it exists to pinpoint
//! a boot problem and to be pasted into a bug report, so every value that
//! could carry a credential has been through the redactor in
//! `debug_collect`, and the client secret of the window's session is never
//! part of it.

use serde::Serialize;

use super::debug_collect::{read_logs, redact_text, ReadyProbe};
use super::{LocalEngineSession, StartupProgress, StartupTrouble};
use crate::host::{
    EnginePhase, EnginePorts, EngineStatus, HostModeKind, LocalEngineLayout, ServiceStatus,
    StopCause,
};

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DebugApp {
    pub product: String,
    pub version: String,
    pub os: String,
    pub arch: String,
    pub mode: HostModeKind,
    /// Whether the streamer chose the mode, or it is the build's default.
    pub mode_chosen: bool,
}

/// Where the engine stands, in the orchestrator's words.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum DebugPhase {
    Starting,
    Migrating,
    Ready,
    Restarting,
    Stopping,
    Stopped,
}

/// A service's status as the orchestrator reports it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum DebugServiceStatus {
    Starting,
    Healthy,
    Unhealthy,
    Stopped,
    Skipped,
    Completed,
}

impl From<ServiceStatus> for DebugServiceStatus {
    fn from(status: ServiceStatus) -> Self {
        match status {
            ServiceStatus::Starting => DebugServiceStatus::Starting,
            ServiceStatus::Healthy => DebugServiceStatus::Healthy,
            ServiceStatus::Unhealthy => DebugServiceStatus::Unhealthy,
            ServiceStatus::Stopped => DebugServiceStatus::Stopped,
            ServiceStatus::Skipped => DebugServiceStatus::Skipped,
            ServiceStatus::Completed => DebugServiceStatus::Completed,
        }
    }
}

/// One service of the engine, as the orchestrator last reported it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DebugService {
    pub name: String,
    pub status: DebugServiceStatus,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DebugEngine {
    pub phase: DebugPhase,
    /// Everything the host knows about the phase: the restart reason and
    /// delay, or why the engine stopped for good.
    pub detail: Option<String>,
    /// Restarts since the last stable run.
    pub attempt: Option<u32>,
    pub services: Vec<DebugService>,
    /// Set when the host could not kill the orchestrator's process tree, so
    /// services may still be running.
    pub kill_failure: Option<String>,
}

impl DebugEngine {
    pub fn from_status(status: &EngineStatus) -> Self {
        let (phase, attempt, detail) = match &status.phase {
            EnginePhase::Starting { attempt } => (DebugPhase::Starting, Some(*attempt), None),
            EnginePhase::Migrating { attempt } => (DebugPhase::Migrating, Some(*attempt), None),
            EnginePhase::Ready => (DebugPhase::Ready, None, None),
            EnginePhase::Restarting {
                attempt,
                after,
                reason,
            } => (
                DebugPhase::Restarting,
                Some(*attempt),
                Some(format!(
                    "Starting again in {} ms. Why it stopped: {reason}",
                    after.as_millis()
                )),
            ),
            EnginePhase::Stopping => (DebugPhase::Stopping, None, None),
            EnginePhase::Stopped(StopCause::Requested) => (
                DebugPhase::Stopped,
                None,
                Some("The host stopped it, as asked.".to_string()),
            ),
            EnginePhase::Stopped(StopCause::ExitedOnItsOwn { reason }) => (
                DebugPhase::Stopped,
                None,
                Some(format!("The orchestrator exited on its own: {reason}")),
            ),
            EnginePhase::Stopped(StopCause::MigrationFailed { reason }) => (
                DebugPhase::Stopped,
                None,
                Some(format!("The database migration failed: {reason}")),
            ),
        };
        DebugEngine {
            phase,
            detail: detail.map(|detail| redact_text(&detail)),
            attempt,
            services: status
                .services
                .iter()
                .map(|(name, status)| DebugService {
                    name: name.clone(),
                    status: (*status).into(),
                })
                .collect(),
            kill_failure: status.kill_failure.as_deref().map(redact_text),
        }
    }
}

/// What the engine's `/ready` answered.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DebugReady {
    pub ready: bool,
    pub version: Option<String>,
    pub migrations_applied: Option<String>,
    pub migrations_latest: Option<String>,
    pub migrations_pending: Option<u32>,
    pub db_proxy: bool,
    pub barkloader: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum DebugProbe {
    /// This host runs no local engine to ask.
    NotLocal,
    /// The engine answered. `ready` is its parsed report; when the body was
    /// not one, `body` holds what it said instead.
    #[serde(rename_all = "camelCase")]
    Answered {
        url: String,
        http_status: u16,
        ready: Option<DebugReady>,
        body: Option<String>,
    },
    /// Nothing usable came back, and `reason` says what happened.
    Failed { url: String, reason: String },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DebugPaths {
    pub data_dir: String,
    pub logs_dir: String,
    pub api_url: String,
    pub api_port: u16,
}

impl DebugPaths {
    /// Where the engine is, on the ports it reported, if it reported any.
    fn of(layout: &LocalEngineLayout, reported: Option<&EnginePorts>) -> Self {
        DebugPaths {
            data_dir: layout.data_dir.display().to_string(),
            logs_dir: layout.logs_dir().display().to_string(),
            api_url: layout.api_url(reported),
            api_port: layout.api_port(reported),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum DebugSessionKind {
    NotLocal,
    Starting,
    Ready,
    Failed,
    Stopped,
}

/// What the window's own session with the engine is, without its secret.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DebugSession {
    pub kind: DebugSessionKind,
    pub detail: Option<String>,
}

fn progress_detail(progress: &StartupProgress) -> String {
    let steps: Vec<String> = progress
        .steps
        .iter()
        .map(|step| format!("{:?}={:?}", step.stage, step.state).to_ascii_lowercase())
        .collect();
    let trouble = match &progress.trouble {
        Some(StartupTrouble::Retrying { attempt, detail }) => format!(
            "; retrying, attempt {attempt}: {}",
            detail.as_deref().unwrap_or("no detail yet")
        ),
        None => String::new(),
    };
    format!("steps {}{trouble}", steps.join(", "))
}

impl DebugSession {
    pub fn of(session: &LocalEngineSession) -> Self {
        let (kind, detail) = match session {
            LocalEngineSession::NotLocal => (DebugSessionKind::NotLocal, None),
            LocalEngineSession::Starting { progress } => {
                (DebugSessionKind::Starting, Some(progress_detail(progress)))
            }
            LocalEngineSession::Ready {
                api_url, client_id, ..
            } => (
                DebugSessionKind::Ready,
                Some(format!(
                    "api {api_url}, client {client_id}, client secret withheld"
                )),
            ),
            LocalEngineSession::Failed { reason } => {
                (DebugSessionKind::Failed, Some(reason.clone()))
            }
            LocalEngineSession::Stopped { reason } => {
                (DebugSessionKind::Stopped, Some(reason.clone()))
            }
        };
        DebugSession {
            kind,
            detail: detail.map(|detail| redact_text(&detail)),
        }
    }
}

/// One record of a service's log.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DebugLogLine {
    pub time: Option<String>,
    /// Lowercase, absent for a line that is not one of the engine's records.
    pub level: Option<String>,
    pub message: String,
    /// The record's metadata as compact JSON.
    pub fields: Option<String>,
}

/// The tail of the newest log file of one service.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DebugLogFile {
    pub service: String,
    pub file: String,
    /// Whether the file has lines before the ones shown.
    pub earlier_omitted: bool,
    pub problem: Option<String>,
    pub lines: Vec<DebugLogLine>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DebugSnapshot {
    /// Epoch milliseconds when it was taken.
    pub taken_at_ms: u64,
    pub app: DebugApp,
    /// Absent when this host runs no local engine.
    pub engine: Option<DebugEngine>,
    pub probe: DebugProbe,
    pub paths: Option<DebugPaths>,
    pub session: DebugSession,
    pub logs: Vec<DebugLogFile>,
    /// Why there are no logs, when the directory could not be listed.
    pub logs_problem: Option<String>,
}

/// What a local engine contributes to a snapshot.
pub struct EngineDebugInput {
    pub status: EngineStatus,
    pub session: LocalEngineSession,
    pub layout: LocalEngineLayout,
}

/// Gathers a snapshot. The probe and the log reads run side by side, so a
/// slow engine costs the probe's timeout once.
pub async fn take_debug_snapshot(
    probe: &ReadyProbe,
    app: DebugApp,
    engine: Option<EngineDebugInput>,
    taken_at_ms: u64,
) -> DebugSnapshot {
    let Some(engine) = engine else {
        return DebugSnapshot {
            taken_at_ms,
            app,
            engine: None,
            probe: DebugProbe::NotLocal,
            paths: None,
            session: DebugSession::of(&LocalEngineSession::NotLocal),
            logs: Vec::new(),
            logs_problem: Some("This host runs no local engine, so it writes no logs here.".into()),
        };
    };
    let logs_dir = engine.layout.logs_dir();
    let (probe, logs) = tokio::join!(
        probe.check(engine.layout.api_port(engine.status.ports.as_ref())),
        tokio::task::spawn_blocking(move || read_logs(&logs_dir)),
    );
    let (logs, logs_problem) =
        logs.unwrap_or_else(|err| (Vec::new(), Some(format!("Reading the logs failed: {err}"))));
    DebugSnapshot {
        taken_at_ms,
        app,
        engine: Some(DebugEngine::from_status(&engine.status)),
        probe,
        paths: Some(DebugPaths::of(&engine.layout, engine.status.ports.as_ref())),
        session: DebugSession::of(&engine.session),
        logs,
        logs_problem,
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::time::Duration;

    use super::*;

    fn status(phase: EnginePhase) -> EngineStatus {
        EngineStatus {
            phase,
            services: BTreeMap::from([
                ("db-proxy".to_string(), ServiceStatus::Healthy),
                ("api".to_string(), ServiceStatus::Unhealthy),
            ]),
            ports: None,
            kill_failure: None,
        }
    }

    #[test]
    fn test_engine_view_spells_out_a_restart() {
        let view = DebugEngine::from_status(&status(EnginePhase::Restarting {
            attempt: 3,
            after: Duration::from_millis(4000),
            reason: "exit status 1; api token=abc".to_string(),
        }));
        assert_eq!(view.phase, DebugPhase::Restarting);
        assert_eq!(view.attempt, Some(3));
        let detail = view.detail.expect("a reason");
        assert!(
            detail.contains("4000 ms") && detail.contains("exit status 1"),
            "{detail}"
        );
        assert!(detail.contains("token=[redacted]"), "{detail}");
        let names: Vec<(&str, DebugServiceStatus)> = view
            .services
            .iter()
            .map(|service| (service.name.as_str(), service.status))
            .collect();
        assert_eq!(
            names,
            [
                ("api", DebugServiceStatus::Unhealthy),
                ("db-proxy", DebugServiceStatus::Healthy)
            ]
        );
    }

    #[test]
    fn test_engine_view_names_why_it_stopped() {
        let cases = [
            (StopCause::Requested, "as asked"),
            (
                StopCause::MigrationFailed {
                    reason: "migration 0083 failed".to_string(),
                },
                "migration failed: migration 0083 failed",
            ),
            (
                StopCause::ExitedOnItsOwn {
                    reason: "no services".to_string(),
                },
                "exited on its own: no services",
            ),
        ];
        for (cause, want) in cases {
            let view = DebugEngine::from_status(&status(EnginePhase::Stopped(cause)));
            assert_eq!(view.phase, DebugPhase::Stopped);
            assert!(view.detail.expect("a reason").contains(want), "{want}");
        }
    }

    #[test]
    fn test_session_view_never_carries_the_client_secret() {
        let session = LocalEngineSession::Ready {
            api_url: "http://127.0.0.1:9000/api".to_string(),
            client_id: "client-1".to_string(),
            client_secret: "hunter2-secret".to_string(),
        };
        let view = DebugSession::of(&session);
        let text = serde_json::to_string(&view).unwrap();
        assert!(!text.contains("hunter2"), "{text}");
        assert!(text.contains("client-1"), "{text}");
    }

    #[tokio::test]
    async fn test_snapshot_without_a_local_engine_says_so() {
        let app = DebugApp {
            product: "woofx3".to_string(),
            version: "1.0.0".to_string(),
            os: "linux".to_string(),
            arch: "x86_64".to_string(),
            mode: HostModeKind::Companion,
            mode_chosen: true,
        };
        let probe = ReadyProbe::new().expect("a probe");
        let snapshot = take_debug_snapshot(&probe, app, None, 42).await;
        assert_eq!(snapshot.probe, DebugProbe::NotLocal);
        assert!(snapshot.engine.is_none() && snapshot.paths.is_none());
        assert!(snapshot.logs_problem.is_some());
        assert_eq!(snapshot.session.kind, DebugSessionKind::NotLocal);
    }
}
