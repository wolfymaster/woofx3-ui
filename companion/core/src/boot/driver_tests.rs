use std::sync::Mutex;

use tokio::sync::mpsc::UnboundedReceiver;

use super::*;
use crate::boot::{BootState, EngineEvent, UserCommand};
use crate::clock::fake::FakeClock;
use crate::host::{EngineCommand, ServiceStatus, StatusEvent};

const START: EpochMillis = 1_000;

/// Records every effect it is given, and fails the ones it is told to.
#[derive(Default)]
struct FakeEffects {
    performed: Arc<Mutex<Vec<BootEffect>>>,
    failing: Vec<BootEffect>,
}

impl BootEffects for FakeEffects {
    fn perform(&mut self, effect: BootEffect) -> Result<(), BootError> {
        self.performed.lock().expect("effects lock").push(effect);
        if self.failing.contains(&effect) {
            return Err(BootError::EffectFailed {
                effect: effect.name(),
                reason: "told to fail".to_string(),
            });
        }
        Ok(())
    }
}

/// What [`run_boot`] reported through the callbacks [`observe`] made.
struct Observed {
    views: UnboundedReceiver<BootView>,
    refusals: UnboundedReceiver<BootError>,
}

/// Callbacks for [`run_boot`] that send each view and refusal on, so a test
/// can wait for them.
fn observe() -> (
    impl FnMut(&BootView) + Send + 'static,
    impl FnMut(&BootError) + Send + 'static,
    Observed,
) {
    let (views, shown) = tokio::sync::mpsc::unbounded_channel();
    let (refusals, refused) = tokio::sync::mpsc::unbounded_channel();
    // A test that does not wait for one has dropped its receiver.
    let view_changed = move |view: &BootView| {
        let _unwatched = views.send(view.clone());
    };
    let refused_with = move |error: &BootError| {
        let _unwatched = refusals.send(error.clone());
    };
    let observed = Observed {
        views: shown,
        refusals: refused,
    };
    (view_changed, refused_with, observed)
}

fn timeouts() -> BootTimeouts {
    BootTimeouts {
        startup: Duration::from_millis(500),
        retry: Duration::from_millis(100),
        change: Duration::from_millis(200),
        stop_grace: Duration::from_millis(300),
    }
}

fn driver(
    effects: FakeEffects,
) -> (
    BootDriver<FakeEffects>,
    Arc<FakeClock>,
    tokio::sync::mpsc::UnboundedReceiver<EpochMillis>,
) {
    let (clock, sleeps) = FakeClock::new(START);
    let clock = Arc::new(clock);
    let driver = BootDriver::start(
        BootContext::default(),
        timeouts(),
        Arc::clone(&clock) as Arc<dyn Clock>,
        effects,
    )
    .expect("started");
    (driver, clock, sleeps)
}

fn engine(event: EngineEvent) -> BootEvent {
    BootEvent::Engine(event)
}

fn needs_decision() -> BootEvent {
    engine(EngineEvent::Status(StatusEvent::NeedsDecision(
        crate::host::PortDiagnosis {
            service: "api".to_string(),
            port: 5050,
            error: "address already in use".to_string(),
            error_code: None,
            source: None,
            key: None,
            process: None,
            reserved: false,
            change_port_offered: false,
        },
    )))
}

#[test]
fn test_boot_driver_start_spawns_the_engine() {
    let effects = FakeEffects::default();
    let performed = Arc::clone(&effects.performed);
    let (driver, _, _) = driver(effects);
    assert_eq!(driver.boot().state, BootState::Preparing);
    assert_eq!(*performed.lock().expect("lock"), [BootEffect::SpawnEngine]);
    assert_eq!(driver.next_deadline(), None);
}

#[test]
fn test_boot_driver_start_fails_when_its_first_effect_fails() {
    let effects = FakeEffects {
        failing: vec![BootEffect::SpawnEngine],
        ..FakeEffects::default()
    };
    let (clock, _) = FakeClock::new(START);
    let started = BootDriver::start(BootContext::default(), timeouts(), Arc::new(clock), effects);
    assert!(matches!(started, Err(BootError::EffectFailed { .. })));
}

