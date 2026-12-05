use std::collections::BTreeSet;

use super::*;
use crate::host::{PortChange, PortSource};

const DECIDING: BootState = BootState::PortConflict(PortConflict::Deciding);
const RETRYING: BootState = BootState::PortConflict(PortConflict::Retrying);
const CONFIRMING: BootState = BootState::PortConflict(PortConflict::ConfirmingChange);
const CHANGING: BootState = BootState::PortConflict(PortConflict::Changing);
const SHOWING_URLS: BootState = BootState::PortConflict(PortConflict::ShowingUrls);

const ALL_STATES: [BootState; 12] = [
    BootState::Preparing,
    BootState::Starting,
    DECIDING,
    RETRYING,
    CONFIRMING,
    CHANGING,
    SHOWING_URLS,
    BootState::Ready,
    BootState::Degraded,
    BootState::Failed,
    BootState::Stopping,
    BootState::Stopped,
];

const OLD_URL: &str = "http://127.0.0.1:9101/browser-source/abc?key=k3y";
const NEW_URL: &str = "http://127.0.0.1:43211/browser-source/abc?key=k3y";

fn diagnosis(change_port_offered: bool) -> PortDiagnosis {
    PortDiagnosis {
        service: "sceneManager".to_string(),
        port: 9101,
        error: "address already in use".to_string(),
        error_code: Some(98),
        source: Some(PortSource::Persisted),
        key: Some("WOOFX3_SCENE_MANAGER_PORT".to_string()),
        process: None,
        reserved: false,
        change_port_offered,
    }
}

fn status(event: StatusEvent) -> BootEvent {
    BootEvent::Engine(EngineEvent::Status(event))
}

fn service(name: &str, status_now: ServiceStatus) -> BootEvent {
    status(StatusEvent::Service {
        name: name.to_string(),
        status: status_now,
        pid: None,
        message: None,
    })
}

fn ready() -> BootEvent {
    status(StatusEvent::Ready { ports: None })
}

fn failure(service: Option<&str>) -> BootEvent {
    status(StatusEvent::Error {
        service: service.map(str::to_string),
        message: "it broke".to_string(),
        diagnosis: None,
    })
}

fn needs_decision() -> BootEvent {
    status(StatusEvent::NeedsDecision(diagnosis(true)))
}

fn conflict_cleared() -> BootEvent {
    status(StatusEvent::ConflictCleared)
}

fn port_changed() -> BootEvent {
    status(StatusEvent::PortChanged(PortChange {
        service: "sceneManager".to_string(),
        old_port: 9101,
        new_port: 43211,
    }))
}

fn spawned() -> BootEvent {
    BootEvent::Engine(EngineEvent::Spawned)
}

fn spawn_failed() -> BootEvent {
    BootEvent::Engine(EngineEvent::SpawnFailed {
        reason: "no orchestrator".to_string(),
    })
}

fn exited() -> BootEvent {
    BootEvent::Engine(EngineEvent::Exited {
        reason: "exit status 1".to_string(),
    })
}

fn user(command: UserCommand) -> BootEvent {
    BootEvent::User(command)
}

fn timer(timer: BootTimer) -> BootEvent {
    BootEvent::Timer(timer)
}

/// One sample of every event the machine knows.
fn all_events() -> Vec<BootEvent> {
    vec![
        spawned(),
        spawn_failed(),
        exited(),
        service("api", ServiceStatus::Healthy),
        ready(),
        status(StatusEvent::Stopped),
        failure(Some("api")),
        needs_decision(),
        conflict_cleared(),
        port_changed(),
        user(UserCommand::Retry),
        user(UserCommand::ChangePort),
        user(UserCommand::ConfirmChange),
        user(UserCommand::Back),
        user(UserCommand::UrlsAcknowledged),
        user(UserCommand::RetryServices),
        user(UserCommand::OpenDiagnostics),
        user(UserCommand::Quit),
        timer(BootTimer::StartupTimeout),
        timer(BootTimer::RetryTimeout),
        timer(BootTimer::ChangeTimeout),
        timer(BootTimer::StopGrace),
    ]
}

fn with_services(services: &[(&str, ServiceStatus)]) -> BootContext {
    let mut context = BootContext::with_browser_source_urls(vec![OLD_URL.to_string()]);
    for (name, status) in services {
        context.services.insert(name.to_string(), *status);
    }
    context.conflict = Some(diagnosis(true));
    context
}

