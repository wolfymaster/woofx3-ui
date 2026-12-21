//! The orchestrator's status output: one JSON object per line on its stdout,
//! written when it runs with `WOOFX3_SUPERVISOR_STATUS=stdout-jsonl`. The
//! format is described under "Supervision by a parent process" in the
//! engine's docs/operations/deployment.md, and written by `statusReporter` in
//! build/orchestrator/supervision.go.
//!
//! The orchestrator may add event types, fields and service statuses, and a
//! consumer must ignore what it does not know, so an unknown event or status
//! parses as [`StatusLine::Unknown`] rather than as an error.
//!
//! The port events (`needs_decision`, `conflict_cleared`, `port_changed`, the
//! `ports` of `ready` and the port diagnosis of `error`) come only from an
//! orchestrator that resolves its ports itself. An older one sends none of
//! them, and its `ready` still parses, with no ports.

use std::fmt;
use std::str::FromStr;

use serde::{Deserialize, Serialize};

use super::sidecar::EngineCommand;
use super::HostError;

/// What one status line said.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StatusLine {
    Event(StatusEvent),
    /// An event type or service status this host does not know, or a blank
    /// line.
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StatusEvent {
    /// A service moved to `status`. `message` says how a stopped service
    /// exited, or why one was skipped.
    Service {
        name: String,
        status: ServiceStatus,
        pid: Option<u32>,
        message: Option<String>,
    },
    /// Every service is healthy at once. Sent once per orchestrator run.
    /// `ports` is what each service listens on, from an orchestrator that
    /// resolves them; an older one sends none.
    Ready { ports: Option<EnginePorts> },
    /// Every service has stopped and the orchestrator is exiting.
    Stopped,
    /// A service could not be started (`service` set), or the orchestrator
    /// could not start at all (`service` unset), in which case it exits
    /// after this line. `diagnosis` is set when the cause is a port that
    /// could not be bound and no supervisor could be asked what to do.
    Error {
        service: Option<String>,
        message: String,
        diagnosis: Option<PortDiagnosis>,
    },
    /// The boot is held on a port that cannot be bound, until the host sends
    /// a command or closes stdin.
    NeedsDecision(PortDiagnosis),
    /// A retry or a port change resolved the held port; the boot continues.
    ConflictCleared,
    /// The held browser source port was replaced and saved.
    PortChanged(PortChange),
}

/// The port each service listens on, as the orchestrator resolved them. The
/// keys must match the `ports` of the engine's `ready` status event.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnginePorts {
    pub api: u16,
    pub barkloader: u16,
    pub db_proxy: u16,
    pub messagebus_tcp: u16,
    pub messagebus_web_socket: u16,
    pub scene_manager: u16,
    pub connectors: u16,
}

/// Why a port cannot be bound, as the orchestrator diagnosed it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct PortDiagnosis {
    pub service: String,
    pub port: u16,
    /// The operating system's own account of the failure.
    pub error: String,
    /// The platform's error number, when the orchestrator had one.
    pub error_code: Option<i64>,
    /// Where the port came from; none when the orchestrator named a source
    /// this host does not know.
    pub source: Option<PortSource>,
    /// The configuration key that pinned the port.
    pub key: Option<String>,
    /// The process holding the port, when it could be identified.
    pub process: Option<PortOwner>,
    /// The port lies in a range the system reserves, so no process owns it.
    pub reserved: bool,
    /// The orchestrator accepts `change_port` for this hold: only the saved
    /// browser source port can be replaced.
    pub change_port_offered: bool,
}

/// Where a pinned port came from. Must match the `source` values of the
/// engine's `needs_decision` status event.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum PortSource {
    Env,
    Dotenv,
    File,
    /// The browser source port the engine picked once and saved.
    Persisted,
    /// A port the engine picked itself for this run, which stayed taken
    /// however often it picked again.
    Dynamic,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnknownPortSource(pub String);

impl FromStr for PortSource {
    type Err = UnknownPortSource;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "env" => Ok(PortSource::Env),
            "dotenv" => Ok(PortSource::Dotenv),
            "file" => Ok(PortSource::File),
            "persisted" => Ok(PortSource::Persisted),
            "dynamic" => Ok(PortSource::Dynamic),
            other => Err(UnknownPortSource(other.to_string())),
        }
    }
}

