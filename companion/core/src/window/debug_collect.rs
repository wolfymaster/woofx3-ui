//! What the debug snapshot reads from the machine: the engine's `/ready`
//! answer and the tails of its service logs. Everything that leaves here has
//! been through [`redact_text`] or [`redact_json`], because the snapshot is
//! meant to be copied into a bug report.

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;

use super::debug::{DebugLogFile, DebugLogLine, DebugProbe, DebugReady};
use crate::host::HostError;

/// How much of the end of a log file is read.
pub const LOG_TAIL_BYTES: u64 = 64 * 1024;
/// How many of the last lines of a log file are kept.
pub const LOG_TAIL_LINES: usize = 40;
/// Longer lines are cut, so one runaway record cannot fill the snapshot.
const LOG_LINE_MAX_CHARS: usize = 2000;
/// An engine on loopback answers at once; a slower one is itself the finding.
pub const PROBE_TIMEOUT: Duration = Duration::from_secs(3);

const REDACTED: &str = "[redacted]";

/// Words that mark a field, query parameter or header whose value is a
/// credential. Matched anywhere in a name, case-insensitively, so
/// `access_token`, `clientSecret` and `X-Api-Key` all count.
const SENSITIVE_NAMES: &[&str] = &[
    "token",
    "secret",
    "password",
    "passwd",
    "authorization",
    "cookie",
    "apikey",
    "api_key",
    "api-key",
    "credential",
];

fn is_name_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-'
}

fn ends_value(c: char) -> bool {
    c.is_whitespace() || matches!(c, '&' | '"' | '\'' | ',' | ';' | '}' | ')')
}

/// The earliest sensitive name at or after `from`, as its start and length.
fn next_name(lower: &str, from: usize) -> Option<(usize, usize)> {
    SENSITIVE_NAMES
        .iter()
        .filter_map(|name| lower[from..].find(name).map(|at| (from + at, name.len())))
        .min_by_key(|(start, _)| *start)
}

fn skip_spaces(bytes: &[u8], mut at: usize) -> usize {
    while at < bytes.len() && bytes[at].is_ascii_whitespace() {
        at += 1;
    }
    at
}

/// The end of the value that starts at `start`.
fn value_end(input: &str, start: usize) -> usize {
    input[start..]
        .find(ends_value)
        .map_or(input.len(), |at| start + at)
}

/// `text` with the value of every credential-looking `name=value`,
/// `name: value`, `"name":"value"` and `Bearer value` replaced.
pub fn redact_text(text: &str) -> String {
    let lower = text.to_ascii_lowercase();
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut copied = 0;
    let mut from = 0;
    while let Some((start, name_len)) = next_name(&lower, from) {
        let mut at = start + name_len;
        while at < bytes.len() && is_name_byte(bytes[at]) {
            at += 1;
        }
        if at < bytes.len() && matches!(bytes[at], b'"' | b'\'') {
            at += 1;
        }
        at = skip_spaces(bytes, at);
        if at >= bytes.len() || !matches!(bytes[at], b'=' | b':') {
            from = start + name_len;
            continue;
        }
        at = skip_spaces(bytes, at + 1);
        if at < bytes.len() && matches!(bytes[at], b'"' | b'\'') {
            at += 1;
        }
        let begin = at;
        let mut end = value_end(text, begin);
        if matches!(&lower[begin..end], "bearer" | "basic") {
            let next = skip_spaces(bytes, end);
            end = value_end(text, next);
        }
        if end == begin {
            from = begin;
            continue;
        }
        out.push_str(&text[copied..begin]);
        out.push_str(REDACTED);
        copied = end;
        from = end;
    }
    out.push_str(&text[copied..]);
    redact_bearer(&out)
}