fn required_healthy() -> Vec<(&'static str, ServiceStatus)> {
    REQUIRED_SERVICES
        .iter()
        .map(|service| (*service, ServiceStatus::Healthy))
        .collect()
}

/// Every required service healthy, no optional one down, and a conflict
/// that offers a port change: every guard holds.
fn healthy() -> BootContext {
    with_services(&required_healthy())
}

fn optional_down() -> BootContext {
    let mut services = required_healthy();
    services.push(("sceneManager", ServiceStatus::Stopped));
    with_services(&services)
}

fn required_starting() -> BootContext {
    let mut services = required_healthy();
    services[0].1 = ServiceStatus::Starting;
    with_services(&services)
}

fn at(state: BootState, context: BootContext) -> Boot {
    Boot { state, context }
}

struct Case {
    name: &'static str,
    state: BootState,
    context: BootContext,
    event: BootEvent,
    target: BootState,
    effects: Vec<BootEffect>,
}

fn case(
    name: &'static str,
    state: BootState,
    context: BootContext,
    event: BootEvent,
    target: BootState,
    effects: Vec<BootEffect>,
) -> Case {
    Case {
        name,
        state,
        context,
        event,
        target,
        effects,
    }
}

use BootEffect::{
    ArmTimer, CloseEngineStdin, DisarmTimer, HandOffToApp, KillEngine, OpenDebugOverlay,
    RestartOptionalServices, SendCommand, SpawnEngine,
};
use BootTimer::{ChangeTimeout, RetryTimeout, StartupTimeout, StopGrace};