impl fmt::Display for PortSource {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            PortSource::Env => "env",
            PortSource::Dotenv => "dotenv",
            PortSource::File => "file",
            PortSource::Persisted => "persisted",
            PortSource::Dynamic => "dynamic",
        })
    }
}

/// The process that holds a port.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct PortOwner {
    pub name: String,
    pub pid: Option<u32>,
}

/// A held port the orchestrator replaced.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct PortChange {
    pub service: String,
    pub old_port: u16,
    pub new_port: u16,
}

/// A service's state as the orchestrator reports it. Must match
/// `ServiceStatus.String` in the engine's build/orchestrator/main.go.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum ServiceStatus {
    Starting,
    Healthy,
    /// Running, but its health check timed out or failed. It is still
    /// checked, and turns healthy when a check passes.
    Unhealthy,
    Stopped,
    /// Not run, because its prebuilt binary is not installed.
    Skipped,
    /// A run-once step (the database migration) that exited with status 0.
    Completed,
}

/// A service status this host does not know.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnknownServiceStatus(pub String);

impl FromStr for ServiceStatus {
    type Err = UnknownServiceStatus;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "starting" => Ok(ServiceStatus::Starting),
            "healthy" => Ok(ServiceStatus::Healthy),
            "unhealthy" => Ok(ServiceStatus::Unhealthy),
            "stopped" => Ok(ServiceStatus::Stopped),
            "skipped" => Ok(ServiceStatus::Skipped),
            "completed" => Ok(ServiceStatus::Completed),
            other => Err(UnknownServiceStatus(other.to_string())),
        }
    }
}

impl fmt::Display for ServiceStatus {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            ServiceStatus::Starting => "starting",
            ServiceStatus::Healthy => "healthy",
            ServiceStatus::Unhealthy => "unhealthy",
            ServiceStatus::Stopped => "stopped",
            ServiceStatus::Skipped => "skipped",
            ServiceStatus::Completed => "completed",
        })
    }
}

/// The line as written. `time` is left out: the host has no use for the
/// orchestrator's clock.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WireEvent {
    event: String,
    name: Option<String>,
    status: Option<String>,
    pid: Option<u32>,
    message: Option<String>,
    /// Read on its own, so a `ready` whose ports do not read is still ready.
    ports: Option<serde_json::Value>,
    service: Option<String>,
    port: Option<u16>,
    error: Option<String>,
    error_code: Option<i64>,
    /// Read on its own, so a source this host does not know leaves the rest
    /// of the diagnosis readable.
    source: Option<serde_json::Value>,
    key: Option<String>,
    process: Option<PortOwner>,
    reserved: Option<bool>,
    commands: Option<Vec<String>>,
    old_port: Option<u16>,
    new_port: Option<u16>,
}

impl WireEvent {
    /// The port diagnosis a `needs_decision` always carries, and an `error`
    /// carries when a port could not be bound. An `error` names its service
    /// in `name`; the diagnosis fields name it in `service`.
    fn diagnosis(&mut self) -> Result<PortDiagnosis, HostError> {
        let service = self.service.take().or_else(|| self.name.clone());
        let commands = self.commands.take().unwrap_or_default();
        Ok(PortDiagnosis {
            service: required(&self.event, "service", service)?,
            port: self.port.ok_or_else(|| self.incomplete("port"))?,
            error: required(&self.event, "error", self.error.take())?,
            error_code: self.error_code,
            // An unknown source still leaves a diagnosis worth showing.
            source: self
                .source
                .as_ref()
                .and_then(serde_json::Value::as_str)
                .and_then(|raw| raw.parse().ok()),
            key: self.key.take().filter(|key| !key.is_empty()),
            process: self.process.take(),
            reserved: self.reserved.unwrap_or(false),
            change_port_offered: commands
                .iter()
                .any(|command| command.parse() == Ok(EngineCommand::ChangePort)),
        })
    }

    fn incomplete(&self, field: &'static str) -> HostError {
        HostError::StatusLineIncomplete {
            event: self.event.clone(),
            field,
        }
    }
}

