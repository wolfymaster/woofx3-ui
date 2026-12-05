//! The boot statechart as a pure reducer. Each state lists the events it
//! takes; any other event is refused with [`BootError`].
//!
//! Every state's entry and exit actions belong to a leaf state, so an
//! external transition's effects are the source's exit effects, then the
//! transition's own, then the target's entry effects.

use super::effect::BootEffect;
use super::event::{BootEvent, BootTimer, EngineEvent, UserCommand};
use super::state::{Boot, BootContext, BootFailure, BootState, ConflictNotice, PortConflict};
use super::urls::compute_new_source_urls;
use crate::host::{EngineCommand, PortDiagnosis, ServiceStatus, StatusEvent};

/// The services the app cannot run without. Must match service names in the
/// engine's build/config/services.json.
pub const REQUIRED_SERVICES: [&str; 4] = ["db-proxy", "api", "message-bus", "barkloader"];

/// The services the app runs without, degraded. Must match service names in
/// the engine's build/config/services.json.
pub const OPTIONAL_SERVICES: [&str; 2] = ["connectors", "sceneManager"];

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum BootError {
    #[error("the boot is over ({state}) and takes no more events, got {event}")]
    Finished {
        state: BootState,
        event: &'static str,
    },
    #[error("{event} is not allowed while the boot is {state}")]
    IllegalTransition {
        state: BootState,
        event: &'static str,
    },
    /// The state takes the event, but only when `guard` holds, and it does
    /// not.
    #[error("{event} while the boot is {state} needs {guard}, which does not hold")]
    GuardFailed {
        state: BootState,
        event: &'static str,
        guard: &'static str,
    },
    #[error("could not {effect}: {reason}")]
    EffectFailed {
        effect: &'static str,
        reason: String,
    },
}

/// A new boot in its initial state, and the effects of entering it.
pub fn start(context: BootContext) -> (Boot, Vec<BootEffect>) {
    let state = BootState::Preparing;
    (Boot { state, context }, entry_effects(state))
}

/// Takes `event` in `boot`'s state: the boot after it, and the effects it
/// asks for, in order. A refused event leaves nothing changed.
pub fn step(boot: &Boot, event: &BootEvent) -> Result<(Boot, Vec<BootEffect>), BootError> {
    let mut context = boot.context.clone();
    let mut actions = Vec::new();
    let target = transition(boot.state, &mut context, event, &mut actions)?;
    let Some(target) = target else {
        return Ok((
            Boot {
                state: boot.state,
                context,
            },
            actions,
        ));
    };
    let mut effects = exit_effects(boot.state);
    effects.append(&mut actions);
    effects.extend(entry_effects(target));
    Ok((
        Boot {
            state: target,
            context,
        },
        effects,
    ))
}

fn entry_effects(state: BootState) -> Vec<BootEffect> {
    match state {
        BootState::Preparing => vec![BootEffect::SpawnEngine],
        BootState::Starting => vec![BootEffect::ArmTimer(BootTimer::StartupTimeout)],
        BootState::PortConflict(PortConflict::Retrying) => {
            vec![BootEffect::ArmTimer(BootTimer::RetryTimeout)]
        }
        BootState::PortConflict(PortConflict::Changing) => {
            vec![BootEffect::ArmTimer(BootTimer::ChangeTimeout)]
        }
        BootState::Stopping => vec![
            BootEffect::CloseEngineStdin,
            BootEffect::ArmTimer(BootTimer::StopGrace),
        ],
        BootState::PortConflict(
            PortConflict::Deciding | PortConflict::ConfirmingChange | PortConflict::ShowingUrls,
        )
        | BootState::Ready
        | BootState::Degraded
        | BootState::Failed
        | BootState::Stopped => Vec::new(),
    }
}

