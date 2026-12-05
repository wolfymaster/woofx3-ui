//! What the startup screen shows while the engine comes up: the engine's
//! services gathered into the few steps a person can follow, and whether the
//! engine is having trouble. The window words them; no service name or
//! orchestrator message is part of the contract except `detail`, which is for
//! the person to pass to support.

use serde::Serialize;

use crate::host::{EnginePhase, EngineStatus, LocalSession, ServiceStatus};

/// One step of the startup, in the order they happen.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum StartupStage {
    /// The engine's database and message bus, including updating the
    /// database after a new version.
    Data,
    /// Alerts, scenes, workflows, modules and the chat connection.
    Features,
    /// The engine's front door, and this host registering with it.
    Dashboard,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum StepState {
    Waiting,
    Working,
    Done,
    /// A part of this step did not come up healthy, or the engine had to be
    /// started again while this step was under way.
    Problem,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StartupStep {
    pub stage: StartupStage,
    pub state: StepState,
}

/// Why startup is taking more than one go.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum StartupTrouble {
    /// The engine stopped on its own and is being started again. `attempt`
    /// counts the restarts since the last stable run. `detail` is the
    /// orchestrator's own account, absent once the new attempt is under way.
    Retrying {
        attempt: u32,
        detail: Option<String>,
    },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct StartupProgress {
    pub steps: Vec<StartupStep>,
    pub trouble: Option<StartupTrouble>,
}

/// Which step each of the engine's services belongs to. Names must match the
/// `name` entries of the engine's build/config/services.json. A service not
/// listed here is left out of the steps, so a service the engine adds later
/// never holds one up.
const SERVICE_STAGES: &[(&str, StartupStage)] = &[
    ("message-bus", StartupStage::Data),
    ("migrate", StartupStage::Data),
    ("db-proxy", StartupStage::Data),
    ("barkloader", StartupStage::Features),
    ("wooflow", StartupStage::Features),
    ("connectors", StartupStage::Features),
    ("sceneManager", StartupStage::Features),
    ("api", StartupStage::Dashboard),
    ("edge", StartupStage::Dashboard),
];

const STAGES: [StartupStage; 3] = [
    StartupStage::Data,
    StartupStage::Features,
    StartupStage::Dashboard,
];

fn stage_of(service: &str) -> Option<StartupStage> {
    SERVICE_STAGES
        .iter()
        .find(|(name, _)| *name == service)
        .map(|(_, stage)| *stage)
}

fn is_up(status: ServiceStatus) -> bool {
    matches!(
        status,
        ServiceStatus::Healthy | ServiceStatus::Completed | ServiceStatus::Skipped
    )
}

impl StartupProgress {
    pub fn from_engine(engine: &EngineStatus, session: &LocalSession) -> Self {
        let engine_ready = engine.phase == EnginePhase::Ready;
        let mut steps: Vec<StartupStep> = STAGES
            .iter()
            .map(|&stage| StartupStep {
                stage,
                state: stage_state(stage, engine, engine_ready, session),
            })
            .collect();

        let trouble = match &engine.phase {
            EnginePhase::Restarting {
                attempt, reason, ..
            } => Some(StartupTrouble::Retrying {
                attempt: *attempt,
                detail: Some(reason.clone()),
            }),
            EnginePhase::Starting { attempt } if *attempt > 0 => Some(StartupTrouble::Retrying {
                attempt: *attempt,
                detail: None,
            }),
            _ => None,
        };
        let has_problem = steps.iter().any(|step| step.state == StepState::Problem);
        if matches!(engine.phase, EnginePhase::Restarting { .. }) && !has_problem {
            if let Some(step) = steps.iter_mut().find(|step| step.state != StepState::Done) {
                step.state = StepState::Problem;
            }
        }
        StartupProgress { steps, trouble }
    }
}

fn stage_state(
    stage: StartupStage,
    engine: &EngineStatus,
    engine_ready: bool,
    session: &LocalSession,
) -> StepState {
    let reported: Vec<ServiceStatus> = engine
        .services
        .iter()
        .filter(|(name, _)| stage_of(name) == Some(stage))
        .map(|(_, status)| *status)
        .collect();
    if reported.contains(&ServiceStatus::Unhealthy) {
        return StepState::Problem;
    }
    let expected = SERVICE_STAGES
        .iter()
        .filter(|(_, listed)| *listed == stage)
        .count();
    let up = engine_ready || (reported.len() == expected && reported.iter().all(|s| is_up(*s)));
    match (stage, up) {
        (StartupStage::Dashboard, true) if !matches!(session, LocalSession::Ready(_)) => {
            StepState::Working
        }
        (_, true) => StepState::Done,
        _ if reported.is_empty() => StepState::Waiting,
        _ => StepState::Working,
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::time::Duration;

    use super::*;
    use crate::host::ClientCredentials;

    fn engine(phase: EnginePhase, services: &[(&str, ServiceStatus)]) -> EngineStatus {
        EngineStatus {
            phase,
            services: services
                .iter()
                .map(|(name, status)| (name.to_string(), *status))
                .collect::<BTreeMap<_, _>>(),
            ports: None,
            kill_failure: None,
        }
    }

    fn states(progress: &StartupProgress) -> Vec<StepState> {
        progress.steps.iter().map(|step| step.state).collect()
    }

    fn ready_session() -> LocalSession {
        LocalSession::Ready(ClientCredentials {
            client_id: "id".into(),
            client_secret: "secret".into(),
        })
    }

    #[test]
    fn test_progress_nothing_reported_waits_on_every_step() {
        let progress = StartupProgress::from_engine(
            &engine(EnginePhase::Starting { attempt: 0 }, &[]),
            &LocalSession::Starting,
        );
        assert_eq!(
            states(&progress),
            [StepState::Waiting, StepState::Waiting, StepState::Waiting]
        );
        assert_eq!(progress.trouble, None);
    }

    #[test]
    fn test_progress_migrating_keeps_the_data_step_working() {
        let progress = StartupProgress::from_engine(
            &engine(
                EnginePhase::Migrating { attempt: 0 },
                &[
                    ("message-bus", ServiceStatus::Healthy),
                    ("migrate", ServiceStatus::Starting),
                ],
            ),
            &LocalSession::Starting,
        );
        assert_eq!(
            states(&progress),
            [StepState::Working, StepState::Waiting, StepState::Waiting]
        );
    }

    #[test]
    fn test_progress_a_step_is_done_once_all_its_services_are_up() {
        let progress = StartupProgress::from_engine(
            &engine(
                EnginePhase::Starting { attempt: 0 },
                &[
                    ("message-bus", ServiceStatus::Healthy),
                    ("migrate", ServiceStatus::Completed),
                    ("db-proxy", ServiceStatus::Healthy),
                    ("wooflow", ServiceStatus::Starting),
                ],
            ),
            &LocalSession::Starting,
        );
        assert_eq!(
            states(&progress),
            [StepState::Done, StepState::Working, StepState::Waiting]
        );
    }

    #[test]
    fn test_progress_an_unhealthy_service_is_a_problem_in_its_step() {
        let progress = StartupProgress::from_engine(
            &engine(
                EnginePhase::Starting { attempt: 0 },
                &[("wooflow", ServiceStatus::Unhealthy)],
            ),
            &LocalSession::Starting,
        );
        assert_eq!(progress.steps[1].state, StepState::Problem);
    }

    #[test]
    fn test_progress_an_unlisted_service_holds_nothing_up() {
        let progress = StartupProgress::from_engine(
            &engine(
                EnginePhase::Ready,
                &[("some-new-service", ServiceStatus::Starting)],
            ),
            &ready_session(),
        );
        assert_eq!(states(&progress), [StepState::Done; 3]);
    }

    #[test]
    fn test_progress_engine_ready_waits_for_the_dashboard_registration() {
        let waiting =
            StartupProgress::from_engine(&engine(EnginePhase::Ready, &[]), &LocalSession::Starting);
        assert_eq!(
            states(&waiting),
            [StepState::Done, StepState::Done, StepState::Working]
        );
        let registered =
            StartupProgress::from_engine(&engine(EnginePhase::Ready, &[]), &ready_session());
        assert_eq!(states(&registered), [StepState::Done; 3]);
    }

    #[test]
    fn test_progress_a_restart_marks_the_first_unfinished_step_and_carries_the_reason() {
        let progress = StartupProgress::from_engine(
            &engine(
                EnginePhase::Restarting {
                    attempt: 2,
                    after: Duration::from_secs(2),
                    reason: "exited with status 1".into(),
                },
                &[
                    ("message-bus", ServiceStatus::Healthy),
                    ("migrate", ServiceStatus::Completed),
                    ("db-proxy", ServiceStatus::Healthy),
                ],
            ),
            &LocalSession::Starting,
        );
        assert_eq!(
            states(&progress),
            [StepState::Done, StepState::Problem, StepState::Waiting]
        );
        assert_eq!(
            progress.trouble,
            Some(StartupTrouble::Retrying {
                attempt: 2,
                detail: Some("exited with status 1".into())
            })
        );
    }

    #[test]
    fn test_progress_a_later_attempt_is_still_trouble_without_the_reason() {
        let progress = StartupProgress::from_engine(
            &engine(EnginePhase::Starting { attempt: 3 }, &[]),
            &LocalSession::Starting,
        );
        assert_eq!(
            progress.trouble,
            Some(StartupTrouble::Retrying {
                attempt: 3,
                detail: None
            })
        );
    }
}
