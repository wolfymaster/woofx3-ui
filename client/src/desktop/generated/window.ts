// Generated from the Rust wire types in companion/core (src/window/bindings.rs).
// Do not edit. To regenerate, run in companion/core:
//   cargo run --features ts --example write_window_bindings

/**
 * Whether this computer is linked to an instance as its companion.
 */
export type CompanionState = { "kind": "starting" } | { "kind": "offline" } | { "kind": "unpaired" } | { "kind": "paired", instanceName: string, cloudConnected: boolean, } | { "kind": "error", message: string, };

/**
 * A newer release, downloaded and verified, that installs on Restart to
 * update. `product_name` is the running app's, which the window names the
 * update with.
 */
export type ReadyUpdate = { productName: string, version: string, };

/**
 * What the updater is doing right now, apart from the update it holds ready.
 */
export type UpdateActivity = { "kind": "idle" } | { "kind": "downloading", version: string, percent: number | null, } | { "kind": "installing", version: string, };

/**
 * Where the link stands, plus the update waiting to be installed, if any.
 * The link state's fields sit at the top level next to `update`.
 */
export type WindowState = { update: ReadyUpdate | null, activity: UpdateActivity, } & ({ "kind": "starting" } | { "kind": "offline" } | { "kind": "unpaired" } | { "kind": "paired", instanceName: string, cloudConnected: boolean, } | { "kind": "error", message: string, });

export type Availability = { "kind": "off" } | { "kind": "loading" } | { "kind": "ready" } | { "kind": "unavailable" } | { "kind": "failed", message: string, };

/**
 * The companion's connection to the relay.
 */
export type RelayView = { "kind": "notNeeded" } | { "kind": "unavailable" } | { "kind": "connecting" } | { "kind": "connected" } | { "kind": "retrying", retryAt: number, error: string, } | { "kind": "displaced" } | { "kind": "refused" };

/**
 * What discovery found for an endpoint.
 */
export type DiscoveryView = { "kind": "manual" } | { "kind": "unsupported" } | { "kind": "notPermitted" } | { "kind": "searching" } | { "kind": "notFound" } | { "kind": "serverOff", port: number, } | { "kind": "found", port: number, hasPassword: boolean, } | { "kind": "unreadable" };

export type AddressOrigin = "discovered" | "confirmed";

export type AddressView = { 
/**
 * `host:port`, with brackets around an IPv6 host.
 */
display: string, origin: AddressOrigin, };

export type EndpointView = { id: string, name: string, 
/**
 * Only WebSocket endpoints can be carried over the relay today.
 */
bridgeable: boolean, 
/**
 * The built-in discoverer serving this endpoint, when one does. The
 * window keys its discoverer-specific hints by it.
 */
discoverer: string | null, discovery: DiscoveryView, 
/**
 * The address the bridge dials, once discovered or confirmed.
 */
address: AddressView | null, enabled: boolean, sharePassword: boolean, 
/**
 * The endpoint has a password setting and its discoverer reads one.
 */
canSharePassword: boolean, 
/**
 * The streamer typed the password into the module's settings, so the
 * companion leaves it alone.
 */
passwordSetByHand: boolean, 
/**
 * Why the last attempt to fill in the module's settings failed.
 */
reportError: string | null, };

export type ModuleView = { moduleId: string, moduleName: string, endpoints: Array<EndpointView>, };

/**
 * What the Integrations tab and the Status tab's relay row render. Sent on
 * its own event, apart from `WindowState`, because it changes with every
 * relay reconnect and discovery pass.
 */
export type IntegrationsView = { availability: Availability, 
/**
 * Whether this woofx3 offers the companion relay at all.
 */
relayAvailable: boolean, relay: RelayView, modules: Array<ModuleView>, };

/**
 * The result of the Test button.
 */
export type TestResult = { "kind": "ok", protocol: string | null, } | { "kind": "refused", reason: string, } | { "kind": "timedOut" };

/**
 * One step of the startup, in the order they happen.
 */
export type StartupStage = "data" | "features" | "dashboard";

export type StepState = "waiting" | "working" | "done" | "problem";

export type StartupStep = { stage: StartupStage, state: StepState, };

/**
 * Why startup is taking more than one go.
 */
export type StartupTrouble = { "kind": "retrying", attempt: number, detail: string | null, };

export type StartupProgress = { steps: Array<StartupStep>, trouble: StartupTrouble | null, };

/**
 * What the window needs to open its own capnweb session with the local
 * engine: the engine's `/api` URL and the client credentials this host
 * registered.
 */
export type LocalEngineSession = { "kind": "notLocal" } | { "kind": "starting", progress: StartupProgress, } | { "kind": "ready", apiUrl: string, clientId: string, clientSecret: string, } | { "kind": "failed", reason: string, } | { "kind": "stopped", reason: string, };