/// A bare `Bearer value`, as in a logged header line with no field name.
fn redact_bearer(text: &str) -> String {
    let lower = text.to_ascii_lowercase();
    let mut out = String::with_capacity(text.len());
    let mut copied = 0;
    let mut from = 0;
    while let Some(at) = lower[from..].find("bearer ") {
        let begin = skip_spaces(text.as_bytes(), from + at + "bearer ".len());
        let end = value_end(text, begin);
        from = begin.max(from + at + 1);
        if end == begin || &text[begin..end] == REDACTED {
            continue;
        }
        out.push_str(&text[copied..begin]);
        out.push_str(REDACTED);
        copied = end;
        from = end;
    }
    out.push_str(&text[copied..]);
    out
}

/// `value` with every string redacted as text and every field whose name
/// marks a credential replaced outright.
pub fn redact_json(value: &mut Value) {
    match value {
        Value::String(text) => *text = redact_text(text),
        Value::Array(items) => items.iter_mut().for_each(redact_json),
        Value::Object(fields) => {
            for (name, field) in fields.iter_mut() {
                let name = name.to_ascii_lowercase();
                if SENSITIVE_NAMES.iter().any(|word| name.contains(word)) && !field.is_null() {
                    *field = Value::String(REDACTED.to_string());
                } else {
                    redact_json(field);
                }
            }
        }
        _ => {}
    }
}

fn truncate_chars(text: &str, max: usize) -> String {
    match text.char_indices().nth(max) {
        Some((at, _)) => format!("{}…", &text[..at]),
        None => text.to_string(),
    }
}

/// One log line: the engine's JSON records become a time, level, message and
/// fields; anything else is kept as the raw text it is.
pub fn parse_log_line(raw: &str) -> DebugLogLine {
    if let Ok(Value::Object(mut record)) = serde_json::from_str::<Value>(raw) {
        if let Some(Value::String(message)) = record.remove("message") {
            let text = |value: Option<Value>| match value {
                Some(Value::String(text)) => Some(text),
                _ => None,
            };
            let level = text(record.remove("level")).map(|level| level.to_ascii_lowercase());
            let time = text(record.remove("timestamp")).or_else(|| text(record.remove("time")));
            let fields = match record.remove("metadata") {
                Some(Value::Object(fields)) if !fields.is_empty() => {
                    let mut fields = Value::Object(fields);
                    redact_json(&mut fields);
                    Some(truncate_chars(&fields.to_string(), LOG_LINE_MAX_CHARS))
                }
                _ => None,
            };
            return DebugLogLine {
                time,
                level,
                message: truncate_chars(&redact_text(&message), LOG_LINE_MAX_CHARS),
                fields,
            };
        }
    }
    DebugLogLine {
        time: None,
        level: None,
        message: truncate_chars(&redact_text(raw), LOG_LINE_MAX_CHARS),
        fields: None,
    }
}

/// The service a log file belongs to: its name without the
/// `_<yyyymmdd>_<hhmm>` the engine appends when it opens a file.
fn service_of(file_name: &str) -> String {
    let stem = file_name.strip_suffix(".log").unwrap_or(file_name);
    let all_digits =
        |text: &str, len: usize| text.len() == len && text.bytes().all(|b| b.is_ascii_digit());
    stem.rsplit_once('_')
        .filter(|(_, time)| all_digits(time, 4))
        .and_then(|(rest, _)| rest.rsplit_once('_'))
        .filter(|(_, date)| all_digits(date, 8))
        .map_or(stem, |(service, _)| service)
        .to_string()
}

/// The last [`LOG_TAIL_LINES`] lines within the last [`LOG_TAIL_BYTES`] of a
/// file, and whether earlier lines were left out.
fn read_tail(path: &Path) -> std::io::Result<(Vec<String>, bool)> {
    let mut file = File::open(path)?;
    let len = file.metadata()?.len();
    let start = len.saturating_sub(LOG_TAIL_BYTES);
    file.seek(SeekFrom::Start(start))?;
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes)?;
    let text = String::from_utf8_lossy(&bytes);
    // A read that starts mid-file begins inside a line.
    let text = match (start > 0, text.find('\n')) {
        (true, Some(newline)) => &text[newline + 1..],
        _ => &text[..],
    };
    let lines: Vec<&str> = text
        .lines()
        .filter(|line| !line.trim().is_empty())
        .collect();
    let omitted = start > 0 || lines.len() > LOG_TAIL_LINES;
    let kept = lines.len().saturating_sub(LOG_TAIL_LINES);
    Ok((
        lines[kept..].iter().map(|line| line.to_string()).collect(),
        omitted,
    ))
}