/// Every transition in the statechart.
fn transitions() -> Vec<Case> {
    let mut cases = vec![
        case(
            "preparing spawned",
            BootState::Preparing,
            healthy(),
            spawned(),
            BootState::Starting,
            vec![ArmTimer(StartupTimeout)],
        ),
        case(
            "preparing spawn failed",
            BootState::Preparing,
            healthy(),
            spawn_failed(),
            BootState::Failed,
            vec![],
        ),
        case(
            "preparing quit",
            BootState::Preparing,
            healthy(),
            user(UserCommand::Quit),
            BootState::Stopped,
            vec![],
        ),
        case(
            "starting service",
            BootState::Starting,
            healthy(),
            service("connectors", ServiceStatus::Starting),
            BootState::Starting,
            vec![],
        ),
        case(
            "starting needs decision",
            BootState::Starting,
            healthy(),
            needs_decision(),
            DECIDING,
            vec![DisarmTimer(StartupTimeout)],
        ),
        case(
            "starting ready, all healthy",
            BootState::Starting,
            healthy(),
            ready(),
            BootState::Ready,
            vec![
                DisarmTimer(StartupTimeout),
                HandOffToApp { degraded: false },
            ],
        ),
        case(
            "starting ready, optional down",
            BootState::Starting,
            optional_down(),
            ready(),
            BootState::Degraded,
            vec![DisarmTimer(StartupTimeout), HandOffToApp { degraded: true }],
        ),
        case(
            "starting required service failure",
            BootState::Starting,
            healthy(),
            failure(Some("db-proxy")),
            BootState::Failed,
            vec![DisarmTimer(StartupTimeout)],
        ),
        case(
            "starting orchestrator failure",
            BootState::Starting,
            healthy(),
            failure(None),
            BootState::Failed,
            vec![DisarmTimer(StartupTimeout)],
        ),
        case(
            "starting optional service failure",
            BootState::Starting,
            healthy(),
            failure(Some("sceneManager")),
            BootState::Starting,
            vec![],
        ),
        case(
            "starting exited",
            BootState::Starting,
            healthy(),
            exited(),
            BootState::Failed,
            vec![DisarmTimer(StartupTimeout)],
        ),
        case(
            "starting timeout",
            BootState::Starting,
            healthy(),
            timer(StartupTimeout),
            BootState::Failed,
            vec![DisarmTimer(StartupTimeout)],
        ),
        case(
            "starting diagnostics",
            BootState::Starting,
            healthy(),
            user(UserCommand::OpenDiagnostics),
            BootState::Starting,
            vec![OpenDebugOverlay],
        ),
        case(
            "starting quit",
            BootState::Starting,
            healthy(),
            user(UserCommand::Quit),
            BootState::Stopping,
            vec![
                DisarmTimer(StartupTimeout),
                CloseEngineStdin,
                ArmTimer(StopGrace),
            ],
        ),
        case(
            "deciding retry",
            DECIDING,
            healthy(),
            user(UserCommand::Retry),
            RETRYING,
            vec![SendCommand(EngineCommand::Retry), ArmTimer(RetryTimeout)],
        ),
        case(
            "deciding change port",
            DECIDING,
            healthy(),
            user(UserCommand::ChangePort),
            CONFIRMING,
            vec![],
        ),
        case(
            "deciding service",
            DECIDING,
            healthy(),
            service("api", ServiceStatus::Healthy),
            DECIDING,
            vec![],
        ),
        case(
            "retrying cleared",
            RETRYING,
            healthy(),
            conflict_cleared(),
            BootState::Starting,
            vec![DisarmTimer(RetryTimeout), ArmTimer(StartupTimeout)],
        ),
        case(
            "retrying fresh diagnosis",
            RETRYING,
            healthy(),
            needs_decision(),
            DECIDING,
            vec![DisarmTimer(RetryTimeout)],
        ),
        case(
            "retrying timeout",
            RETRYING,
            healthy(),
            timer(RetryTimeout),
            DECIDING,
            vec![DisarmTimer(RetryTimeout)],
        ),
        case(
            "confirming confirm",
            CONFIRMING,
            healthy(),
            user(UserCommand::ConfirmChange),
            CHANGING,
            vec![
                SendCommand(EngineCommand::ChangePort),
                ArmTimer(ChangeTimeout),
            ],
        ),
        case(
            "confirming back",
            CONFIRMING,
            healthy(),
            user(UserCommand::Back),
            DECIDING,
            vec![],
        ),
        case(
            "changing port changed",
            CHANGING,
            healthy(),
            port_changed(),
            SHOWING_URLS,
            vec![DisarmTimer(ChangeTimeout)],
        ),
        case(
            "changing fresh diagnosis",
            CHANGING,
            healthy(),
            needs_decision(),
            DECIDING,
            vec![DisarmTimer(ChangeTimeout)],
        ),
        case(
            "changing timeout",
            CHANGING,
            healthy(),
            timer(ChangeTimeout),
            DECIDING,
            vec![DisarmTimer(ChangeTimeout)],
        ),
        case(
            "showing urls service",
            SHOWING_URLS,
            healthy(),
            service("api", ServiceStatus::Healthy),
            SHOWING_URLS,
            vec![],
        ),
        case(
            "showing urls ready",
            SHOWING_URLS,
            healthy(),
            ready(),
            SHOWING_URLS,
            vec![],
        ),
        case(
            "showing urls cleared",
            SHOWING_URLS,
            healthy(),
            conflict_cleared(),
            SHOWING_URLS,
            vec![],
        ),
        case(
            "showing urls acknowledged, all healthy",
            SHOWING_URLS,
            healthy(),
            user(UserCommand::UrlsAcknowledged),
            BootState::Ready,
            vec![HandOffToApp { degraded: false }],
        ),
        case(
            "showing urls acknowledged, optional down",
            SHOWING_URLS,
            optional_down(),
            user(UserCommand::UrlsAcknowledged),
            BootState::Degraded,
            vec![HandOffToApp { degraded: true }],
        ),
        case(
            "showing urls acknowledged, required not healthy",
            SHOWING_URLS,
            required_starting(),
            user(UserCommand::UrlsAcknowledged),
            BootState::Starting,
            vec![ArmTimer(StartupTimeout)],
        ),
        case(
            "degraded recovers",
            BootState::Degraded,
            optional_down(),
            service("sceneManager", ServiceStatus::Healthy),
            BootState::Ready,
            vec![],
        ),
        case(
            "degraded still down",
            BootState::Degraded,
            optional_down(),
            service("connectors", ServiceStatus::Healthy),
            BootState::Degraded,
            vec![],
        ),
        case(
            "degraded retry services",
            BootState::Degraded,
            optional_down(),
            user(UserCommand::RetryServices),
            BootState::Starting,
            vec![RestartOptionalServices, ArmTimer(StartupTimeout)],
        ),
        case(
            "degraded diagnostics",
            BootState::Degraded,
            optional_down(),
            user(UserCommand::OpenDiagnostics),
            BootState::Degraded,
            vec![OpenDebugOverlay],
        ),
        case(
            "degraded quit",
            BootState::Degraded,
            optional_down(),
            user(UserCommand::Quit),
            BootState::Stopping,
            vec![CloseEngineStdin, ArmTimer(StopGrace)],
        ),
        case(
            "failed retry",
            BootState::Failed,
            healthy(),
            user(UserCommand::Retry),
            BootState::Preparing,
            vec![KillEngine, SpawnEngine],
        ),
        case(
            "failed diagnostics",
            BootState::Failed,
            healthy(),
            user(UserCommand::OpenDiagnostics),
            BootState::Failed,
            vec![OpenDebugOverlay],
        ),
        case(
            "failed quit",
            BootState::Failed,
            healthy(),
            user(UserCommand::Quit),
            BootState::Stopped,
            vec![],
        ),
        case(
            "stopping exited",
            BootState::Stopping,
            healthy(),
            exited(),
            BootState::Stopped,
            vec![DisarmTimer(StopGrace)],
        ),
        case(
            "stopping grace over",
            BootState::Stopping,
            healthy(),
            timer(StopGrace),
            BootState::Stopped,
            vec![DisarmTimer(StopGrace), KillEngine],
        ),
    ];
    // What the conflict as a whole takes, in each of its steps.
    for (step, exit) in [
        (DECIDING, vec![]),
        (RETRYING, vec![DisarmTimer(RetryTimeout)]),
        (CONFIRMING, vec![]),
        (CHANGING, vec![DisarmTimer(ChangeTimeout)]),
        (SHOWING_URLS, vec![]),
    ] {
        let mut quit = exit.clone();
        quit.extend([CloseEngineStdin, ArmTimer(StopGrace)]);
        cases.push(case(
            "conflict exited",
            step,
            healthy(),
            exited(),
            BootState::Failed,
            exit,
        ));
        cases.push(case(
            "conflict quit",
            step,
            healthy(),
            user(UserCommand::Quit),
            BootState::Stopping,
            quit,
        ));
        cases.push(case(
            "conflict diagnostics",
            step,
            healthy(),
            user(UserCommand::OpenDiagnostics),
            step,
            vec![OpenDebugOverlay],
        ));
    }
    cases
}