/**
 * An entry's id, unique for the life of the queue. A newtype, so serde
 * writes it as the bare number.
 */
export type ShoutoutEntryId = number;

/**
 * The channel to shout out, as the window looked it up.
 */
export type ShoutoutChannel = { twitchUserId: string, login: string, displayName: string, profileImageUrl: string | null, 
/**
 * `partner`, `affiliate`, or empty for neither.
 */
broadcasterType: string | null, };

/**
 * A channel waiting in the queue. Times are milliseconds since the Unix
 * epoch on this PC's clock.
 */
export type ShoutoutEntry = { id: ShoutoutEntryId, twitchUserId: string, login: string, displayName: string, profileImageUrl: string | null, broadcasterType: string | null, attempts: number, 
/**
 * Not tried again before this.
 */
nextEligibleAt: number, lastError: string | null, };

/**
 * The queue as the window shows it.
 */
export type ShoutoutQueueView = { 
/**
 * In queue order.
 */
entries: Array<ShoutoutEntry>, 
/**
 * Why no shoutout is being sent, while none can be; null otherwise.
 */
pausedReason: string | null, };

/**
 * What enqueueing did.
 */
export type ShoutoutEnqueued = { id: ShoutoutEntryId, 
/**
 * 1-based, in queue order.
 */
position: number, 
/**
 * The channel was already waiting, so it kept its place.
 */
alreadyQueued: boolean, };

/**
 * A mode the streamer can choose, without the settings only a hand-written
 * configuration sets.
 */
export type HostModeKind = "local" | "companion";

/**
 * The mode this app runs in, and whether the streamer chose it. Until they
 * have, it runs its build's default and the dashboard asks.
 */
export type HostModeView = { mode: HostModeKind, chosen: boolean, };

/**
 * A confirmed pairing's instance. `instance_id` is missing only for a
 * pairing stored before the id was kept, until Convex next names it.
 */
export type LinkedInstance = { instanceId: string | null, instanceName: string, };

/**
 * What the dashboard needs to decide whether to make this computer the
 * companion of the instance it is signed in to, and to ask Convex to.
 */
export type CompanionLinkStatus = { 
/**
 * The instance this computer is the confirmed companion of, if any.
 */
linked: LinkedInstance | null, installationId: string, deviceName: string, companionVersion: string, };

/**
 * A fresh companion token, held by the host until the link finishes. Only
 * its hash leaves the host, with the details Convex records beside it.
 */
export type AppLinkStart = { tokenHash: string, installationId: string, deviceName: string, companionVersion: string, };

/**
 * Turns an integration endpoint on or off. On needs an address,
 * discovered or confirmed.
 */
export type SetEndpointEnabledArgs = { moduleId: string, endpointId: string, enabled: boolean, };

/**
 * The `host:port` the streamer typed and confirmed.
 */
export type ConfirmAddressArgs = { moduleId: string, endpointId: string, address: string, };

export type UseDiscoveredArgs = { moduleId: string, endpointId: string, };

export type SetSharePasswordArgs = { moduleId: string, endpointId: string, share: boolean, };

export type TestEndpointArgs = { moduleId: string, endpointId: string, };

export type EnqueueShoutoutArgs = { channel: ShoutoutChannel, };

export type RemoveShoutoutArgs = { entryId: ShoutoutEntryId, };

/**
 * The queue's new order. An id no longer queued is skipped; entries left
 * out keep their order after the ones named.
 */
export type ReorderShoutoutsArgs = { entryIds: Array<ShoutoutEntryId>, };

/**
 * The mode the streamer chose the first time the app ran.
 */
export type ChooseHostModeArgs = { mode: HostModeKind, };

/**
 * The instance the signed-in dashboard made this computer the companion
 * of, as Convex named it when it recorded the link.
 */
export type FinishAppLinkArgs = { instanceId: string, instanceName: string, };

/**
 * The hash of the nonce the dashboard keeps for a Twitch sign-in, which
 * binds the sign-in to this app (core/src/twitch_sign_in.rs).
 */
export type OpenTwitchSignInArgs = { nonceHash: string, };

/**
 * A link the dashboard asks the host to open in the system browser. The
 * host opens only web pages (`external_url`).
 */
export type OpenExternalUrlArgs = { url: string, };

export type DebugApp = { product: string, version: string, os: string, arch: string, mode: HostModeKind, 
/**
 * Whether the streamer chose the mode, or it is the build's default.
 */
modeChosen: boolean, };

/**
 * A service's status as the orchestrator reports it.
 */
export type DebugServiceStatus = "starting" | "healthy" | "unhealthy" | "stopped" | "skipped" | "completed";

/**
 * One service of the engine, as the orchestrator last reported it.
 */