/// The newest log file of each service in `dir`, tailed. The second value
/// says why nothing could be listed, when that is so.
pub fn read_logs(dir: &Path) -> (Vec<DebugLogFile>, Option<String>) {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(err) => {
            return (
                Vec::new(),
                Some(format!(
                    "Cannot read the log directory {}: {err}",
                    dir.display()
                )),
            )
        }
    };
    // File names carry their start time, so the greatest name is the newest.
    let mut newest: BTreeMap<String, String> = BTreeMap::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !name.ends_with(".log") {
            continue;
        }
        let slot = newest.entry(service_of(&name)).or_default();
        if name > *slot {
            *slot = name;
        }
    }
    let files = newest
        .into_iter()
        .map(|(service, file)| match read_tail(&dir.join(&file)) {
            Ok((lines, earlier_omitted)) => DebugLogFile {
                service,
                file,
                earlier_omitted,
                problem: None,
                lines: lines.iter().map(|line| parse_log_line(line)).collect(),
            },
            Err(err) => DebugLogFile {
                service,
                file,
                earlier_omitted: false,
                problem: Some(format!("Cannot read this file: {err}")),
                lines: Vec::new(),
            },
        })
        .collect();
    (files, None)
}

/// The engine's `/ready` body. Absent fields are the engine's way of saying
/// it could not tell, so they stay absent here.
#[derive(Deserialize)]
struct ReadyBody {
    ready: bool,
    version: Option<String>,
    #[serde(default)]
    migrations: MigrationsBody,
    #[serde(default)]
    services: ServicesBody,
}

#[derive(Default, Deserialize)]
struct MigrationsBody {
    applied: Option<String>,
    latest: Option<String>,
    pending: Option<u32>,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ServicesBody {
    db_proxy: bool,
    barkloader: bool,
}

fn parse_ready(body: &str) -> Option<DebugReady> {
    let body: ReadyBody = serde_json::from_str(body).ok()?;
    Some(DebugReady {
        ready: body.ready,
        version: body.version,
        migrations_applied: body.migrations.applied,
        migrations_latest: body.migrations.latest,
        migrations_pending: body.migrations.pending,
        db_proxy: body.services.db_proxy,
        barkloader: body.services.barkloader,
    })
}

/// Asks the engine on loopback whether it is ready. Built once, so its
/// connections are shared by every snapshot.
pub struct ReadyProbe {
    http: reqwest::Client,
}

impl ReadyProbe {
    pub fn new() -> Result<Self, HostError> {
        crate::install_tls_provider();
        let http = reqwest::Client::builder()
            .timeout(PROBE_TIMEOUT)
            .no_proxy()
            .build()
            .map_err(HostError::HttpClientBuild)?;
        Ok(ReadyProbe { http })
    }

