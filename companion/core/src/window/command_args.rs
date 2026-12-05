//! The arguments of each command that takes any, as the window sends them:
//! one struct per command, which the command takes as its one `args`
//! parameter. The window's types for them are generated from these, so a
//! renamed field changes both sides at once.

use serde::Deserialize;

use crate::boot::UserCommand;
use crate::host::{HostModeKind, ShoutoutChannel, ShoutoutEntryId};

/// Turns an integration endpoint on or off. On needs an address,
/// discovered or confirmed.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SetEndpointEnabledArgs {
    pub module_id: String,
    pub endpoint_id: String,
    pub enabled: bool,
}

/// The `host:port` the streamer typed and confirmed.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ConfirmAddressArgs {
    pub module_id: String,
    pub endpoint_id: String,
    pub address: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UseDiscoveredArgs {
    pub module_id: String,
    pub endpoint_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SetSharePasswordArgs {
    pub module_id: String,
    pub endpoint_id: String,
    pub share: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TestEndpointArgs {
    pub module_id: String,
    pub endpoint_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EnqueueShoutoutArgs {
    pub channel: ShoutoutChannel,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RemoveShoutoutArgs {
    pub entry_id: ShoutoutEntryId,
}

/// The queue's new order. An id no longer queued is skipped; entries left
/// out keep their order after the ones named.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct ReorderShoutoutsArgs {
    pub entry_ids: Vec<ShoutoutEntryId>,
}

/// The mode the streamer chose the first time the app ran.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct ChooseHostModeArgs {
    pub mode: HostModeKind,
}

/// The hash of the nonce the dashboard keeps for a Twitch sign-in, which
/// binds the sign-in to this app (core/src/twitch_sign_in.rs).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct OpenTwitchSignInArgs {
    pub nonce_hash: String,
}

/// A link the dashboard asks the host to open in the system browser. The
/// host opens only web pages (`external_url`).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct OpenExternalUrlArgs {
    pub url: String,
}

/// What the person chose on a boot screen. `quit` quits the app, which stops
/// the engine through the boot.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct BootCommandArgs {
    pub command: UserCommand,
}

/// The instance the signed-in dashboard made this computer the companion
/// of, as Convex named it when it recorded the link.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct FinishAppLinkArgs {
    pub instance_id: String,
    pub instance_name: String,
}