export type DebugService = { name: string, status: DebugServiceStatus, };

/**
 * Where the engine stands, in the orchestrator's words.
 */
export type DebugPhase = "starting" | "migrating" | "ready" | "restarting" | "stopping" | "stopped";

export type DebugEngine = { phase: DebugPhase, 
/**
 * Everything the host knows about the phase: the restart reason and
 * delay, or why the engine stopped for good.
 */
detail: string | null, 
/**
 * Restarts since the last stable run.
 */
attempt: number | null, services: Array<DebugService>, 
/**
 * Set when the host could not kill the orchestrator's process tree, so
 * services may still be running.
 */
killFailure: string | null, };

/**
 * What the engine's `/ready` answered.
 */
export type DebugReady = { ready: boolean, version: string | null, migrationsApplied: string | null, migrationsLatest: string | null, migrationsPending: number | null, dbProxy: boolean, barkloader: boolean, };

export type DebugProbe = { "kind": "notLocal" } | { "kind": "answered", url: string, httpStatus: number, ready: DebugReady | null, body: string | null, } | { "kind": "failed", url: string, reason: string, };

export type DebugPaths = { dataDir: string, logsDir: string, apiUrl: string, apiPort: number, };

export type DebugSessionKind = "notLocal" | "starting" | "ready" | "failed" | "stopped";

/**
 * What the window's own session with the engine is, without its secret.
 */
export type DebugSession = { kind: DebugSessionKind, detail: string | null, };

/**
 * One record of a service's log.
 */
export type DebugLogLine = { time: string | null, 
/**
 * Lowercase, absent for a line that is not one of the engine's records.
 */
level: string | null, message: string, 
/**
 * The record's metadata as compact JSON.
 */
fields: string | null, };

/**
 * The tail of the newest log file of one service.
 */
export type DebugLogFile = { service: string, file: string, 
/**
 * Whether the file has lines before the ones shown.
 */
earlierOmitted: boolean, problem: string | null, lines: Array<DebugLogLine>, };

export type DebugSnapshot = { 
/**
 * Epoch milliseconds when it was taken.
 */
takenAtMs: number, app: DebugApp, 
/**
 * Absent when this host runs no local engine.
 */
engine: DebugEngine | null, probe: DebugProbe, paths: DebugPaths | null, session: DebugSession, logs: Array<DebugLogFile>, 
/**
 * Why there are no logs, when the directory could not be listed.
 */
logsProblem: string | null, };

/**
 * A service's state as the orchestrator reports it. Must match
 * `ServiceStatus.String` in the engine's build/orchestrator/main.go.
 */
export type ServiceStatus = "starting" | "healthy" | "unhealthy" | "stopped" | "skipped" | "completed";

/**
 * One service's last reported status, and whether it failed.
 */
export type BootServiceView = { name: string, 
/**
 * None for a service that reported a failure and no status.
 */
status: ServiceStatus | null, 
/**
 * It reported a failure and has not been healthy since.
 */
failed: boolean, };

/**
 * The steps of a port conflict.
 */
export type PortConflict = "deciding" | "retrying" | "confirmingChange" | "changing" | "showingUrls";

/**
 * Where a pinned port came from. Must match the `source` values of the
 * engine's `needs_decision` status event.
 */
export type PortSource = "env" | "dotenv" | "file" | "persisted" | "dynamic";

/**
 * The process that holds a port.
 */
export type PortOwner = { name: string, pid: number | null, };

/**
 * Why a port cannot be bound, as the orchestrator diagnosed it.
 */
export type PortDiagnosis = { service: string, port: number, 
/**
 * The operating system's own account of the failure.
 */
error: string, 
/**
 * The platform's error number, when the orchestrator had one.
 */
errorCode: number | null, 
/**
 * Where the port came from; none when the orchestrator named a source
 * this host does not know.
 */
source: PortSource | null, 
/**
 * The configuration key that pinned the port.
 */
key: string | null, 
/**
 * The process holding the port, when it could be identified.
 */
process: PortOwner | null, 
/**
 * The port lies in a range the system reserves, so no process owns it.
 */
reserved: boolean, 
/**
 * The orchestrator accepts `change_port` for this hold: only the saved
 * browser source port can be replaced.
 */
changePortOffered: boolean, };

/**
 * A held port the orchestrator replaced.
 */
export type PortChange = { service: string, oldPort: number, newPort: number, };

/**
 * What the conflict view adds to the diagnosis after a step that did not
 * resolve it.
 */
export type ConflictNotice = "freshDiagnosis" | "retryTimedOut" | "changeTimedOut";

/**
 * Why the boot failed.
 */
export type BootFailure = { "kind": "spawnFailed", reason: string, } | { "kind": "serviceFailed", service: string | null, message: string, diagnosis: PortDiagnosis | null, } | { "kind": "engineExited", reason: string, } | { "kind": "startupTimedOut" };

