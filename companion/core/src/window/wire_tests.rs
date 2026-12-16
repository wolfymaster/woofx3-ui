//! Golden JSON for the wire shapes where serde and the generated TypeScript
//! could disagree: internally tagged unions, `flatten`, a newtype id, and
//! the arguments the window sends. The bindings are generated from the same
//! serde attributes, but ts-rs skips an attribute it does not understand
//! (with only a build warning), and a hand-written `Serialize` would replace
//! the derive; either would leave the TypeScript describing JSON the host
//! no longer writes, with the staleness test still green.

use serde_json::json;

use super::*;
use crate::boot::UserCommand;
use crate::host::{ShoutoutChannel, ShoutoutEnqueued, ShoutoutEntryId, ShoutoutQueueView};

fn wire<T: Serialize>(value: &T) -> serde_json::Value {
    serde_json::to_value(value).expect("serializes")
}

#[test]
fn test_window_wire_tagged_unions_carry_their_kind_and_camel_case_fields() {
    assert_eq!(
        wire(&CompanionState::Paired {
            instance_name: "Main".into(),
            cloud_connected: true,
        }),
        json!({
            "kind": "paired",
            "instanceName": "Main",
            "cloudConnected": true,
        })
    );
    assert_eq!(
        wire(&CompanionState::Starting),
        json!({ "kind": "starting" })
    );
    assert_eq!(
        wire(&DiscoveryView::Found {
            port: 4455,
            has_password: true
        }),
        json!({ "kind": "found", "port": 4455, "hasPassword": true })
    );
    assert_eq!(
        wire(&LocalEngineSession::Ready {
            api_url: "http://127.0.0.1:5050/api".into(),
            client_id: "id".into(),
            client_secret: "secret".into(),
        }),
        json!({
            "kind": "ready",
            "apiUrl": "http://127.0.0.1:5050/api",
            "clientId": "id",
            "clientSecret": "secret",
        })
    );
    assert_eq!(
        wire(&AddressView {
            display: "127.0.0.1:4455".into(),
            origin: crate::AddressOrigin::Discovered,
        }),
        json!({ "display": "127.0.0.1:4455", "origin": "discovered" })
    );
}

/// `WindowState` flattens the pairing state's fields next to `update`.
#[test]
fn test_window_wire_window_state_flattens_the_pairing_state() {
    assert_eq!(
        wire(&WindowState {
            state: CompanionState::Paired {
                instance_name: "x".into(),
                cloud_connected: false,
            },
            update: Some(ReadyUpdate {
                product_name: "woofx3 companion".into(),
                version: "1.2.3".into(),
            }),
            activity: UpdateActivity::Idle,
        }),
        json!({
            "kind": "paired",
            "instanceName": "x",
            "cloudConnected": false,
            "update": { "productName": "woofx3 companion", "version": "1.2.3" },
            "activity": { "kind": "idle" },
        })
    );
    assert_eq!(
        wire(&WindowState {
            state: CompanionState::Unpaired,
            update: None,
            activity: UpdateActivity::Downloading {
                version: "1.2.4".into(),
                percent: Some(40),
            },
        }),
        json!({
            "kind": "unpaired",
            "update": null,
            "activity": { "kind": "downloading", "version": "1.2.4", "percent": 40 },
        })
    );
    assert_eq!(
        wire(&UpdateActivity::Installing {
            version: "1.2.4".into()
        }),
        json!({ "kind": "installing", "version": "1.2.4" })
    );
}

/// The entry id is a bare number on the wire, both ways.
#[test]
fn test_window_wire_entry_id_is_a_bare_number() {
    assert_eq!(wire(&ShoutoutEntryId(42)), json!(42));
    assert_eq!(
        wire(&ShoutoutEnqueued {
            id: ShoutoutEntryId(3),
            position: 2,
            already_queued: true,
        }),
        json!({ "id": 3, "position": 2, "alreadyQueued": true })
    );
    assert_eq!(
        wire(&ShoutoutQueueView {
            entries: Vec::new(),
            paused_reason: None,
        }),
        json!({ "entries": [], "pausedReason": null })
    );
    let read: ShoutoutEntryId = serde_json::from_value(json!(7)).expect("reads");
    assert_eq!(read, ShoutoutEntryId(7));
    assert!(serde_json::from_value::<ShoutoutEntryId>(json!([7])).is_err());
}