fn exit_effects(state: BootState) -> Vec<BootEffect> {
    match state {
        BootState::Starting => vec![BootEffect::DisarmTimer(BootTimer::StartupTimeout)],
        BootState::PortConflict(PortConflict::Retrying) => {
            vec![BootEffect::DisarmTimer(BootTimer::RetryTimeout)]
        }
        BootState::PortConflict(PortConflict::Changing) => {
            vec![BootEffect::DisarmTimer(BootTimer::ChangeTimeout)]
        }
        BootState::Stopping => vec![BootEffect::DisarmTimer(BootTimer::StopGrace)],
        BootState::Preparing
        | BootState::PortConflict(
            PortConflict::Deciding | PortConflict::ConfirmingChange | PortConflict::ShowingUrls,
        )
        | BootState::Ready
        | BootState::Degraded
        | BootState::Failed
        | BootState::Stopped => Vec::new(),
    }
}

/// The target of `event` in `state`, None for an internal transition,
/// recording into `context` and pushing the transition's own effects.
fn transition(
    state: BootState,
    context: &mut BootContext,
    event: &BootEvent,
    effects: &mut Vec<BootEffect>,
) -> Result<Option<BootState>, BootError> {
    let refused = BootError::IllegalTransition {
        state,
        event: event.name(),
    };
    let guard_failed = |guard| BootError::GuardFailed {
        state,
        event: event.name(),
        guard,
    };
    match state {
        BootState::Ready | BootState::Stopped => Err(BootError::Finished {
            state,
            event: event.name(),
        }),
        BootState::Preparing => match event {
            BootEvent::Engine(EngineEvent::Spawned) => Ok(Some(BootState::Starting)),
            BootEvent::Engine(EngineEvent::SpawnFailed { reason }) => {
                context.failure = Some(BootFailure::SpawnFailed {
                    reason: reason.clone(),
                });
                Ok(Some(BootState::Failed))
            }
            BootEvent::User(UserCommand::Quit) => Ok(Some(BootState::Stopped)),
            _ => Err(refused),
        },
        BootState::Starting => match event {
            BootEvent::Engine(EngineEvent::Status(status)) => match status {
                StatusEvent::Service { name, status, .. } => {
                    record_service(context, name, *status);
                    Ok(None)
                }
                StatusEvent::NeedsDecision(diagnosis) => {
                    record_conflict(context, diagnosis);
                    Ok(Some(BootState::PortConflict(PortConflict::Deciding)))
                }
                StatusEvent::Ready { ports } => {
                    context.ports = *ports;
                    hand_off_to_app(context, effects)
                        .map(Some)
                        .ok_or_else(|| guard_failed("allRequiredHealthy"))
                }
                StatusEvent::Error {
                    service,
                    message,
                    diagnosis,
                } => {
                    if failed_service_is_required(service.as_deref()) {
                        context.failure = Some(BootFailure::ServiceFailed {
                            service: service.clone(),
                            message: message.clone(),
                            diagnosis: diagnosis.clone(),
                        });
                        return Ok(Some(BootState::Failed));
                    }
                    record_optional_failure(context, service.as_deref());
                    Ok(None)
                }
                StatusEvent::Stopped
                | StatusEvent::ConflictCleared
                | StatusEvent::PortChanged(_) => Err(refused),
            },
            BootEvent::Engine(EngineEvent::Exited { reason }) => {
                record_exit(context, reason);
                Ok(Some(BootState::Failed))
            }
            BootEvent::Timer(BootTimer::StartupTimeout) => {
                context.failure = Some(BootFailure::StartupTimedOut);
                Ok(Some(BootState::Failed))
            }
            BootEvent::User(UserCommand::OpenDiagnostics) => {
                effects.push(BootEffect::OpenDebugOverlay);
                Ok(None)
            }
            BootEvent::User(UserCommand::Quit) => Ok(Some(BootState::Stopping)),
            _ => Err(refused),
        },
        BootState::PortConflict(step) => {
            port_conflict(step, context, event, effects, refused, guard_failed)
        }
        BootState::Degraded => match event {
            BootEvent::Engine(EngineEvent::Status(StatusEvent::Service {
                name, status, ..
            })) => {
                record_service(context, name, *status);
                if all_required_healthy(context) && no_optional_service_down(context) {
                    return Ok(Some(BootState::Ready));
                }
                Ok(None)
            }
            BootEvent::User(UserCommand::RetryServices) => {
                effects.push(BootEffect::RestartOptionalServices);
                Ok(Some(BootState::Starting))
            }
            BootEvent::User(UserCommand::OpenDiagnostics) => {
                effects.push(BootEffect::OpenDebugOverlay);
                Ok(None)
            }
            BootEvent::User(UserCommand::Quit) => Ok(Some(BootState::Stopping)),
            _ => Err(refused),
        },
        BootState::Failed => match event {
            BootEvent::User(UserCommand::Retry) => {
                restart_engine(context, effects);
                Ok(Some(BootState::Preparing))
            }
            BootEvent::User(UserCommand::OpenDiagnostics) => {
                effects.push(BootEffect::OpenDebugOverlay);
                Ok(None)
            }
            BootEvent::User(UserCommand::Quit) => Ok(Some(BootState::Stopped)),
            _ => Err(refused),
        },
        BootState::Stopping => match event {
            BootEvent::Engine(EngineEvent::Exited { .. }) => Ok(Some(BootState::Stopped)),
            BootEvent::Timer(BootTimer::StopGrace) => {
                effects.push(BootEffect::KillEngine);
                Ok(Some(BootState::Stopped))
            }
            _ => Err(refused),
        },
    }
}