#[test]
fn test_step_takes_every_transition_in_the_chart() {
    for case in transitions() {
        let (boot, effects) = step(&at(case.state, case.context), &case.event)
            .unwrap_or_else(|err| panic!("{} ({}): {err}", case.name, case.state));
        assert_eq!(boot.state, case.target, "{} ({})", case.name, case.state);
        assert_eq!(effects, case.effects, "{} ({})", case.name, case.state);
    }
}

/// Any pair of state and event the chart has no transition for is refused,
/// and every pair it has one for is taken: the transition table above is
/// the whole chart.
#[test]
fn test_step_refuses_every_event_the_chart_does_not_take() {
    let legal: BTreeSet<(String, &str)> = transitions()
        .iter()
        .map(|case| (case.state.to_string(), case.event.name()))
        .collect();
    for state in ALL_STATES {
        for event in all_events() {
            let result = step(&at(state, healthy()), &event);
            let pair = (state.to_string(), event.name());
            if legal.contains(&pair) {
                assert!(result.is_ok(), "{pair:?} is in the chart: {result:?}");
                continue;
            }
            match result {
                Err(BootError::Finished { state: refused, .. }) => {
                    assert!(state.is_final(), "{pair:?}");
                    assert_eq!(refused, state);
                }
                Err(BootError::IllegalTransition {
                    state: refused,
                    event: name,
                }) => {
                    assert!(!state.is_final(), "{pair:?}");
                    assert_eq!((refused, name), (state, event.name()));
                }
                other => panic!("{pair:?} is not in the chart, got {other:?}"),
            }
        }
    }
}

