//! What the window renders of the boot, derived from the boot alone.

use serde::Serialize;

use super::machine::service_is_down;
use super::state::{Boot, BootFailure, BootState, ConflictNotice, PortConflict};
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
        /// The browser source URLs to use from now on, at `showingUrls`.
        new_source_urls: Vec<String>,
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

/// One service's last reported status.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct BootServiceView {
    pub name: String,
    pub status: ServiceStatus,
}

impl BootView {
    pub fn of(boot: &Boot) -> Self {
        let context = &boot.context;
        match boot.state {
            BootState::Preparing | BootState::Starting => BootView::Starting {
                services: context
                    .services
                    .iter()
                    .map(|(name, status)| BootServiceView {
                        name: name.clone(),
                        status: *status,
                    })
                    .collect(),
            },
            BootState::PortConflict(step) => BootView::PortConflict {
                step,
                diagnosis: context.conflict.clone(),
                notice: context.notice,
                port_change: context.port_change.clone(),
                new_source_urls: context.new_source_urls.clone(),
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
