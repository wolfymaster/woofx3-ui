//! The sidecar supervisor against a real child process: the fake
//! orchestrator in tests/support/fake_orchestrator.rs.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::sync::{mpsc, watch};
use tokio::task::JoinHandle;
use tokio::time::timeout;
use tokio_util::sync::CancellationToken;
use woofx3_companion_core::backoff::Backoff;
use woofx3_companion_core::boot::{BootEvent, EngineEvent};
use woofx3_companion_core::host::{
    run_sidecar_with, EngineCommand, EnginePhase, EngineStatus, RestartRequest, ServiceStatus,
    SidecarLink, SidecarOptions, SidecarSpec, StatusEvent, StopCause,
};

const FAKE_ORCHESTRATOR: &str = env!("CARGO_BIN_EXE_fake-orchestrator");
/// Generous, so a slow CI machine does not fail a test that is not slow.
const WITHIN: Duration = Duration::from_secs(20);

/// A scratch directory per test, removed when the test ends.
struct Scratch(PathBuf);

impl Scratch {
    fn new(name: &str) -> Self {
        let dir =
            std::env::temp_dir().join(format!("woofx3-sidecar-{name}-{}", std::process::id()));
        if dir.exists() {
            std::fs::remove_dir_all(&dir).expect("clear an old scratch directory");
        }
        std::fs::create_dir_all(&dir).expect("create the scratch directory");
        Scratch(dir)
    }

    fn path(&self, name: &str) -> PathBuf {
        self.0.join(name)
    }