#[test]
fn test_step_refuses_when_a_guard_does_not_hold() {
    let mut no_change_port = healthy();
    no_change_port.conflict = Some(diagnosis(false));
    let mut no_conflict = healthy();
    no_conflict.conflict = None;
    let cases = [
        (
            "ready with a required service starting",
            at(BootState::Starting, required_starting()),
            ready(),
            "allRequiredHealthy",
        ),
        (
            "ready with no service reported",
            at(BootState::Starting, BootContext::default()),
            ready(),
            "allRequiredHealthy",
        ),
        (
            "change port on a port the engine will not change",
            at(DECIDING, no_change_port),
            user(UserCommand::ChangePort),
            "conflictIsBrowserSourcePort",
        ),
        (
            "change port with no conflict recorded",
            at(DECIDING, no_conflict),
            user(UserCommand::ChangePort),
            "conflictIsBrowserSourcePort",
        ),
    ];
    for (name, boot, event, expected) in cases {
        let result = step(&boot, &event);
        assert!(
            matches!(result, Err(BootError::GuardFailed { guard, .. }) if guard == expected),
            "{name}: {result:?}"
        );
    }
}

#[test]
fn test_step_records_what_the_transitions_learn() {
    let (boot, _) = step(&at(BootState::Preparing, healthy()), &spawn_failed()).expect("taken");
    assert_eq!(
        boot.context.failure,
        Some(BootFailure::SpawnFailed {
            reason: "no orchestrator".to_string()
        })
    );

    let (boot, _) =
        step(&at(BootState::Starting, healthy()), &failure(Some("api"))).expect("taken");
    assert!(matches!(
        boot.context.failure,
        Some(BootFailure::ServiceFailed { service: Some(ref service), .. }) if service == "api"
    ));

    let (boot, _) = step(&at(BootState::Starting, healthy()), &exited()).expect("taken");
    assert_eq!(
        boot.context.failure,
        Some(BootFailure::EngineExited {
            reason: "exit status 1".to_string()
        })
    );

    let (boot, _) =
        step(&at(BootState::Starting, healthy()), &timer(StartupTimeout)).expect("taken");
    assert_eq!(boot.context.failure, Some(BootFailure::StartupTimedOut));

    let (boot, _) = step(
        &at(BootState::Starting, healthy()),
        &failure(Some("connectors")),
    )
    .expect("taken");
    assert!(boot.context.failed_services.contains("connectors"));
    assert!(boot.context.failure.is_none());

    let (boot, _) = step(&at(CHANGING, healthy()), &port_changed()).expect("taken");
    assert_eq!(boot.context.new_source_urls, [NEW_URL]);
    assert_eq!(
        boot.context
            .port_change
            .map(|change| (change.old_port, change.new_port)),
        Some((9101, 43211))
    );

    let (boot, _) = step(&at(SHOWING_URLS, healthy()), &ready()).expect("taken");
    assert!(boot.context.ready_pending);

    let (boot, _) = step(&at(RETRYING, healthy()), &conflict_cleared()).expect("taken");
    assert!(boot.context.conflict.is_none());
}

#[test]
fn test_step_sets_the_conflict_notice_after_an_unresolved_step() {
    let cases = [
        (RETRYING, needs_decision(), ConflictNotice::FreshDiagnosis),
        (CHANGING, needs_decision(), ConflictNotice::FreshDiagnosis),
        (RETRYING, timer(RetryTimeout), ConflictNotice::RetryTimedOut),
        (
            CHANGING,
            timer(ChangeTimeout),
            ConflictNotice::ChangeTimedOut,
        ),
    ];
    for (state, event, notice) in cases {
        let (boot, _) = step(&at(state, healthy()), &event).expect("taken");
        assert_eq!(boot.state, DECIDING);
        assert_eq!(
            boot.context.notice,
            Some(notice),
            "{state} {}",
            event.name()
        );
    }
    let mut noticed = healthy();
    noticed.notice = Some(ConflictNotice::RetryTimedOut);
    let (boot, _) = step(&at(DECIDING, noticed), &user(UserCommand::Retry)).expect("taken");
    assert_eq!(boot.context.notice, None);
}

#[test]
fn test_step_restart_starts_over_with_only_the_browser_source_urls() {
    let mut failed = optional_down();
    failed.failure = Some(BootFailure::StartupTimedOut);
    let (boot, _) = step(&at(BootState::Failed, failed), &user(UserCommand::Retry)).expect("taken");
    assert_eq!(
        boot.context,
        BootContext::with_browser_source_urls(vec![OLD_URL.to_string()])
    );
}