export type BootView = { "kind": "starting", services: Array<BootServiceView>, } | { "kind": "portConflict", step: PortConflict, 
/**
 * The port the engine holds the boot on. Set throughout a
 * conflict; none only for a boot assembled by hand.
 */
diagnosis: PortDiagnosis | null, notice: ConflictNotice | null, portChange: PortChange | null, 
/**
 * The engine finished booting while the URLs were showing.
 */
engineReady: boolean, } | { "kind": "ready" } | { "kind": "degraded", downServices: Array<string>, } | { "kind": "failed", failure: BootFailure | null, } | { "kind": "stopping" } | { "kind": "stopped" };

/**
 * What the person asks for. The window sends these (`boot_command`).
 */
export type UserCommand = "retry" | "changePort" | "confirmChange" | "back" | "urlsAcknowledged" | "openDiagnostics" | "quit";

/**
 * What the person chose on a boot screen. `quit` quits the app, which stops
 * the engine through the boot.
 */
export type BootCommandArgs = { command: UserCommand, };

export const STATE_EVENT = "companion://state";
export const INTEGRATIONS_EVENT = "companion://integrations";
export const SHOUTOUT_QUEUE_EVENT = "companion://shoutout-queue";
export const DEBUG_OVERLAY_EVENT = "companion://debug-overlay";

/** Every command the window may call, by its name. */
export const COMMANDS = {
  get_state: "get_state",
  install_update: "install_update",
  get_integrations: "get_integrations",
  set_endpoint_enabled: "set_endpoint_enabled",
  confirm_address: "confirm_address",
  use_discovered: "use_discovered",
  set_share_password: "set_share_password",
  test_endpoint: "test_endpoint",
  reconnect_relay: "reconnect_relay",
  local_engine_session: "local_engine_session",
  shoutout_queue: "shoutout_queue",
  enqueue_shoutout: "enqueue_shoutout",
  remove_shoutout: "remove_shoutout",
  reorder_shoutouts: "reorder_shoutouts",
  host_mode: "host_mode",
  choose_host_mode: "choose_host_mode",
  disconnect_host_mode: "disconnect_host_mode",
  companion_link_status: "companion_link_status",
  begin_app_link: "begin_app_link",
  finish_app_link: "finish_app_link",
  open_twitch_sign_in: "open_twitch_sign_in",
  open_external_url: "open_external_url",
  debug_snapshot: "debug_snapshot",
  boot_view: "boot_view",
  boot_command: "boot_command",
} as const;

export type CommandName = (typeof COMMANDS)[keyof typeof COMMANDS];

/** Each command's arguments, its one `args` parameter; null for none. */
export type CommandArgs = {
  get_state: null;
  install_update: null;
  get_integrations: null;
  set_endpoint_enabled: SetEndpointEnabledArgs;
  confirm_address: ConfirmAddressArgs;
  use_discovered: UseDiscoveredArgs;
  set_share_password: SetSharePasswordArgs;
  test_endpoint: TestEndpointArgs;
  reconnect_relay: null;
  local_engine_session: null;
  shoutout_queue: null;
  enqueue_shoutout: EnqueueShoutoutArgs;
  remove_shoutout: RemoveShoutoutArgs;
  reorder_shoutouts: ReorderShoutoutsArgs;
  host_mode: null;
  choose_host_mode: ChooseHostModeArgs;
  disconnect_host_mode: null;
  companion_link_status: null;
  begin_app_link: null;
  finish_app_link: FinishAppLinkArgs;
  open_twitch_sign_in: OpenTwitchSignInArgs;
  open_external_url: OpenExternalUrlArgs;
  debug_snapshot: null;
  boot_view: null;
  boot_command: BootCommandArgs;
};

/** What each command resolves to. */
export type CommandResults = {
  get_state: WindowState;
  install_update: void;
  get_integrations: IntegrationsView;
  set_endpoint_enabled: void;
  confirm_address: void;
  use_discovered: void;
  set_share_password: void;
  test_endpoint: TestResult;
  reconnect_relay: void;
  local_engine_session: LocalEngineSession;
  shoutout_queue: ShoutoutQueueView;
  enqueue_shoutout: ShoutoutEnqueued;
  remove_shoutout: void;
  reorder_shoutouts: void;
  host_mode: HostModeView;
  choose_host_mode: void;
  disconnect_host_mode: void;
  companion_link_status: CompanionLinkStatus;
  begin_app_link: AppLinkStart;
  finish_app_link: void;
  open_twitch_sign_in: void;
  open_external_url: void;
  debug_snapshot: DebugSnapshot;
  boot_view: BootView;
  boot_command: void;
};