    /// The values recorded under `key`, in order.
    fn recorded(&self, key: &str) -> Vec<String> {
        let raw = std::fs::read_to_string(self.path("record")).unwrap_or_default();
        raw.lines()
            .filter_map(|line| line.split_once('='))
            .filter(|(name, _)| *name == key)
            .map(|(_, value)| value.to_string())
            .collect()
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn spec(scratch: &Scratch, script: &str) -> SidecarSpec {
    SidecarSpec {
        program: PathBuf::from(FAKE_ORCHESTRATOR),
        args: vec![OsString::from("--engine-arg")],
        current_dir: scratch.0.clone(),
        env: vec![
            ("FAKE_ORCHESTRATOR_SCRIPT".into(), script.into()),
            (
                "FAKE_ORCHESTRATOR_RECORD".into(),
                scratch.path("record").into(),
            ),
            ("FAKE_ORCHESTRATOR_RUNS".into(), scratch.path("runs").into()),
            ("FAKE_ORCHESTRATOR_GATE".into(), scratch.path("gate").into()),
            ("FAKE_ENGINE_SETTING".into(), "on".into()),
        ],
    }
}

fn full_jitter() -> f64 {
    1.0
}

fn options() -> SidecarOptions {
    SidecarOptions {
        backoff: Backoff {
            initial: Duration::from_millis(200),
            max: Duration::from_millis(800),
        },
        stop_grace: Duration::from_secs(10),
        stable_after: Duration::from_secs(60),
        jitter: full_jitter,
    }
}

/// A running supervisor, every phase it went through, and its stop switch.
struct Running {
    status: watch::Receiver<EngineStatus>,
    phases: Arc<Mutex<Vec<EnginePhase>>>,
    cancel: CancellationToken,
    task: JoinHandle<()>,
}

fn start(spec: SidecarSpec, options: SidecarOptions) -> Running {
    start_linked(spec, options, SidecarLink::detached())
}

/// A running supervisor that takes restart requests on the sender returned.
fn start_restartable(
    spec: SidecarSpec,
    options: SidecarOptions,
) -> (Running, mpsc::UnboundedSender<RestartRequest>) {
    let (restart, restarts) = mpsc::unbounded_channel();
    let link = SidecarLink {
        restarts,
        ..SidecarLink::detached()
    };
    (start_linked(spec, options, link), restart)
}

fn start_linked(spec: SidecarSpec, options: SidecarOptions, link: SidecarLink) -> Running {
    let (status_tx, status) = watch::channel(EngineStatus::starting());
    let phases = Arc::new(Mutex::new(Vec::new()));
    let mut recorder = status.clone();
    let recorded = Arc::clone(&phases);
    tokio::spawn(async move {
        loop {
            let phase = recorder.borrow_and_update().phase.clone();
            {
                let mut phases = recorded.lock().expect("phases lock");
                if phases.last() != Some(&phase) {
                    phases.push(phase);
                }
            }
            if recorder.changed().await.is_err() {
                return;
            }
        }
    });
    let cancel = CancellationToken::new();
    let task = tokio::spawn(run_sidecar_with(
        spec,
        options,
        status_tx,
        link,
        cancel.clone(),
    ));
    Running {
        status,
        phases,
        cancel,
        task,
    }
}

impl Running {
    async fn wait_for(&mut self, what: &str, done: impl FnMut(&EngineStatus) -> bool) {
        let phases = Arc::clone(&self.phases);
        timeout(WITHIN, self.status.wait_for(done))
            .await
            .unwrap_or_else(|_| panic!("timed out waiting for {what}; phases: {phases:?}"))
            .unwrap_or_else(|_| panic!("the supervisor ended before {what}"));
    }

    fn phases(&self) -> Vec<EnginePhase> {
        self.phases.lock().expect("phases lock").clone()
    }

    fn restart_attempts(&self) -> Vec<u32> {
        self.phases()
            .into_iter()
            .filter_map(|phase| match phase {
                EnginePhase::Restarting { attempt, .. } => Some(attempt),
                _ => None,
            })
            .collect()
    }

    /// Stops the supervisor and waits for it, returning the final status.
    async fn stop(self) -> EngineStatus {
        self.cancel.cancel();
        timeout(WITHIN, self.task)
            .await
            .expect("the supervisor stops in time")
            .expect("the supervisor does not panic");
        let status = self.status.borrow().clone();
        status
    }
}

fn is_ready(status: &EngineStatus) -> bool {
    status.phase == EnginePhase::Ready
}

#[cfg(unix)]
fn process_exists(pid: u32) -> bool {
    // Signal 0 checks for the process without sending anything.
    let pid = libc::pid_t::try_from(pid).expect("a pid fits");
    unsafe { libc::kill(pid, 0) == 0 }
}

#[cfg(unix)]
async fn wait_until_gone(pid: u32) {
    let gone = timeout(WITHIN, async {
        while process_exists(pid) {
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    })
    .await;
    assert!(gone.is_ok(), "process {pid} is still running");
}

fn only(values: Vec<String>, what: &str) -> String {
    assert_eq!(values.len(), 1, "expected one {what}, got {values:?}");
    values.into_iter().next().expect("one value")
}

#[tokio::test]
async fn test_sidecar_reports_ready_and_stops_when_stdin_closes() {
    let scratch = Scratch::new("ready");
    let mut running = start(spec(&scratch, "ready"), options());
    running.wait_for("ready", is_ready).await;

    let status = running.status.borrow().clone();
    assert_eq!(status.services.get("api"), Some(&ServiceStatus::Healthy));
    assert_eq!(
        status.services.get("sceneManager"),
        Some(&ServiceStatus::Healthy)
    );

    let started = std::time::Instant::now();
    let stopped = running.stop().await;
    // The fake stops on stdin closing, long before the grace period.
    assert!(started.elapsed() < Duration::from_secs(5));
    assert_eq!(stopped.phase, EnginePhase::Stopped(StopCause::Requested));
    assert_eq!(stopped.services.get("api"), Some(&ServiceStatus::Stopped));
    assert_eq!(stopped.kill_failure, None);

    assert_eq!(
        scratch.recorded("arg"),
        vec![
            "--engine-arg".to_string(),
            "--exit-on-stdin-eof".to_string()
        ]
    );
    assert_eq!(
        scratch.recorded("env:WOOFX3_SUPERVISOR_STATUS"),
        vec!["stdout-jsonl".to_string()]
    );
    assert_eq!(
        scratch.recorded("env:FAKE_ENGINE_SETTING"),
        vec!["on".to_string()]
    );
    let cwd = PathBuf::from(only(scratch.recorded("cwd"), "working directory"));
    assert_eq!(
        cwd.canonicalize().expect("cwd exists"),
        scratch.0.canonicalize().expect("scratch exists")
    );
}

#[tokio::test]
async fn test_sidecar_restarts_with_growing_backoff_until_a_run_succeeds() {
    let scratch = Scratch::new("restarts");
    let mut running = start(spec(&scratch, "fail-runs:2"), options());
    running.wait_for("ready", is_ready).await;

    let phases = running.phases();
    let restarts: Vec<(u32, Duration, String)> = phases
        .iter()
        .filter_map(|phase| match phase {
            EnginePhase::Restarting {
                attempt,
                after,
                reason,
            } => Some((*attempt, *after, reason.clone())),
            _ => None,
        })
        .collect();
    assert_eq!(restarts.len(), 2, "phases: {phases:?}");
    assert_eq!(restarts[0].0, 1);
    assert_eq!(restarts[0].1, Duration::from_millis(200));
    assert_eq!(restarts[1].0, 2);
    assert_eq!(restarts[1].1, Duration::from_millis(400));
    for (_, _, reason) in &restarts {
        assert!(
            reason.contains("services.json not found"),
            "the reason quotes the orchestrator's error: {reason}"
        );
    }
    assert!(phases.contains(&EnginePhase::Starting { attempt: 2 }));

    running.stop().await;
}

#[tokio::test]
async fn test_sidecar_backoff_stays_at_its_cap() {
    let scratch = Scratch::new("cap");
    let mut options = options();
    options.backoff = Backoff {
        initial: Duration::from_millis(100),
        max: Duration::from_millis(200),
    };
    let mut running = start(spec(&scratch, "fail"), options);
    running
        .wait_for("four restarts", |status| {
            matches!(status.phase, EnginePhase::Restarting { attempt, .. } if attempt >= 4)
        })
        .await;
    let delays: Vec<Duration> = running
        .phases()
        .into_iter()
        .filter_map(|phase| match phase {
            EnginePhase::Restarting { after, .. } => Some(after),
            _ => None,
        })
        .collect();
    assert_eq!(
        &delays[..4],
        &[
            Duration::from_millis(100),
            Duration::from_millis(200),
            Duration::from_millis(200),
            Duration::from_millis(200),
        ]
    );
    running.stop().await;
}

#[tokio::test]
async fn test_sidecar_backoff_starts_over_after_a_stable_run() {
    let scratch = Scratch::new("stable");
    let mut options = options();
    options.stable_after = Duration::from_millis(100);
    let running = start(spec(&scratch, "ready-then-exit:300"), options);
    timeout(WITHIN, async {
        while running.restart_attempts().len() < 3 {
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    })
    .await
    .expect("three restarts");
    assert_eq!(&running.restart_attempts()[..3], &[1, 1, 1]);
    running.stop().await;
}

#[tokio::test]
async fn test_sidecar_backoff_grows_after_runs_shorter_than_stable() {
    let scratch = Scratch::new("unstable");
    let running = start(spec(&scratch, "ready-then-exit:50"), options());
    timeout(WITHIN, async {
        while running.restart_attempts().len() < 2 {
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    })
    .await
    .expect("two restarts");
    assert_eq!(&running.restart_attempts()[..2], &[1, 2]);
    running.stop().await;
}

// On Windows the tree kill is the orchestrator's own job object, which the
// engine's build/orchestrator/process_test.go covers; here only the
// orchestrator itself can be checked, and only on Unix.
#[tokio::test]
async fn test_sidecar_kills_an_orchestrator_that_ignores_the_stop_request() {
    let scratch = Scratch::new("stubborn");
    let mut options = options();
    options.stop_grace = Duration::from_millis(300);
    let mut running = start(spec(&scratch, "stubborn"), options);
    running.wait_for("ready", is_ready).await;

    let stopped = running.stop().await;
    assert_eq!(stopped.phase, EnginePhase::Stopped(StopCause::Requested));
    #[cfg(unix)]
    {
        let pid: u32 = only(scratch.recorded("pid"), "pid").parse().expect("a pid");
        wait_until_gone(pid).await;
    }
}

#[cfg(unix)]
#[tokio::test]
async fn test_sidecar_stop_kills_the_services_the_orchestrator_started() {
    let scratch = Scratch::new("tree");
    let mut options = options();
    options.stop_grace = Duration::from_millis(300);
    let mut running = start(spec(&scratch, "stubborn-with-service"), options);
    running.wait_for("ready", is_ready).await;
    let service: u32 = only(scratch.recorded("service_pid"), "service pid")
        .parse()
        .expect("a pid");
    assert!(process_exists(service));

    running.stop().await;
    wait_until_gone(service).await;
}

#[cfg(unix)]
#[tokio::test]
async fn test_sidecar_kills_the_services_a_crashed_orchestrator_left_behind() {
    let scratch = Scratch::new("orphans");
    let mut running = start(spec(&scratch, "fail-leaving-service"), options());
    running
        .wait_for("a restart", |status| {
            matches!(status.phase, EnginePhase::Restarting { .. })
        })
        .await;
    let first_service: u32 = scratch.recorded("service_pid")[0].parse().expect("a pid");
    wait_until_gone(first_service).await;
    running.stop().await;
}

#[tokio::test]
async fn test_sidecar_retries_a_program_that_cannot_start() {
    let scratch = Scratch::new("missing");
    let mut spec = spec(&scratch, "ready");
    spec.program = scratch.path(if cfg!(windows) {
        "no-orchestrator.exe"
    } else {
        "no-orchestrator"
    });
    let mut running = start(spec, options());
    running
        .wait_for("a restart", |status| {
            matches!(status.phase, EnginePhase::Restarting { .. })
        })
        .await;
    let EnginePhase::Restarting { reason, .. } = running.status.borrow().phase.clone() else {
        unreachable!("waited for a restart");
    };
    assert!(reason.starts_with("could not start"), "{reason}");
    assert!(reason.contains("no-orchestrator"), "{reason}");
    let stopped = running.stop().await;
    assert_eq!(stopped.phase, EnginePhase::Stopped(StopCause::Requested));
}

#[tokio::test]
async fn test_sidecar_stops_while_waiting_to_restart() {
    let scratch = Scratch::new("cancel-backoff");
    let mut options = options();
    options.backoff = Backoff {
        initial: Duration::from_secs(600),
        max: Duration::from_secs(600),
    };
    let mut running = start(spec(&scratch, "fail"), options);
    running
        .wait_for("a restart", |status| {
            matches!(status.phase, EnginePhase::Restarting { .. })
        })
        .await;
    let stopped = running.stop().await;
    assert_eq!(stopped.phase, EnginePhase::Stopped(StopCause::Requested));
    assert!(Path::new(&scratch.path("runs")).exists());
}

#[tokio::test]
async fn test_sidecar_stops_for_good_when_the_orchestrator_exits_cleanly() {
    let scratch = Scratch::new("clean-exit");
    let mut running = start(spec(&scratch, "ready-then-exit-cleanly"), options());
    timeout(WITHIN, &mut running.task)
        .await
        .expect("the supervisor ends on its own")
        .expect("the supervisor does not panic");
    let status = running.status.borrow().clone();
    let EnginePhase::Stopped(StopCause::ExitedOnItsOwn { reason }) = status.phase else {
        panic!("expected a stop on its own, got {:?}", status.phase);
    };
    assert!(reason.contains("exited"), "{reason}");
    assert_eq!(scratch.recorded("pid").len(), 1, "it is not started again");
    assert!(running.restart_attempts().is_empty());
}

#[cfg(unix)]
#[tokio::test]
async fn test_sidecar_dropped_without_a_stop_kills_the_tree() {
    let scratch = Scratch::new("dropped");
    let mut running = start(spec(&scratch, "stubborn-with-service"), options());
    running.wait_for("ready", is_ready).await;
    let orchestrator: u32 = only(scratch.recorded("pid"), "pid").parse().expect("a pid");
    let service: u32 = only(scratch.recorded("service_pid"), "service pid")
        .parse()
        .expect("a pid");

    running.task.abort();
    let _aborted = running.task.await;
    wait_until_gone(service).await;
    wait_until_gone(orchestrator).await;
}

#[tokio::test]
async fn test_sidecar_shows_the_migration_then_starts() {
    let scratch = Scratch::new("migrate");
    let mut running = start(spec(&scratch, "migrate-then-ready"), options());
    running
        .wait_for("migrating", |status| {
            status.phase == EnginePhase::Migrating { attempt: 0 }
                && status.services.get("migrate") == Some(&ServiceStatus::Starting)
        })
        .await;
    std::fs::write(scratch.path("gate"), b"").expect("open the gate");
    running
        .wait_for("ready", |status| status.phase == EnginePhase::Ready)
        .await;
    assert_eq!(
        running.status.borrow().services.get("migrate"),
        Some(&ServiceStatus::Completed)
    );
    running.cancel.cancel();
    timeout(WITHIN, running.task)
        .await
        .expect("stops in time")
        .expect("no panic");
}

/// A failed migration is final: running it again would fail the same way,
/// and the engine must not start on a half-migrated database.
#[tokio::test]
async fn test_sidecar_stops_for_good_when_the_migration_fails() {
    let scratch = Scratch::new("migrate-fails");
    let mut running = start(spec(&scratch, "step-fails:migrate"), options());
    running
        .wait_for("stopped", |status| {
            matches!(status.phase, EnginePhase::Stopped(_))
        })
        .await;
    let phase = running.status.borrow().phase.clone();
    let EnginePhase::Stopped(StopCause::MigrationFailed { reason }) = phase else {
        panic!("expected a failed migration, got {phase:?}");
    };
    assert!(
        reason.contains("the database migration failed (run-once step failed: exit status 1)"),
        "{reason}"
    );
    assert!(
        reason.contains("Stopped because a run-once step failed: migrate: exit status 1"),
        "{reason}"
    );
    let phases = running.phases();
    assert!(
        !phases
            .iter()
            .any(|phase| matches!(phase, EnginePhase::Restarting { .. })),
        "{phases:?}"
    );
    timeout(WITHIN, running.task)
        .await
        .expect("the supervisor ends on its own")
        .expect("no panic");
    assert_eq!(scratch.recorded("pid").len(), 1, "never started again");
}

/// Only the migration is final: any other failed step is a crash like any
/// other, restarted with backoff.
#[tokio::test]
async fn test_sidecar_restarts_after_another_step_fails() {
    let scratch = Scratch::new("step-fails");
    let mut running = start(spec(&scratch, "step-fails:seed"), options());
    running
        .wait_for("a restart", |status| {
            matches!(status.phase, EnginePhase::Restarting { .. })
        })
        .await;
    running.cancel.cancel();
    timeout(WITHIN, running.task)
        .await
        .expect("stops in time")
        .expect("no panic");
}

/// A migration that could not start migrated nothing, so it is a failure
/// like any other: restarted with backoff, as a passing spawn failure
/// would succeed on a later run.
#[tokio::test]
async fn test_sidecar_restarts_when_the_migration_cannot_start() {
    let scratch = Scratch::new("migrate-cannot-start");
    let mut running = start(spec(&scratch, "step-cannot-start:migrate"), options());
    running
        .wait_for("a second restart", |status| {
            matches!(status.phase, EnginePhase::Restarting { attempt: 2, .. })
        })
        .await;
    assert!(
        !running.phases().iter().any(|phase| matches!(
            phase,
            EnginePhase::Stopped(StopCause::MigrationFailed { .. })
        )),
        "{:?}",
        running.phases()
    );
    running.cancel.cancel();
    timeout(WITHIN, running.task)
        .await
        .expect("stops in time")
        .expect("no panic");
}

/// Waits for the next event `wanted` accepts, returning the ones before it.
async fn next_event(
    events: &mut mpsc::UnboundedReceiver<BootEvent>,
    what: &str,
    wanted: impl Fn(&BootEvent) -> bool,
) -> Vec<BootEvent> {
    let mut before = Vec::new();
    timeout(WITHIN, async {
        loop {
            let event = events
                .recv()
                .await
                .unwrap_or_else(|| panic!("the sidecar ended before {what}"));
            if wanted(&event) {
                return;
            }
            before.push(event);
        }
    })
    .await
    .unwrap_or_else(|_| panic!("timed out waiting for {what}; got {before:?}"));
    before
}

#[tokio::test]
async fn test_sidecar_writes_commands_to_stdin_and_still_stops_when_it_closes() {
    let scratch = Scratch::new("hold");
    let (events_tx, mut events) = mpsc::unbounded_channel();
    let (commands, commands_rx) = mpsc::unbounded_channel();
    let (status_tx, mut status) = watch::channel(EngineStatus::starting());
    let cancel = CancellationToken::new();
    let task = tokio::spawn(run_sidecar_with(
        spec(&scratch, "hold"),
        options(),
        status_tx,
        SidecarLink {
            events: events_tx,
            commands: commands_rx,
            ..SidecarLink::detached()
        },
        cancel.clone(),
    ));

    let before = next_event(&mut events, "the hold", |event| {
        matches!(
            event,
            BootEvent::Engine(EngineEvent::Status(StatusEvent::NeedsDecision(diagnosis)))
                if diagnosis.change_port_offered
        )
    })
    .await;
    assert_eq!(before, [BootEvent::Engine(EngineEvent::Spawned)]);

    commands
        .send(EngineCommand::Retry)
        .expect("the sidecar listens");
    next_event(&mut events, "the hold to clear", |event| {
        *event == BootEvent::Engine(EngineEvent::Status(StatusEvent::ConflictCleared))
    })
    .await;
    next_event(&mut events, "ready", |event| {
        matches!(
            event,
            BootEvent::Engine(EngineEvent::Status(StatusEvent::Ready { .. }))
        )
    })
    .await;
    assert_eq!(scratch.recorded("command"), [r#"{"command":"retry"}"#]);
    let ready = timeout(WITHIN, status.wait_for(is_ready))
        .await
        .expect("ready in time")
        .expect("the sidecar runs")
        .clone();
    assert_eq!(ready.ports.map(|ports| ports.api), Some(41000));

    cancel.cancel();
    timeout(WITHIN, task)
        .await
        .expect("closing stdin still stops the orchestrator")
        .expect("no panic");
    next_event(&mut events, "the exit", |event| {
        matches!(event, BootEvent::Engine(EngineEvent::Exited { .. }))
    })
    .await;
}

#[tokio::test]
async fn test_sidecar_restart_request_stops_and_starts_a_running_orchestrator() {
    let scratch = Scratch::new("restart-running");
    let (mut running, restart) = start_restartable(spec(&scratch, "ready"), options());
    running.wait_for("ready", is_ready).await;
    #[cfg(unix)]
    let first: u32 = only(scratch.recorded("pid"), "pid").parse().expect("a pid");

    restart.send(RestartRequest).expect("the sidecar listens");
    running
        .wait_for("the second run", |_| scratch.recorded("pid").len() == 2)
        .await;
    running.wait_for("ready again", is_ready).await;
    #[cfg(unix)]
    wait_until_gone(first).await;
    assert!(
        running.restart_attempts().is_empty(),
        "a requested restart does not wait: {:?}",
        running.phases()
    );
    assert!(running.phases().contains(&EnginePhase::Stopping));
    running.stop().await;
}

#[tokio::test]
async fn test_sidecar_restart_request_starts_a_sidecar_that_stopped_for_good() {
    let scratch = Scratch::new("restart-stopped");
    let (mut running, restart) =
        start_restartable(spec(&scratch, "ready-then-exit-cleanly"), options());
    running
        .wait_for("the stop on its own", |status| {
            matches!(
                status.phase,
                EnginePhase::Stopped(StopCause::ExitedOnItsOwn { .. })
            )
        })
        .await;
    assert!(!running.task.is_finished(), "it waits for a restart");

    restart.send(RestartRequest).expect("the sidecar listens");
    running
        .wait_for("the second run", |_| scratch.recorded("pid").len() == 2)
        .await;
    drop(restart);
    timeout(WITHIN, &mut running.task)
        .await
        .expect("with no one left to ask for a restart, it ends after stopping again")
        .expect("the supervisor does not panic");
}