#[test]
fn test_step_walks_the_conflict_loop() {
    let (mut boot, first) = start(BootContext::with_browser_source_urls(vec![
        OLD_URL.to_string()
    ]));
    assert_eq!(first, [SpawnEngine]);
    let mut walk = |event: BootEvent| {
        let (next, effects) = step(&boot, &event)
            .unwrap_or_else(|err| panic!("{} in {}: {err}", event.name(), boot.state));
        boot = next;
        (boot.state, effects)
    };
    assert_eq!(walk(spawned()).0, BootState::Starting);
    assert_eq!(walk(needs_decision()).0, DECIDING);
    assert_eq!(
        walk(user(UserCommand::Retry)),
        (
            RETRYING,
            vec![SendCommand(EngineCommand::Retry), ArmTimer(RetryTimeout)]
        )
    );
    assert_eq!(walk(needs_decision()).0, DECIDING);
    assert_eq!(walk(user(UserCommand::ChangePort)).0, CONFIRMING);
    assert_eq!(walk(user(UserCommand::Back)).0, DECIDING);
    assert_eq!(walk(user(UserCommand::ChangePort)).0, CONFIRMING);
    assert_eq!(walk(user(UserCommand::ConfirmChange)).0, CHANGING);
    assert_eq!(walk(port_changed()).0, SHOWING_URLS);
    assert_eq!(walk(conflict_cleared()).0, SHOWING_URLS);
    for service_name in REQUIRED_SERVICES {
        assert_eq!(
            walk(service(service_name, ServiceStatus::Healthy)).0,
            SHOWING_URLS
        );
    }
    assert_eq!(
        walk(service("sceneManager", ServiceStatus::Healthy)).0,
        SHOWING_URLS
    );
    assert_eq!(walk(ready()).0, SHOWING_URLS);
    assert_eq!(
        walk(user(UserCommand::UrlsAcknowledged)),
        (BootState::Ready, vec![HandOffToApp { degraded: false }])
    );
    assert_eq!(boot.context.new_source_urls, [NEW_URL]);
    assert!(matches!(
        step(&boot, &ready()),
        Err(BootError::Finished {
            state: BootState::Ready,
            ..
        })
    ));
}

#[test]
fn test_all_required_healthy_needs_every_required_service_healthy() {
    assert!(all_required_healthy(&healthy()));
    assert!(!all_required_healthy(&BootContext::default()));
    for required in REQUIRED_SERVICES {
        for status_now in [
            ServiceStatus::Starting,
            ServiceStatus::Unhealthy,
            ServiceStatus::Stopped,
            ServiceStatus::Skipped,
            ServiceStatus::Completed,
        ] {
            let mut context = healthy();
            context.services.insert(required.to_string(), status_now);
            assert!(!all_required_healthy(&context), "{required} {status_now}");
        }
    }
}

#[test]
fn test_optional_service_down_counts_failures_and_stopped_services() {
    let cases = [
        (None, None, false),
        (Some(ServiceStatus::Starting), None, false),
        (Some(ServiceStatus::Healthy), None, false),
        (Some(ServiceStatus::Unhealthy), None, true),
        (Some(ServiceStatus::Stopped), None, true),
        (Some(ServiceStatus::Skipped), None, true),
        (Some(ServiceStatus::Healthy), Some("sceneManager"), true),
        (None, Some("wooflow"), false),
    ];
    for (scene_manager, failed, down) in cases {
        let mut context = healthy();
        if let Some(status_now) = scene_manager {
            context
                .services
                .insert("sceneManager".to_string(), status_now);
        }
        if let Some(failed) = failed {
            context.failed_services.insert(failed.to_string());
        }
        assert_eq!(
            optional_service_down(&context),
            down,
            "{scene_manager:?} {failed:?}"
        );
        assert_eq!(no_optional_service_down(&context), !down);
    }
}

#[test]
fn test_record_service_clears_a_failure_once_healthy() {
    let mut context = healthy();
    context.failed_services.insert("connectors".to_string());
    record_service(&mut context, "connectors", ServiceStatus::Starting);
    assert!(context.failed_services.contains("connectors"));
    record_service(&mut context, "connectors", ServiceStatus::Healthy);
    assert!(!context.failed_services.contains("connectors"));
}

#[test]
fn test_failed_service_is_required_for_required_services_and_the_orchestrator() {
    assert!(failed_service_is_required(None));
    for required in REQUIRED_SERVICES {
        assert!(failed_service_is_required(Some(required)), "{required}");
    }
    for other in OPTIONAL_SERVICES.iter().chain(&["wooflow", "edge"]) {
        assert!(!failed_service_is_required(Some(other)), "{other}");
    }
}