/// Parses one line of status output. A line that is not JSON, or a known
/// event missing a field it always carries, is an error: the orchestrator
/// never writes either, so something else wrote to its stdout.
pub fn parse_status_line(line: &str) -> Result<StatusLine, HostError> {
    let line = line.trim_start_matches('\u{feff}').trim();
    if line.is_empty() {
        return Ok(StatusLine::Unknown);
    }
    let mut wire: WireEvent =
        serde_json::from_str(line).map_err(HostError::StatusLineUnreadable)?;
    let event = match wire.event.as_str() {
        "service" => {
            let name = required(&wire.event, "name", wire.name)?;
            let raw_status = required(&wire.event, "status", wire.status)?;
            let Ok(status) = raw_status.parse::<ServiceStatus>() else {
                return Ok(StatusLine::Unknown);
            };
            StatusEvent::Service {
                name,
                status,
                pid: wire.pid,
                message: wire.message.filter(|message| !message.is_empty()),
            }
        }
        // An engine whose ports this host cannot read is reached on the
        // configured ones, as an engine that reports none is.
        "ready" => StatusEvent::Ready {
            ports: wire
                .ports
                .and_then(|ports| serde_json::from_value(ports).ok()),
        },
        "stopped" => StatusEvent::Stopped,
        "error" => {
            let service = wire
                .name
                .clone()
                .or_else(|| wire.service.clone())
                .filter(|name| !name.is_empty());
            let diagnosis = match wire.port {
                Some(_) => Some(wire.diagnosis()?),
                None => None,
            };
            StatusEvent::Error {
                service,
                message: required(&wire.event, "message", wire.message)?,
                diagnosis,
            }
        }
        "needs_decision" => StatusEvent::NeedsDecision(wire.diagnosis()?),
        "conflict_cleared" => StatusEvent::ConflictCleared,
        "port_changed" => StatusEvent::PortChanged(PortChange {
            old_port: wire.old_port.ok_or_else(|| wire.incomplete("oldPort"))?,
            new_port: wire.new_port.ok_or_else(|| wire.incomplete("newPort"))?,
            service: required(&wire.event, "service", wire.service)?,
        }),
        _ => return Ok(StatusLine::Unknown),
    };
    Ok(StatusLine::Event(event))
}