/// What the window sends as each command's `args`.
#[test]
fn test_window_wire_reads_command_arguments() {
    let read: SetEndpointEnabledArgs = serde_json::from_value(json!({
        "moduleId": "woofx3_obs",
        "endpointId": "obs",
        "enabled": true,
    }))
    .expect("reads");
    assert_eq!(
        read,
        SetEndpointEnabledArgs {
            module_id: "woofx3_obs".into(),
            endpoint_id: "obs".into(),
            enabled: true,
        }
    );
    let read: ReorderShoutoutsArgs =
        serde_json::from_value(json!({ "entryIds": [2, 0] })).expect("reads");
    assert_eq!(read.entry_ids, [ShoutoutEntryId(2), ShoutoutEntryId(0)]);
    let read: EnqueueShoutoutArgs = serde_json::from_value(json!({
        "channel": {
            "twitchUserId": "42",
            "login": "wolfy",
            "displayName": "Wolfy",
            "profileImageUrl": null,
            "broadcasterType": null,
        }
    }))
    .expect("reads");
    assert_eq!(
        read.channel,
        ShoutoutChannel {
            twitch_user_id: "42".into(),
            login: "wolfy".into(),
            display_name: "Wolfy".into(),
            profile_image_url: None,
            broadcaster_type: None,
        }
    );
    assert!(
        serde_json::from_value::<RemoveShoutoutArgs>(json!({ "entry_id": 1 })).is_err(),
        "the window's names are camelCase"
    );
}

/// What the dashboard reads before making this computer its instance's
/// companion, and what it sends to finish.
#[test]
fn test_window_wire_app_link_shapes() {
    assert_eq!(
        wire(&CompanionLinkStatus {
            linked: Some(LinkedInstance {
                instance_id: None,
                instance_name: "Main".into(),
            }),
            installation_id: "8f6c0b4e-0000-4000-8000-000000000000".into(),
            device_name: "STREAM-PC".into(),
            companion_version: "0.1.0".into(),
        }),
        json!({
            "linked": { "instanceId": null, "instanceName": "Main" },
            "installationId": "8f6c0b4e-0000-4000-8000-000000000000",
            "deviceName": "STREAM-PC",
            "companionVersion": "0.1.0",
        })
    );
    assert_eq!(
        wire(&AppLinkStart {
            token_hash: "ab".repeat(32),
            installation_id: "id".into(),
            device_name: "STREAM-PC".into(),
            companion_version: "0.1.0".into(),
        }),
        json!({
            "tokenHash": "ab".repeat(32),
            "installationId": "id",
            "deviceName": "STREAM-PC",
            "companionVersion": "0.1.0",
        })
    );
    let read: FinishAppLinkArgs = serde_json::from_value(json!({
        "instanceId": "i1",
        "instanceName": "Main",
    }))
    .expect("reads");
    assert_eq!(
        read,
        FinishAppLinkArgs {
            instance_id: "i1".into(),
            instance_name: "Main".into(),
        }
    );
    assert!(
        serde_json::from_value::<FinishAppLinkArgs>(json!({ "instanceName": "Main" })).is_err(),
        "the instance id is required"
    );
}

/// What the dashboard sends to sign in with Twitch through the system browser.
#[test]
fn test_window_wire_twitch_sign_in_args() {
    let read: OpenTwitchSignInArgs =
        serde_json::from_value(json!({ "nonceHash": "ab".repeat(32) })).expect("reads");
    assert_eq!(
        read,
        OpenTwitchSignInArgs {
            nonce_hash: "ab".repeat(32),
        }
    );
    assert!(
        serde_json::from_value::<OpenTwitchSignInArgs>(json!({})).is_err(),
        "the nonce hash is required"
    );
}

/// What the dashboard sends to open a link in the system browser.
#[test]
fn test_window_wire_open_external_url_args() {
    let read: OpenExternalUrlArgs =
        serde_json::from_value(json!({ "url": "https://www.twitch.tv/activate" })).expect("reads");
    assert_eq!(
        read,
        OpenExternalUrlArgs {
            url: "https://www.twitch.tv/activate".to_string(),
        }
    );
    assert!(
        serde_json::from_value::<OpenExternalUrlArgs>(json!({})).is_err(),
        "the url is required"
    );
}

/// What a boot screen sends for each choice the person makes.
#[test]
fn test_window_wire_boot_command_args() {
    let cases = [
        ("retry", UserCommand::Retry),
        ("changePort", UserCommand::ChangePort),
        ("confirmChange", UserCommand::ConfirmChange),
        ("back", UserCommand::Back),
        ("urlsAcknowledged", UserCommand::UrlsAcknowledged),
        ("openDiagnostics", UserCommand::OpenDiagnostics),
        ("quit", UserCommand::Quit),
    ];
    for (wire_name, command) in cases {
        let read: BootCommandArgs =
            serde_json::from_value(json!({ "command": wire_name })).expect("reads");
        assert_eq!(read, BootCommandArgs { command }, "{wire_name}");
    }
    for unknown in [json!({ "command": "retry_services" }), json!({})] {
        assert!(
            serde_json::from_value::<BootCommandArgs>(unknown.clone()).is_err(),
            "{unknown}"
        );
    }
}
