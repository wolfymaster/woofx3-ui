//! What the window renders of the boot, derived from the boot alone.

use std::collections::BTreeSet;

use serde::Serialize;

use super::machine::service_is_down;
use super::state::{Boot, BootContext, BootFailure, BootState, ConflictNotice, PortConflict};
use super::OPTIONAL_SERVICES;
use crate::host::{PortChange, PortDiagnosis, ServiceStatus};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum BootView {
    /// The progress view: the engine is being found and started, then
    /// starts its services. `services` is each one's last status.
    Starting {
        services: Vec<BootServiceView>,
    },
    /// The conflict view, at `step`.
    #[serde(rename_all = "camelCase")]
    PortConflict {
        step: PortConflict,
        /// The port the engine holds the boot on. Set throughout a
        /// conflict; none only for a boot assembled by hand.
        diagnosis: Option<PortDiagnosis>,
        notice: Option<ConflictNotice>,
        port_change: Option<PortChange>,
        /// The engine finished booting while the URLs were showing.
        engine_ready: bool,
    },
    Ready,
    /// The app is open, with a banner naming the optional services down.
    #[serde(rename_all = "camelCase")]
    Degraded {
        down_services: Vec<String>,
    },
    Failed {
        failure: Option<BootFailure>,
    },
    Stopping,
    Stopped,
}

/// One service's last reported status, and whether it failed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct BootServiceView {
    pub name: String,
    /// None for a service that reported a failure and no status.
    pub status: Option<ServiceStatus>,
    /// It reported a failure and has not been healthy since.
    pub failed: bool,
}

/// Every service that reported a status or a failure, by name.
fn service_views(context: &BootContext) -> Vec<BootServiceView> {
    let names: BTreeSet<&String> = context
        .services
        .keys()
        .chain(&context.failed_services)
        .collect();
    names
        .into_iter()
        .map(|name| BootServiceView {
            name: name.clone(),
            status: context.services.get(name).copied(),
            failed: context.failed_services.contains(name),
        })
        .collect()
}

impl BootView {
    pub fn of(boot: &Boot) -> Self {
        let context = &boot.context;
        match boot.state {
            BootState::Preparing | BootState::Starting => BootView::Starting {
                services: service_views(context),
            },
            BootState::PortConflict(step) => BootView::PortConflict {
                step,
                diagnosis: context.conflict.clone(),
                notice: context.notice,
                port_change: context.port_change.clone(),
                engine_ready: context.ready_pending,
            },
            BootState::Ready => BootView::Ready,
            BootState::Degraded => BootView::Degraded {
                down_services: OPTIONAL_SERVICES
                    .iter()
                    .filter(|service| service_is_down(context, service))
                    .map(|service| service.to_string())
                    .collect(),
            },
            BootState::Failed => BootView::Failed {
                failure: context.failure.clone(),
            },
            BootState::Stopping => BootView::Stopping,
            BootState::Stopped => BootView::Stopped,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_boot_view_lists_reported_and_failed_services() {
        let mut context = BootContext::default();
        context
            .services
            .insert("api".to_string(), ServiceStatus::Healthy);
        context
            .services
            .insert("connectors".to_string(), ServiceStatus::Starting);
        context.failed_services.insert("connectors".to_string());
        context.failed_services.insert("sceneManager".to_string());
        let view = BootView::of(&Boot {
            state: BootState::Starting,
            context,
        });
        let service = |name: &str, status, failed| BootServiceView {
            name: name.to_string(),
            status,
            failed,
        };
        assert_eq!(
            view,
            BootView::Starting {
                services: vec![
                    service("api", Some(ServiceStatus::Healthy), false),
                    service("connectors", Some(ServiceStatus::Starting), true),
                    service("sceneManager", None, true),
                ]
            }
        );
    }
}