/// The port conflict's steps, then what the conflict as a whole takes.
fn port_conflict(
    step: PortConflict,
    context: &mut BootContext,
    event: &BootEvent,
    effects: &mut Vec<BootEffect>,
    refused: BootError,
    guard_failed: impl Fn(&'static str) -> BootError,
) -> Result<Option<BootState>, BootError> {
    let to = |step| Ok(Some(BootState::PortConflict(step)));
    match (step, event) {
        (PortConflict::Deciding, BootEvent::User(UserCommand::Retry)) => {
            context.notice = None;
            effects.push(BootEffect::SendCommand(EngineCommand::Retry));
            to(PortConflict::Retrying)
        }
        (PortConflict::Deciding, BootEvent::User(UserCommand::ChangePort)) => {
            if !conflict_is_browser_source_port(context) {
                return Err(guard_failed("conflictIsBrowserSourcePort"));
            }
            context.notice = None;
            to(PortConflict::ConfirmingChange)
        }
        (
            PortConflict::Deciding | PortConflict::ShowingUrls,
            BootEvent::Engine(EngineEvent::Status(StatusEvent::Service { name, status, .. })),
        ) => {
            record_service(context, name, *status);
            Ok(None)
        }
        (
            PortConflict::Retrying,
            BootEvent::Engine(EngineEvent::Status(StatusEvent::ConflictCleared)),
        ) => {
            context.conflict = None;
            Ok(Some(BootState::Starting))
        }
        (
            PortConflict::Retrying | PortConflict::Changing,
            BootEvent::Engine(EngineEvent::Status(StatusEvent::NeedsDecision(diagnosis))),
        ) => {
            record_conflict(context, diagnosis);
            context.notice = Some(ConflictNotice::FreshDiagnosis);
            to(PortConflict::Deciding)
        }
        (PortConflict::Retrying, BootEvent::Timer(BootTimer::RetryTimeout)) => {
            context.notice = Some(ConflictNotice::RetryTimedOut);
            to(PortConflict::Deciding)
        }
        (PortConflict::ConfirmingChange, BootEvent::User(UserCommand::ConfirmChange)) => {
            effects.push(BootEffect::SendCommand(EngineCommand::ChangePort));
            to(PortConflict::Changing)
        }
        (PortConflict::ConfirmingChange, BootEvent::User(UserCommand::Back)) => {
            to(PortConflict::Deciding)
        }
        (
            PortConflict::Changing,
            BootEvent::Engine(EngineEvent::Status(StatusEvent::PortChanged(change))),
        ) => {
            context.new_source_urls = compute_new_source_urls(
                &context.browser_source_urls,
                change.old_port,
                change.new_port,
            );
            context.port_change = Some(change.clone());
            to(PortConflict::ShowingUrls)
        }
        (PortConflict::Changing, BootEvent::Timer(BootTimer::ChangeTimeout)) => {
            context.notice = Some(ConflictNotice::ChangeTimedOut);
            to(PortConflict::Deciding)
        }
        (
            PortConflict::ShowingUrls,
            BootEvent::Engine(EngineEvent::Status(StatusEvent::Ready { ports })),
        ) => {
            context.ports = *ports;
            context.ready_pending = true;
            Ok(None)
        }
        // The engine follows `port_changed` with `conflict_cleared` and keeps
        // booting; the new URLs stay on screen until the person has them.
        (
            PortConflict::ShowingUrls,
            BootEvent::Engine(EngineEvent::Status(StatusEvent::ConflictCleared)),
        ) => Ok(None),
        (PortConflict::ShowingUrls, BootEvent::User(UserCommand::UrlsAcknowledged)) => Ok(Some(
            hand_off_to_app(context, effects).unwrap_or(BootState::Starting),
        )),
        (_, BootEvent::Engine(EngineEvent::Exited { reason })) => {
            record_exit(context, reason);
            Ok(Some(BootState::Failed))
        }
        (_, BootEvent::User(UserCommand::Quit)) => Ok(Some(BootState::Stopping)),
        (_, BootEvent::User(UserCommand::OpenDiagnostics)) => {
            effects.push(BootEffect::OpenDebugOverlay);
            Ok(None)
        }
        _ => Err(refused),
    }
}

/// `ready` when every required service is healthy and no optional one is
/// down, `degraded` when an optional one is down, with the hand-off; None
/// when a required service is not healthy. The chart lists
/// `allRequiredHealthy` first, and both targets need it: `optionalServiceDown`
/// decides between them.
fn hand_off_to_app(context: &BootContext, effects: &mut Vec<BootEffect>) -> Option<BootState> {
    if !all_required_healthy(context) {
        return None;
    }
    let degraded = optional_service_down(context);
    effects.push(BootEffect::HandOffToApp { degraded });
    Some(if degraded {
        BootState::Degraded
    } else {
        BootState::Ready
    })
}

fn all_required_healthy(context: &BootContext) -> bool {
    REQUIRED_SERVICES
        .iter()
        .all(|service| context.services.get(*service) == Some(&ServiceStatus::Healthy))
}

fn optional_service_down(context: &BootContext) -> bool {
    OPTIONAL_SERVICES
        .iter()
        .any(|service| service_is_down(context, service))
}

/// The service failed, stopped, was skipped or is unhealthy. One still
/// starting, or not reported at all, is not down.
pub(super) fn service_is_down(context: &BootContext, service: &str) -> bool {
    context.failed_services.contains(service)
        || matches!(
            context.services.get(service),
            Some(ServiceStatus::Stopped | ServiceStatus::Skipped | ServiceStatus::Unhealthy)
        )
}

fn no_optional_service_down(context: &BootContext) -> bool {
    !optional_service_down(context)
}

/// A failure that names no service is the orchestrator's own, which ends
/// the run.
fn failed_service_is_required(service: Option<&str>) -> bool {
    service.is_none_or(|service| REQUIRED_SERVICES.contains(&service))
}

/// The engine offers `change_port` only for the saved browser source port.
fn conflict_is_browser_source_port(context: &BootContext) -> bool {
    context
        .conflict
        .as_ref()
        .is_some_and(|diagnosis| diagnosis.change_port_offered)
}

fn record_service(context: &mut BootContext, name: &str, status: ServiceStatus) {
    if status == ServiceStatus::Healthy {
        context.failed_services.remove(name);
    }
    context.services.insert(name.to_string(), status);
}

fn record_optional_failure(context: &mut BootContext, service: Option<&str>) {
    if let Some(service) = service {
        context.failed_services.insert(service.to_string());
    }
}

fn record_conflict(context: &mut BootContext, diagnosis: &PortDiagnosis) {
    context.conflict = Some(diagnosis.clone());
    context.notice = None;
}

fn record_exit(context: &mut BootContext, reason: &str) {
    context.failure = Some(BootFailure::EngineExited {
        reason: reason.to_string(),
    });
}

/// Kills whatever is left of the engine, and starts the boot over with only
/// the browser source URLs it was given.
fn restart_engine(context: &mut BootContext, effects: &mut Vec<BootEffect>) {
    effects.push(BootEffect::KillEngine);
    *context =
        BootContext::with_browser_source_urls(std::mem::take(&mut context.browser_source_urls));
}

#[cfg(test)]
#[path = "machine_tests.rs"]
mod tests;