fn required(event: &str, field: &'static str, value: Option<String>) -> Result<String, HostError> {
    value
        .filter(|value| !value.is_empty())
        .ok_or_else(|| HostError::StatusLineIncomplete {
            event: event.to_string(),
            field,
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn service(
        name: &str,
        status: ServiceStatus,
        pid: Option<u32>,
        message: Option<&str>,
    ) -> StatusLine {
        StatusLine::Event(StatusEvent::Service {
            name: name.to_string(),
            status,
            pid,
            message: message.map(str::to_string),
        })
    }

    #[test]
    fn test_parse_status_line_reads_every_event_the_orchestrator_writes() {
        let cases: Vec<(&str, &str, StatusLine)> = vec![
            (
                "starting service",
                r#"{"event":"service","time":"2026-10-17T12:00:00.1Z","name":"api","status":"starting","pid":4242}"#,
                service("api", ServiceStatus::Starting, Some(4242), None),
            ),
            (
                "healthy service",
                r#"{"event":"service","time":"2026-10-17T12:00:03.2Z","name":"api","status":"healthy","pid":4242}"#,
                service("api", ServiceStatus::Healthy, Some(4242), None),
            ),
            (
                "unhealthy service",
                r#"{"event":"service","time":"t","name":"sceneManager","status":"unhealthy","pid":7}"#,
                service("sceneManager", ServiceStatus::Unhealthy, Some(7), None),
            ),
            (
                "stopped service with its exit",
                r#"{"event":"service","time":"t","name":"api","status":"stopped","pid":4242,"message":"exit status 0"}"#,
                service(
                    "api",
                    ServiceStatus::Stopped,
                    Some(4242),
                    Some("exit status 0"),
                ),
            ),
            (
                "skipped service without a pid",
                r#"{"event":"service","time":"t","name":"edge","status":"skipped","message":"prebuilt binary not installed"}"#,
                service(
                    "edge",
                    ServiceStatus::Skipped,
                    None,
                    Some("prebuilt binary not installed"),
                ),
            ),
            (
                "completed run-once step",
                r#"{"event":"service","time":"t","name":"migrate","status":"completed","pid":9,"message":"exit status 0"}"#,
                service(
                    "migrate",
                    ServiceStatus::Completed,
                    Some(9),
                    Some("exit status 0"),
                ),
            ),
            (
                "ready",
                r#"{"event":"ready","time":"2026-10-17T12:00:04.0Z"}"#,
                StatusLine::Event(StatusEvent::Ready { ports: None }),
            ),
            (
                "stopped",
                r#"{"event":"stopped","time":"2026-10-17T12:05:01.0Z"}"#,
                StatusLine::Event(StatusEvent::Stopped),
            ),
            (
                "service error",
                r#"{"event":"error","time":"t","name":"wooflow","message":"failed to start: binary not found"}"#,
                StatusLine::Event(StatusEvent::Error {
                    service: Some("wooflow".to_string()),
                    message: "failed to start: binary not found".to_string(),
                    diagnosis: None,
                }),
            ),
            (
                "orchestrator error",
                r#"{"event":"error","time":"t","message":"services.json not found"}"#,
                StatusLine::Event(StatusEvent::Error {
                    service: None,
                    message: "services.json not found".to_string(),
                    diagnosis: None,
                }),
            ),
        ];
        for (case, line, expected) in cases {
            let parsed = parse_status_line(line).unwrap_or_else(|err| panic!("{case}: {err}"));
            assert_eq!(parsed, expected, "{case}");
        }
    }

    #[test]
    fn test_parse_status_line_ignores_what_it_does_not_know() {
        let cases = [
            ("unknown event", r#"{"event":"draining","time":"t"}"#),
            (
                "unknown service status",
                r#"{"event":"service","time":"t","name":"api","status":"paused","pid":1}"#,
            ),
            ("blank line", ""),
            ("whitespace only", "   \t"),
        ];
        for (case, line) in cases {
            assert_eq!(
                parse_status_line(line).unwrap_or_else(|err| panic!("{case}: {err}")),
                StatusLine::Unknown,
                "{case}"
            );
        }
    }

    #[test]
    fn test_parse_status_line_tolerates_line_noise() {
        let cases = [
            ("carriage return", "{\"event\":\"ready\",\"time\":\"t\"}\r"),
            (
                "byte order mark",
                "\u{feff}{\"event\":\"ready\",\"time\":\"t\"}",
            ),
            (
                "surrounding spaces",
                "  {\"event\":\"ready\",\"time\":\"t\"}  ",
            ),
            (
                "unknown fields",
                r#"{"event":"ready","time":"t","services":3,"extra":{"a":1}}"#,
            ),
        ];
        for (case, line) in cases {
            assert_eq!(
                parse_status_line(line).unwrap_or_else(|err| panic!("{case}: {err}")),
                StatusLine::Event(StatusEvent::Ready { ports: None }),
                "{case}"
            );
        }
    }

    #[test]
    fn test_parse_status_line_rejects_what_the_orchestrator_never_writes() {
        let unreadable = [
            "Starting orchestrator",
            "{\"event\":",
            "[1,2,3]",
            "{\"time\":\"t\"}",
        ];
        for line in unreadable {
            assert!(
                matches!(
                    parse_status_line(line),
                    Err(HostError::StatusLineUnreadable(_))
                ),
                "{line}"
            );
        }
        let incomplete = [
            (r#"{"event":"service","status":"healthy"}"#, "name"),
            (r#"{"event":"service","name":"api"}"#, "status"),
            (
                r#"{"event":"service","name":"","status":"healthy"}"#,
                "name",
            ),
            (r#"{"event":"error","name":"api"}"#, "message"),
        ];
        for (line, missing) in incomplete {
            match parse_status_line(line) {
                Err(HostError::StatusLineIncomplete { field, .. }) => {
                    assert_eq!(field, missing, "{line}")
                }
                other => panic!("{line}: expected a missing {missing}, got {other:?}"),
            }
        }
    }

    fn scene_manager_hold() -> PortDiagnosis {
        PortDiagnosis {
            service: "sceneManager".to_string(),
            port: 9101,
            error: "address already in use".to_string(),
            error_code: Some(98),
            source: Some(PortSource::Persisted),
            key: Some("WOOFX3_SCENE_MANAGER_PORT".to_string()),
            process: Some(PortOwner {
                name: "chrome.exe".to_string(),
                pid: Some(1234),
            }),
            reserved: false,
            change_port_offered: true,
        }
    }

    #[test]
    fn test_parse_status_line_reads_the_port_events() {
        let ports = EnginePorts {
            api: 40001,
            barkloader: 40002,
            db_proxy: 40003,
            messagebus_tcp: 40004,
            messagebus_web_socket: 40005,
            scene_manager: 9101,
            connectors: 40006,
        };
        let api_hold = PortDiagnosis {
            service: "api".to_string(),
            port: 5050,
            error: "access is denied".to_string(),
            error_code: None,
            source: None,
            key: None,
            process: None,
            reserved: true,
            change_port_offered: false,
        };
        let cases: Vec<(&str, &str, StatusLine)> = vec![
            (
                "ready with ports",
                r#"{"event":"ready","time":"t","ports":{"api":40001,"barkloader":40002,"dbProxy":40003,"messagebusTcp":40004,"messagebusWebSocket":40005,"sceneManager":9101,"connectors":40006,"future":1}}"#,
                StatusLine::Event(StatusEvent::Ready { ports: Some(ports) }),
            ),
            (
                "needs_decision on the saved browser source port",
                r#"{"event":"needs_decision","time":"t","service":"sceneManager","port":9101,"error":"address already in use","errorCode":98,"source":"persisted","key":"WOOFX3_SCENE_MANAGER_PORT","process":{"name":"chrome.exe","pid":1234},"reserved":false,"commands":["retry","change_port"]}"#,
                StatusLine::Event(StatusEvent::NeedsDecision(scene_manager_hold())),
            ),
            (
                "needs_decision with only the required fields, an unknown source and command",
                r#"{"event":"needs_decision","time":"t","service":"api","port":5050,"error":"access is denied","source":"registry","process":null,"reserved":true,"commands":["retry","shrug"]}"#,
                StatusLine::Event(StatusEvent::NeedsDecision(api_hold.clone())),
            ),
            (
                "conflict_cleared",
                r#"{"event":"conflict_cleared","time":"t"}"#,
                StatusLine::Event(StatusEvent::ConflictCleared),
            ),
            (
                "port_changed",
                r#"{"event":"port_changed","time":"t","service":"sceneManager","oldPort":9101,"newPort":43211}"#,
                StatusLine::Event(StatusEvent::PortChanged(PortChange {
                    service: "sceneManager".to_string(),
                    old_port: 9101,
                    new_port: 43211,
                })),
            ),
            (
                "error with a port diagnosis, service named by name",
                r#"{"event":"error","time":"t","name":"api","message":"port 5050 is unavailable","port":5050,"error":"access is denied","reserved":true}"#,
                StatusLine::Event(StatusEvent::Error {
                    service: Some("api".to_string()),
                    message: "port 5050 is unavailable".to_string(),
                    diagnosis: Some(api_hold.clone()),
                }),
            ),
            (
                "error with a port diagnosis, service named by service",
                r#"{"event":"error","time":"t","service":"api","message":"port 5050 is unavailable","port":5050,"error":"access is denied","reserved":true}"#,
                StatusLine::Event(StatusEvent::Error {
                    service: Some("api".to_string()),
                    message: "port 5050 is unavailable".to_string(),
                    diagnosis: Some(api_hold),
                }),
            ),
        ];
        for (case, line, expected) in cases {
            let parsed = parse_status_line(line).unwrap_or_else(|err| panic!("{case}: {err}"));
            assert_eq!(parsed, expected, "{case}");
        }
    }

    #[test]
    fn test_parse_status_line_reads_what_a_newer_orchestrator_adds_to_the_port_events() {
        let hold = |source| PortDiagnosis {
            service: "barkloader".to_string(),
            port: 41234,
            error: "address already in use".to_string(),
            error_code: None,
            source,
            key: None,
            process: None,
            reserved: false,
            change_port_offered: false,
        };
        let cases: Vec<(&str, &str, StatusLine)> = vec![
            (
                "error on a dynamic port that stayed taken",
                r#"{"event":"error","time":"t","name":"barkloader","message":"no free port","port":41234,"error":"address already in use","source":"dynamic"}"#,
                StatusLine::Event(StatusEvent::Error {
                    service: Some("barkloader".to_string()),
                    message: "no free port".to_string(),
                    diagnosis: Some(hold(Some(PortSource::Dynamic))),
                }),
            ),
            (
                "needs_decision from a source added later",
                r#"{"event":"needs_decision","time":"t","service":"barkloader","port":41234,"error":"address already in use","source":"cloudConfig","commands":["retry"]}"#,
                StatusLine::Event(StatusEvent::NeedsDecision(hold(None))),
            ),
            (
                "needs_decision with a source that is not a string",
                r#"{"event":"needs_decision","time":"t","service":"barkloader","port":41234,"error":"address already in use","source":{"kind":"file"}}"#,
                StatusLine::Event(StatusEvent::NeedsDecision(hold(None))),
            ),
            (
                "ready whose ports miss a name",
                r#"{"event":"ready","time":"t","ports":{"api":40001}}"#,
                StatusLine::Event(StatusEvent::Ready { ports: None }),
            ),
            (
                "ready whose ports are not an object",
                r#"{"event":"ready","time":"t","ports":"dynamic"}"#,
                StatusLine::Event(StatusEvent::Ready { ports: None }),
            ),
        ];
        for (case, line, expected) in cases {
            let parsed = parse_status_line(line).unwrap_or_else(|err| panic!("{case}: {err}"));
            assert_eq!(parsed, expected, "{case}");
        }
    }

    #[test]
    fn test_parse_status_line_rejects_incomplete_port_events() {
        let cases = [
            (
                r#"{"event":"needs_decision","port":1,"error":"e"}"#,
                "service",
            ),
            (
                r#"{"event":"needs_decision","service":"api","error":"e"}"#,
                "port",
            ),
            (
                r#"{"event":"needs_decision","service":"api","port":1}"#,
                "error",
            ),
            (
                r#"{"event":"error","name":"api","message":"m","port":1}"#,
                "error",
            ),
            (
                r#"{"event":"port_changed","service":"sceneManager","newPort":2}"#,
                "oldPort",
            ),
            (
                r#"{"event":"port_changed","service":"sceneManager","oldPort":1}"#,
                "newPort",
            ),
            (
                r#"{"event":"port_changed","oldPort":1,"newPort":2}"#,
                "service",
            ),
        ];
        for (line, missing) in cases {
            match parse_status_line(line) {
                Err(HostError::StatusLineIncomplete { field, .. }) => {
                    assert_eq!(field, missing, "{line}")
                }
                other => panic!("{line}: expected a missing {missing}, got {other:?}"),
            }
        }
        assert!(matches!(
            parse_status_line(
                r#"{"event":"needs_decision","service":"api","port":70000,"error":"e"}"#
            ),
            Err(HostError::StatusLineUnreadable(_))
        ));
    }

    #[test]
    fn test_port_source_round_trips_through_its_wire_name() {
        for source in [
            PortSource::Env,
            PortSource::Dotenv,
            PortSource::File,
            PortSource::Persisted,
            PortSource::Dynamic,
        ] {
            assert_eq!(source.to_string().parse::<PortSource>(), Ok(source));
        }
        assert_eq!(
            "cli".parse::<PortSource>(),
            Err(UnknownPortSource("cli".to_string()))
        );
    }

    #[test]
    fn test_service_status_round_trips_through_its_wire_name() {
        for status in [
            ServiceStatus::Starting,
            ServiceStatus::Healthy,
            ServiceStatus::Unhealthy,
            ServiceStatus::Stopped,
            ServiceStatus::Skipped,
            ServiceStatus::Completed,
        ] {
            assert_eq!(status.to_string().parse::<ServiceStatus>(), Ok(status));
        }
        assert_eq!(
            "Healthy".parse::<ServiceStatus>(),
            Err(UnknownServiceStatus("Healthy".to_string()))
        );
    }
}