#[test]
fn test_boot_driver_keeps_timers_and_passes_on_the_rest() {
    let effects = FakeEffects::default();
    let performed = Arc::clone(&effects.performed);
    let (mut driver, clock, _) = driver(effects);
    driver
        .handle(&engine(EngineEvent::Spawned))
        .expect("spawned");
    assert_eq!(driver.next_deadline(), Some(START + 500));
    driver.handle(&needs_decision()).expect("held");
    assert_eq!(driver.next_deadline(), None);
    driver
        .handle(&BootEvent::User(UserCommand::Retry))
        .expect("retried");
    assert_eq!(driver.next_deadline(), Some(START + 100));
    assert_eq!(driver.take_due_timer(), None);
    clock.set(START + 100);
    assert_eq!(driver.take_due_timer(), Some(BootTimer::RetryTimeout));
    assert_eq!(driver.next_deadline(), None);
    assert_eq!(
        *performed.lock().expect("lock"),
        [
            BootEffect::SpawnEngine,
            BootEffect::SendCommand(EngineCommand::Retry),
        ]
    );
}

#[test]
fn test_boot_driver_refused_event_changes_nothing() {
    let (mut driver, _, _) = driver(FakeEffects::default());
    let before = driver.boot().clone();
    let refused = driver.handle(&BootEvent::User(UserCommand::ConfirmChange));
    assert!(matches!(
        refused,
        Err(BootError::IllegalTransition {
            state: BootState::Preparing,
            event: "user.confirm_change"
        })
    ));
    assert_eq!(*driver.boot(), before);
}

#[test]
fn test_boot_driver_failed_effect_still_takes_the_transition() {
    let effects = FakeEffects {
        failing: vec![BootEffect::CloseEngineStdin],
        ..FakeEffects::default()
    };
    let (mut driver, _, _) = driver(effects);
    driver
        .handle(&engine(EngineEvent::Spawned))
        .expect("spawned");
    let quit = driver.handle(&BootEvent::User(UserCommand::Quit));
    assert!(
        matches!(quit, Err(BootError::EffectFailed { effect, .. }) if effect == "close the engine's stdin")
    );
    assert_eq!(driver.boot().state, BootState::Stopping);
    assert_eq!(driver.next_deadline(), Some(START + 300));
}

#[tokio::test]
async fn test_run_boot_fails_the_boot_when_startup_times_out() {
    let (driver, clock, mut sleeps) = driver(FakeEffects::default());
    let (events, inbox) = tokio::sync::mpsc::unbounded_channel();
    let (view_changed, refused, mut observed) = observe();
    let run = tokio::spawn(run_boot(
        driver,
        inbox,
        CancellationToken::new(),
        view_changed,
        refused,
    ));
    assert!(matches!(
        observed.views.recv().await,
        Some(BootView::Starting { .. })
    ));
    events
        .send(engine(EngineEvent::Spawned))
        .expect("the boot listens");
    assert_eq!(sleeps.recv().await, Some(START + 500));
    clock.set(START + 500);
    assert_eq!(
        observed.views.recv().await,
        Some(BootView::Failed {
            failure: Some(crate::boot::BootFailure::StartupTimedOut)
        })
    );
    events
        .send(engine(EngineEvent::Status(StatusEvent::Service {
            name: "api".to_string(),
            status: ServiceStatus::Healthy,
            pid: None,
            message: None,
        })))
        .expect("the boot listens");
    drop(events);
    run.await.expect("the run ends when its inbox closes");
    assert!(matches!(
        observed.refusals.recv().await,
        Some(BootError::IllegalTransition {
            state: BootState::Failed,
            event: "status.service"
        })
    ));
    assert_eq!(observed.refusals.recv().await, None);
}

#[tokio::test]
async fn test_run_boot_ends_when_the_boot_is_over() {
    let (driver, _, _) = driver(FakeEffects::default());
    let (events, inbox) = tokio::sync::mpsc::unbounded_channel();
    for event in [
        engine(EngineEvent::Spawned),
        BootEvent::User(UserCommand::Quit),
        engine(EngineEvent::Exited {
            reason: "stopped on request".to_string(),
        }),
    ] {
        events.send(event).expect("queued");
    }
    let (view_changed, refused, mut observed) = observe();
    tokio::time::timeout(
        Duration::from_secs(5),
        run_boot(
            driver,
            inbox,
            CancellationToken::new(),
            view_changed,
            refused,
        ),
    )
    .await
    .expect("the run ends once the boot is stopped");
    let mut last = None;
    while let Ok(view) = observed.views.try_recv() {
        last = Some(view);
    }
    assert_eq!(last, Some(BootView::Stopped));
    assert_eq!(observed.refusals.recv().await, None);
}

#[tokio::test]
async fn test_run_boot_ends_when_cancelled() {
    let (driver, _, _) = driver(FakeEffects::default());
    let (_events, inbox) = tokio::sync::mpsc::unbounded_channel();
    let cancel = CancellationToken::new();
    cancel.cancel();
    tokio::time::timeout(
        Duration::from_secs(5),
        run_boot(driver, inbox, cancel, |_view| {}, |_error| {}),
    )
    .await
    .expect("the run ends once cancelled");
}