    /// Reports exactly what the engine on `api_port` answered, or why it
    /// did not.
    pub async fn check(&self, api_port: u16) -> DebugProbe {
        let url = format!("http://127.0.0.1:{api_port}/ready");
        let failed = |reason: String| DebugProbe::Failed {
            url: url.clone(),
            reason,
        };
        let response = match self.http.get(&url).send().await {
            Ok(response) => response,
            Err(err) if err.is_timeout() => {
                return failed(format!(
                    "No answer within {} seconds: something is listening but not responding.",
                    PROBE_TIMEOUT.as_secs()
                ))
            }
            Err(err) if err.is_connect() => {
                return failed(format!(
                    "Connection refused: nothing is listening on port {api_port} yet."
                ))
            }
            Err(err) => return failed(err.to_string()),
        };
        let http_status = response.status().as_u16();
        let body = match response.text().await {
            Ok(body) => body,
            Err(err) => {
                return failed(format!(
                    "HTTP {http_status}, but the body could not be read: {err}"
                ))
            }
        };
        let ready = parse_ready(&body);
        DebugProbe::Answered {
            url,
            http_status,
            body: ready
                .is_none()
                .then(|| truncate_chars(&redact_text(&body), LOG_LINE_MAX_CHARS)),
            ready,
        }
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    use super::*;

    #[test]
    fn test_redact_text_hides_credential_values() {
        let cases = [
            ("token=abc123&x=1", "token=[redacted]&x=1"),
            (
                "GET /a?access_token=abc&b=2",
                "GET /a?access_token=[redacted]&b=2",
            ),
            ("Authorization: Bearer abc.def", "Authorization: [redacted]"),
            (
                "sent Bearer abc.def to api",
                "sent Bearer [redacted] to api",
            ),
            (
                r#"{"clientSecret":"s3cr3t","id":"c1"}"#,
                r#"{"clientSecret":"[redacted]","id":"c1"}"#,
            ),
            (
                "password: hunter2 retrying",
                "password: [redacted] retrying",
            ),
            ("X-Api-Key: k-123", "X-Api-Key: [redacted]"),
            ("nothing secret-looking here", "nothing secret-looking here"),
            ("the token expired", "the token expired"),
            ("héllo token=é1 done", "héllo token=[redacted] done"),
        ];
        for (input, want) in cases {
            assert_eq!(redact_text(input), want, "input: {input}");
        }
    }

    #[test]
    fn test_redact_json_replaces_credential_fields_and_scrubs_strings() {
        let mut value = serde_json::json!({
            "clientSecret": "s3cr3t",
            "nested": { "authToken": "t", "url": "http://x/?token=abc", "count": 3 },
            "absent": null,
            "idempotencyKey": "exec-1:task-1"
        });
        redact_json(&mut value);
        assert_eq!(
            value,
            serde_json::json!({
                "clientSecret": "[redacted]",
                "nested": { "authToken": "[redacted]", "url": "http://x/?token=[redacted]", "count": 3 },
                "absent": null,
                "idempotencyKey": "exec-1:task-1"
            })
        );
    }

    #[test]
    fn test_parse_log_line_reads_engine_records_and_keeps_other_text_raw() {
        let record = r#"{"level":"ERROR","message":"Task failed","timestamp":"2026-12-04T06:20:48Z","metadata":{"task":"action-1","apiToken":"x"},"service":"workflow"}"#;
        let line = parse_log_line(record);
        assert_eq!(line.level.as_deref(), Some("error"));
        assert_eq!(line.time.as_deref(), Some("2026-12-04T06:20:48Z"));
        assert_eq!(line.message, "Task failed");
        let fields = line.fields.expect("metadata kept");
        assert!(
            fields.contains("action-1") && !fields.contains("\"x\""),
            "{fields}"
        );

        let raw = parse_log_line("panic: boom token=abc");
        assert_eq!(raw.level, None);
        assert_eq!(raw.message, "panic: boom token=[redacted]");

        let empty_metadata = parse_log_line(r#"{"level":"info","message":"up","metadata":{}}"#);
        assert_eq!(empty_metadata.fields, None);
    }

    #[test]
    fn test_service_of_strips_the_start_time() {
        let cases = [
            ("migrate_20261204_0542.log", "migrate"),
            ("db-proxy_20261204_0542.log", "db-proxy"),
            ("sceneManager_20261204_0542.log", "sceneManager"),
            ("orchestrator.log", "orchestrator"),
            ("odd_name_1.log", "odd_name_1"),
        ];
        for (file, want) in cases {
            assert_eq!(service_of(file), want, "file: {file}");
        }
    }

    fn scratch_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("woofx3-debug-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create scratch dir");
        dir
    }

    #[test]
    fn test_read_logs_tails_the_newest_file_of_each_service() {
        let dir = scratch_dir("logs");
        fs::write(dir.join("migrate_20261203_0900.log"), "old run\n").unwrap();
        let lines: String = (0..100).map(|n| format!("line {n}\n")).collect();
        fs::write(dir.join("migrate_20261204_0542.log"), lines).unwrap();
        fs::write(
            dir.join("api_20261204_0542.log"),
            "{\"level\":\"info\",\"message\":\"listening\"}\n",
        )
        .unwrap();
        fs::write(dir.join("notes.txt"), "not a log").unwrap();

        let (files, problem) = read_logs(&dir);
        assert_eq!(problem, None);
        let services: Vec<&str> = files.iter().map(|file| file.service.as_str()).collect();
        assert_eq!(services, ["api", "migrate"]);
        let migrate = &files[1];
        assert_eq!(migrate.file, "migrate_20261204_0542.log");
        assert_eq!(migrate.lines.len(), LOG_TAIL_LINES);
        assert_eq!(migrate.lines.last().unwrap().message, "line 99");
        assert!(migrate.earlier_omitted);
        assert_eq!(files[0].lines[0].message, "listening");
        assert!(!files[0].earlier_omitted);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn test_read_logs_drops_the_line_a_byte_limit_cut_in_half() {
        let dir = scratch_dir("cut");
        let long = "x".repeat(1000);
        let body: String = (0..200).map(|n| format!("{n} {long}\n")).collect();
        fs::write(dir.join("api_20261204_0542.log"), body).unwrap();
        let (files, _) = read_logs(&dir);
        let first = &files[0].lines[0].message;
        assert!(
            first.contains(' ') && first.ends_with(&long),
            "a whole line: {first}"
        );
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn test_read_logs_says_why_a_missing_directory_has_no_logs() {
        let dir = std::env::temp_dir().join(format!("woofx3-debug-{}-absent", std::process::id()));
        let (files, problem) = read_logs(&dir);
        assert!(files.is_empty());
        assert!(problem
            .expect("a reason")
            .contains("Cannot read the log directory"));
    }

    /// Serves one canned HTTP response on a free loopback port.
    async fn serve_once(response: &'static str) -> u16 {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = [0u8; 1024];
            let _ = socket.read(&mut request).await;
            socket.write_all(response.as_bytes()).await.unwrap();
        });
        port
    }

    #[tokio::test]
    async fn test_probe_ready_reads_a_503_body_as_not_ready() {
        let body = r#"{"ready":false,"version":"v0.90.1","migrations":{"applied":"0082_x","latest":"0089_y","pending":7},"services":{"dbProxy":true,"barkloader":false}}"#;
        let response: &'static str = Box::leak(
            format!(
                "HTTP/1.1 503 Service Unavailable\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .into_boxed_str(),
        );
        let port = serve_once(response).await;
        match ReadyProbe::new().expect("a probe").check(port).await {
            DebugProbe::Answered {
                http_status,
                ready: Some(ready),
                body: None,
                ..
            } => {
                assert_eq!(http_status, 503);
                assert!(!ready.ready && ready.db_proxy && !ready.barkloader);
                assert_eq!(ready.version.as_deref(), Some("v0.90.1"));
                assert_eq!(ready.migrations_pending, Some(7));
                assert_eq!(ready.migrations_applied.as_deref(), Some("0082_x"));
            }
            other => panic!("unexpected probe: {other:?}"),
        }
    }

    #[tokio::test]
    async fn test_probe_ready_keeps_a_body_it_cannot_read() {
        let port = serve_once(
            "HTTP/1.1 502 Bad Gateway\r\nContent-Length: 11\r\nConnection: close\r\n\r\nbad gateway",
        )
        .await;
        match ReadyProbe::new().expect("a probe").check(port).await {
            DebugProbe::Answered {
                http_status: 502,
                ready: None,
                body: Some(body),
                ..
            } => {
                assert_eq!(body, "bad gateway");
            }
            other => panic!("unexpected probe: {other:?}"),
        }
    }

    #[tokio::test]
    async fn test_probe_ready_names_a_refused_connection() {
        let port = {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            listener.local_addr().unwrap().port()
        };
        match ReadyProbe::new().expect("a probe").check(port).await {
            DebugProbe::Failed { reason, .. } => {
                assert!(reason.starts_with("Connection refused"), "{reason}")
            }
            other => panic!("unexpected probe: {other:?}"),
        }
    }
}
