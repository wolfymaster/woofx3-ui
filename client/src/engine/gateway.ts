import type {
  DatabaseRecord,
  DatabaseRecordCreate,
  DatabaseRecordCreateResult,
  DatabaseRecordDeleteResult,
  DatabaseRecordPage,
  DatabaseRecordUpdate,
  DatabaseRecordUpdateResult,
  LogAccessScope,
  LogFileInfo,
  LogPage,
  LogQuery,
} from "@woofx3/api";
import type { AccessFacts } from "@woofx3/api/action-access";
import type { ApiKeySummary, CreateApiKeyRequest, CreatedApiKey, RevokeApiKeyResult } from "@woofx3/api/api-keys";
import type { DecidePairingRequest, DecidePairingResponse, LookupPairingResponse } from "@woofx3/api/pairing";
import type {
  AdSchedule,
  AdSnoozeResult,
  AlertClearResult,
  AlertComposition,
  AlertOverview,
  AlertReplayResult,
  AlertSkipResult,
  AlertTargetUsage,
  AnalyticsSettings,
  Announcement,
  AuthorPage,
  BlockedTerm,
  BlockedTermList,
  CatalogCounts,
  CatalogListingDetail,
  CatalogPage,
  ChatCommand,
  ChatCommandChanges,
  ChatCommandGroup,
  ChatCommandGroupChanges,
  ChatModerationRead,
  ChatSettings,
  ChatSettingsPatch,
  Chatter,
  CompositionPreviewUrl,
  ConfigExportRequest,
  ConfigImportPlan,
  ConfigImportRequest,
  ConfigImportResult,
  Correlated,
  CorrelatedRequestKind,
  CorrelatedRequests,
  CreatedClip,
  CreatedModuleResourceInstance,
  CurrentPin,
  DashboardNote,
  DashboardPanel,
  DashboardPanelWidget,
  DashboardRailWidget,
  DeclaredResourceKind,
  DefaultSeedStatus,
  EngineAlert,
  EngineConnectionTest,
  EngineInfo,
  EngineSyncRequest,
  EngineSyncState,
  EngineTestEvent,
  EngineWorkflowOption,
  EventLogPage,
  EventLogQuery,
  EventLogSelection,
  EventLogSettings,
  EventWatch,
  Fetched,
  FormSubmission,
  FormSubmissionId,
  FormSubmissionQueueStatus,
  HostedStorageUsage,
  InstallAcquireOutcome,
  InstalledModule,
  InstanceLiveState,
  KnownBoxArt,
  LibraryHolding,
  LicensedInstall,
  LicensedInstallOutcome,
  ListingQuote,
  Live,
  Macro,
  MacroId,
  MacroInput,
  MacroRunResult,
  MacroVariableValue,
  MarketplaceBundleInstall,
  MarketplacePageRequest,
  MarketplaceSearchQuery,
  ModeratedUser,
  ModerationActionRecord,
  ModerationConfig,
  ModuleArchiveInstall,
  ModuleAsset,
  ModuleDetail,
  ModuleFileContent,
  ModuleFileListing,
  ModuleId,
  ModuleLicenseLookup,
  ModuleOAuthConnect,
  ModuleOAuthFinish,
  ModuleResourceInstance,
  ModuleResourceInstanceChanges,
  ModuleSettingValue,
  ModuleStorageUsage,
  NewChatCommand,
  NewChatCommandGroup,
  NewLibraryAlert,
  NewModuleResourceInstance,
  NewScene,
  NewStreamHighlight,
  NewStreamInfoPreset,
  NotRunningWorkflow,
  ObsStatus,
  OpenSessionRefresh,
  OrganizationAccess,
  OverlayDoneOutcome,
  OverlayFacts,
  OverlayPresence,
  Paginated,
  PinHistoryEntry,
  PinHistoryEntryId,
  PinnedMessage,
  PublishedTestEvent,
  PurchaseCheckoutRead,
  ReadOptions,
  RecapClips,
  RecapMarkers,
  RecapTimelineEvents,
  RecordedWorkflowRun,
  RepinnedMessage,
  Resource,
  ResourceChanges,
  ResourcePage,
  ResourceQuery,
  ResourceValues,
  SceneChanges,
  SceneEditorGrant,
  SceneId,
  SceneRecord,
  SceneRepairResult,
  SceneWidgetCatalogRow,
  SetupImportAnalysis,
  SetupImportId,
  SetupImportReport,
  ShoutoutEntry,
  ShoutoutEntryId,
  StarterPackInstall,
  StarterPackInstallOutcome,
  StarterPackItemState,
  StorageConfig,
  StreamCategory,
  StreamEventFrame,
  StreamHighlight,
  StreamHighlightId,
  StreamInfo,
  StreamInfoChanges,
  StreamInfoPreset,
  StreamInfoPresetId,
  StreamInfoUpdate,
  StreamMarker,
  StreamRecap,
  StreamRecapEngineDetail,
  Supporter,
  SupporterLeaderboardQuery,
  SupporterStream,
  TransientEvent,
  TwitchChannel,
  TwitchLink,
  TwitchLinkFlow,
  TwitchViewerLookup,
  UploadGrant,
  UploadRequest,
  ViewerFact,
  ViewerSupportTotals,
  WebhookEventId,
  WebhookEventSummary,
  WidgetThemesRead,
  Workflow,
  WorkflowCancelResult,
  WorkflowCatalog,
  WorkflowGroup,
  WorkflowGroupText,
  WorkflowHealthResyncResult,
  WorkflowHealthResyncTrigger,
  WorkflowReplay,
  WorkflowRun,
  WorkflowRunDetail,
  WorkflowSaveOutcome,
  WorkflowTrigger,
  WorkflowTriggerResult,
} from "@/engine/types";

/**
 * The dashboard's own state: the viewer's panels and rail, the instance's
 * notes, the counters pinned to the command bar, and saved highlights. Kept
 * by Convex with an account (layouts per user and instance, the rest per
 * instance), and by the engine's local UI settings on a lone computer.
 */
export interface DashboardGateway {
  /** The viewer's panels in order; empty until the first is added. */
  usePanels(): Live<DashboardPanel[]>;
  /** Resolves with the new panel's id. */
  useAddPanelRequest(): (layoutId: string, name?: string) => Promise<string>;
  /** Removing a panel that is not there succeeds. */
  useRemovePanelRequest(): (panelId: string) => Promise<void>;
  /** Rejects an empty name and a panel that is not there. */
  useRenamePanelRequest(): (panelId: string, name: string) => Promise<void>;
  /** Replaces a panel's widgets in one write. Rejects a panel that is not there. */
  useSetPanelWidgetsRequest(): (panelId: string, widgets: DashboardPanelWidget[]) => Promise<void>;
  /** Null until the viewer first edits the rail, so the screen shows its defaults; empty once they removed every widget. */
  useRailWidgets(): Live<DashboardRailWidget[] | null>;
  /** Replaces the rail in one write. Rejects more than MAX_RAIL_WIDGETS, or a slot id used twice. */
  useSetRailWidgetsRequest(): (widgets: DashboardRailWidget[]) => Promise<void>;
  /** Null before anyone saved one. */
  useNote(): Live<DashboardNote | null>;
  /** Replaces the note; the last write wins. */
  useSaveNoteRequest(): (content: string) => Promise<void>;
  /** Canonical ids of the counters on the command bar, in bar order. */
  usePinnedCounters(): Live<readonly string[]>;
  /** Pins a counter to the end of the bar; pinning one already there does nothing. */
  usePinCounterRequest(): (canonicalId: string) => Promise<void>;
  /** Takes a counter off the bar; the counter itself is untouched. */
  useUnpinCounterRequest(): (canonicalId: string) => Promise<void>;
  /** The latest highlights, newest first. */
  useHighlights(): Live<StreamHighlight[]>;
  useSaveHighlightRequest(): (highlight: NewStreamHighlight) => Promise<StreamHighlightId>;
  /** Removing one already gone succeeds. */
  useRemoveHighlightRequest(): (highlightId: StreamHighlightId) => Promise<void>;
}

/**
 * Everything the UI asks of the instance's engine, one namespace per domain
 * (namespaces.ts lists the Convex modules behind each).
 *
 * Members are React hooks. A gateway is chosen once when the app boots and
 * never swapped, so a component calls the same hooks in the same order on
 * every render. A member named `use...Request` returns a function that
 * performs one call; any other member is a read.
 *
 * No member takes an instance: a gateway acts on the instance its engine
 * scope (`useEngineScope()`) holds. While the scope has none, reads stay
 * loading and requests reject. A request function keeps its identity until
 * the scope's instance changes, so it is safe in effect dependencies and an
 * effect using it runs again for a newly selected instance.
 */
/**
 * Which page intros the viewer has closed. Kept per user with an account, and
 * by the engine on a lone computer; an intro id is one of the app's own
 * (`PAGE_INTROS`).
 */
export interface PageIntrosGateway {
  useDismissed(): Live<readonly string[]>;
  useDismissRequest(): (introId: string) => Promise<void>;
}

/** An address the browser may open on the engine for one log scope, good until `expiresAt`. */
export interface LogAccessGrant {
  /** The engine's HTTP origin; the stream and export paths hang off it. */
  origin: string;
  token: string;
  /** ISO 8601. */
  expiresAt: string;
}

export interface LogsRequests {
  listFiles(): Promise<LogFileInfo[]>;
  query(query: LogQuery): Promise<LogPage>;
  /** Asking for `"export"` rejects unless the viewer is an instance admin or owner. */
  access(scope: LogAccessScope): Promise<LogAccessGrant>;
}

/** The engine's own logs, read where the engine runs; the live tail and the zip are fetched straight from it. */
export interface LogsGateway {
  useLogsRequests(): LogsRequests;
  /** Whether the viewer may download the logs; undefined while that is not yet known. */
  useCanExport(): Live<boolean>;
}

export interface EngineGateway {
  readonly status: StatusGateway;
  readonly resources: ResourcesGateway;
  readonly eventLog: EventLogGateway;
  readonly alertQueue: AlertQueueGateway;
  readonly alertLibrary: AlertLibraryGateway;
  readonly commands: CommandsGateway;
  readonly moduleResources: ModuleResourcesGateway;
  readonly modules: ModulesGateway;
  readonly marketplace: MarketplaceGateway;
  readonly scenes: ScenesGateway;
  readonly workflows: WorkflowsGateway;
  readonly requests: RequestsGateway;
  readonly macros: MacrosGateway;
  readonly streamOps: StreamOpsGateway;
  readonly config: ConfigGateway;
  readonly session: SessionGateway;
  readonly twitchLink: TwitchLinkGateway;
  readonly overlays: OverlaysGateway;
  readonly moduleOAuth: ModuleOAuthGateway;
  readonly setupImports: SetupImportsGateway;
  readonly starterPacks: StarterPacksGateway;
  readonly defaultSeed: DefaultSeedGateway;
  readonly adBreaks: AdBreaksGateway;
  readonly moderation: ModerationGateway;
  readonly chatModeration: ChatModerationGateway;
  readonly pins: PinsGateway;
  readonly shoutouts: ShoutoutsGateway;
  readonly twitchChat: TwitchChatGateway;
  readonly clips: ClipsGateway;
  readonly formSubmissions: FormSubmissionsGateway;
  readonly databases: DatabasesGateway;
  readonly streamInfo: StreamInfoGateway;
  readonly pageIntros: PageIntrosGateway;
  readonly dashboard: DashboardGateway;
  readonly logs: LogsGateway;
  readonly apiKeys: ApiKeysGateway;
}

/** Engine reachability, version and stream state. */
export interface StatusGateway {
  /** Null when the engine is not registered or did not answer. */
  useEngineInfoRequest(): () => Promise<EngineInfo | null>;
  useSetOverlayPublicUrlRequest(): (value: string) => Promise<{ success: boolean }>;
  /**
   * Pings an engine by URL, before or apart from registration, so it names
   * its target and needs no scope. Resolves with the failure rather than
   * rejecting.
   */
  useConnectionTestRequest(): (url: string) => Promise<EngineConnectionTest>;
  useObsStatusRequest(): () => Promise<ObsStatus>;
  /**
   * The instance's live state, read with the scope's optimistic id so it
   * shows before the membership list loads. While that id is unconfirmed an
   * error reads as loading, because a cached id can be malformed for this
   * deployment and is replaced one round trip later.
   */
  useLiveState(): Live<InstanceLiveState | null>;
  /** Asks the engine for the stream state now rather than waiting for its callbacks. */
  useLiveStatePollRequest(): () => Promise<{ ok: boolean }>;
  /** Null when the caller cannot see the instance. */
  useSyncState(options?: ReadOptions): Live<EngineSyncState | null>;
  useSyncRequest(): () => Promise<EngineSyncRequest>;
}

/** The engine's uploaded files and folders. */
export interface ResourcesGateway {
  useListRequest(): (query: ResourceQuery) => Promise<ResourcePage>;
  /** Null when the instance is not on hosted storage. */
  useHostedStorageUsageRequest(): () => Promise<HostedStorageUsage | null>;
  /** Reserves a pending resource and returns where to PUT its bytes. Rejects when a plan limit refuses it. */
  useUploadGrantRequest(): (file: UploadRequest) => Promise<UploadGrant>;
  /** Marks a granted upload's bytes as landed. */
  useCompleteUploadRequest(): (resourceId: string) => Promise<Resource>;
  /** Asks for a derived file such as a thumbnail; resolves once the request is accepted, not when it is done. */
  useProcessingRequest(): (resourceId: string, utility: string) => Promise<{ accepted: boolean }>;
  useCreateFolderRequest(): (name: string, parentId: string | null) => Promise<Resource>;
  /** Renames (`name`) or moves (`parentId`) a resource. */
  useUpdateRequest(): (resourceId: string, changes: ResourceChanges) => Promise<Resource>;
  useRemoveRequest(): (resourceId: string) => Promise<{ deleted: boolean }>;
}

/**
 * Events the engine received: the callbacks Convex recorded (the webhook log,
 * kept for debugging and retriggering), and the engine's own event log with
 * its live push and type selection.
 */
export interface EventLogGateway {
  /** Whether a logged event can be fired at the engine again; false hides the control rather than failing it. */
  readonly canRetrigger: boolean;
  /** Newest first, optionally of one type. */
  useWebhookEvents(eventType: string | null, initialNumItems: number): Paginated<WebhookEventSummary>;
  /** The raw payload JSON; null when the entry is gone or not the caller's. */
  useWebhookPayload(logId: WebhookEventId): Live<string | null>;
  /** Fires a logged event's type and payload at the engine again. */
  useRetriggerRequest(): (logId: WebhookEventId) => Promise<{ success: boolean; message: string }>;
  /** Subscribes to pushed events of `types`; returns the unsubscribe. Throws while the scope has no instance. */
  useStreamEventsSubscription(): (types: readonly string[], onFrame: (frame: StreamEventFrame) => void) => () => void;
  /** A page of the engine's event log. */
  useEventsRequest(): (query?: EventLogQuery) => Promise<EventLogPage>;
  /** Which event types the engine logs and pushes, and which it offers. */
  useSettingsRequest(): () => Promise<EventLogSettings>;
  /** Replaces the engine's selection and resolves with the settings it results in. */
  useSetSelectionRequest(): (selection: EventLogSelection) => Promise<EventLogSettings>;
}

/** The alerts the engine dispatched, as its callbacks report them, and its overlay queue. */
export interface AlertQueueGateway {
  /** Newest first. Empty when the caller cannot see the instance. */
  useAlerts(limit: number): Live<EngineAlert[]>;
  /**
   * Totals by outcome and hourly buckets for the window ending with the hour
   * starting at `hourStart` (epoch ms on the hour). Null when the caller cannot
   * see the instance.
   */
  useOverview(hourStart: number): Live<AlertOverview | null>;
  /** Plays a recorded alert again. Resolves with the engine's answer, including a refusal. */
  useReplayRequest(): (engineAlertId: string) => Promise<AlertReplayResult>;
  /** Ends the alert playing on every open overlay. */
  useSkipCurrentRequest(): () => Promise<AlertSkipResult>;
  /** Drops every alert still waiting; the one playing keeps playing. */
  useClearQueueRequest(): () => Promise<AlertClearResult>;
  /**
   * Whether any overlay page is open on the engine, asked every
   * OVERLAY_PRESENCE_POLL_MS while mounted. Undefined until the first answer.
   * Any scene counts, and so does the scene editor's preview, because the
   * engine cannot tell them from a browser source.
   */
  useOverlayOpen(options?: ReadOptions): Live<OverlayPresence>;
}

/**
 * The engine's library of reusable alerts, read from the cache its webhooks
 * keep in Convex, and the page that previews a composition.
 */
export interface AlertLibraryGateway {
  /** By name. Empty when the caller cannot see the instance. */
  useAlerts(options?: ReadOptions): Live<AlertComposition[]>;
  /** Null until its webhook arrives, once it is deleted, or when the caller cannot see the instance. */
  useAlert(engineCompositionId: string): Live<AlertComposition | null>;
  /** Reads the engine's whole library into the cache, for alerts no webhook brought. */
  useRefreshRequest(): () => Promise<{ count: number }>;
  /** Rejects when the engine keeps no alert library or the name is blank. */
  useCreateRequest(): (alert: NewLibraryAlert) => Promise<{ engineCompositionId: string }>;
  useRemoveRequest(): (engineCompositionId: string) => Promise<{ success: boolean }>;
  /** A short-lived URL of the engine's composition preview page; null when the engine has none. */
  usePreviewUrlRequest(): () => Promise<CompositionPreviewUrl | null>;
}

/**
 * Chat commands and the user groups that may run them. Reads come from the
 * mirror the engine's webhooks keep in Convex; writes go to the engine, and
 * their result reaches the mirror the same way.
 */
export interface CommandsGateway {
  /** Empty when the caller cannot see the instance. */
  useCommands(): Live<ChatCommand[]>;
  /** Empty when the caller cannot see the instance. */
  useGroups(): Live<ChatCommandGroup[]>;
  /** One group's usernames. */
  useGroupMembers(engineGroupId: string): Live<string[]>;
  useCreateCommandRequest(): (command: NewChatCommand) => Promise<{ engineCommandId: string }>;
  useUpdateCommandRequest(): (command: ChatCommandChanges) => Promise<{ engineCommandId: string }>;
  useDeleteCommandRequest(): (engineCommandId: string) => Promise<{ deleted: boolean }>;
  useCreateGroupRequest(): (group: NewChatCommandGroup) => Promise<{ engineGroupId: string }>;
  useUpdateGroupRequest(): (group: ChatCommandGroupChanges) => Promise<{ engineGroupId: string }>;
  useDeleteGroupRequest(): (engineGroupId: string) => Promise<{ deleted: boolean }>;
  useAddGroupMemberRequest(): (engineGroupId: string, username: string) => Promise<{ ok: true }>;
  useRemoveGroupMemberRequest(): (engineGroupId: string, username: string) => Promise<{ ok: true }>;
}

/**
 * Runtime instances of the resource kinds installed modules declare (counters,
 * timers, queues), their values, and the kinds themselves. Reads come from the
 * mirror the engine's webhooks keep in Convex; writes go to the engine.
 */
export interface ModuleResourcesGateway {
  /** Every resource instance. Empty when the caller cannot see the instance. */
  useInstances(): Live<ModuleResourceInstance[]>;
  /** One installed module's instances. Skipped (always loading) for a null module id. */
  useModuleInstances(moduleId: ModuleId | null): Live<ModuleResourceInstance[]>;
  /**
   * The instances of one kind: `module:kind`, or a bare kind. Skipped (always
   * loading) for a null kind.
   */
  useKindInstances(kind: string | null): Live<ModuleResourceInstance[]>;
  /**
   * The instances of several kinds in one read, each `module:kind` or bare.
   * Skipped (always loading) for no kinds.
   */
  useKindsInstances(kinds: readonly string[]): Live<ModuleResourceInstance[]>;
  /** Every mirrored value, keyed by canonical id. */
  useValues(): Live<ResourceValues>;
  /**
   * The module providing a kind, and its declaration; null when no installed
   * module declares it. Skipped (always loading) for a null kind.
   */
  useKind(kind: string | null): Live<DeclaredResourceKind | null>;
  /** Every kind the installed modules declare. */
  useKinds(): Live<DeclaredResourceKind[]>;
  useCreateRequest(): (resource: NewModuleResourceInstance) => Promise<CreatedModuleResourceInstance>;
  useUpdateRequest(): (changes: ModuleResourceInstanceChanges) => Promise<null>;
  useRemoveRequest(): (canonicalId: string) => Promise<null>;
  /** Reads one module's instances from the engine into the mirror, for any no webhook brought. */
  useSyncModuleRequest(): (moduleId: ModuleId) => Promise<{ itemsProcessed: number }>;
  /** Reads the current value of every instance of a kind from the engine into the mirror. */
  useRefreshValuesRequest(): (kind: string) => Promise<null>;
  /**
   * Runs action steps on the engine now. `actions` carry their `$` keys escaped
   * (shared/dollar-keys); the result arrives through the values they change.
   */
  useRunActionsRequest(): (label: string, actions: unknown[]) => Promise<null>;
}

/**
 * Installed modules as the engine runs them: their detail, settings and files,
 * and uninstalling them. `moduleId` is what the module detail was asked for
 * with (an installed module's key or a marketplace id) unless typed `ModuleId`.
 */
export interface ModulesGateway {
  /** Every module on the engine, built-in ones included. Empty when the caller cannot see the instance. */
  useInstalled(): Live<InstalledModule[]>;
  /** The module's manifest-derived detail, merged with its marketplace listing when it has one. */
  useDetailRequest(): (moduleId: string) => Promise<ModuleDetail>;
  /** The declared settings' current values; a secret's value never comes back, only whether one is set. */
  useSettingsRequest(): (moduleId: string) => Promise<ModuleSettingValue[]>;
  /** Rejects for a key the module does not declare as a setting. */
  useUpdateSettingRequest(): (moduleId: string, key: string, value: string) => Promise<ModuleSettingValue>;
  useFilesRequest(): (moduleId: string) => Promise<ModuleFileListing>;
  useFileRequest(): (moduleId: string, path: string) => Promise<ModuleFileContent>;
  /**
   * Asks the engine to uninstall; resolves with the key its outcome is
   * reported under (`transientEvents`), not when the module is gone.
   */
  useUninstallRequest(): (moduleId: ModuleId) => Promise<{ moduleKey: string }>;
  /** Asks the engine whether an uninstall whose outcome never arrived took effect, and settles the mirror. */
  useReconcileUninstallRequest(): (moduleId: ModuleId, correlationKey: string) => Promise<{ stillInstalled: boolean }>;
  /** The engine's workflows, by id and name. */
  useWorkflowsRequest(): () => Promise<EngineWorkflowOption[]>;
  /**
   * Installs or updates a module or theme listing the account holds, on an
   * engine with the `marketplace.licenseKeys` capability. Rejects with the
   * engine's reason when it refuses the install.
   */
  useLicensedInstallRequest(): (install: LicensedInstall) => Promise<LicensedInstallOutcome>;
  /**
   * The license key the module was installed with, or that the account holds
   * for its listing; null when there is none to show. A credential: show it
   * only when asked, and never log it.
   */
  useLicenseKeyRequest(): (module: ModuleLicenseLookup) => Promise<string | null>;
  /**
   * Installs a marketplace bundle (a scene or an alert) onto the engine and
   * resolves with what it made. Rejects for a listing the instance may not install.
   */
  useBundleInstallRequest(): (listingId: string) => Promise<MarketplaceBundleInstall>;
  /**
   * Installs or upgrades a module from an archive built in the browser;
   * resolves once the engine has been handed it, and the outcome is reported
   * under `moduleKey` (`transientEvents`).
   */
  useArchiveInstallRequest(): (install: ModuleArchiveInstall) => Promise<{ moduleKey: string }>;
  /**
   * The files an installed module ships for its actions' `asset` fields, of
   * the given kinds (all when none), by name.
   */
  useAssets(moduleId: ModuleId, kinds: readonly string[] | undefined): Live<ModuleAsset[]>;
  /** What every module keeps in module storage against the plan's limit; null when no limit applies or the engine cannot say. */
  useStorageUsageRequest(): () => Promise<ModuleStorageUsage | null>;
}

/**
 * The marketplace's catalog: searching it, a listing's page, an author's page
 * and the counts per listing type. The catalog is a separate HTTP service, so
 * every read is a request and nothing pushes a change.
 *
 * Quotes, entitlements and checkout are what one account holds and pays for.
 * Only a gateway with an account serves them; any other rejects with
 * `GatewayUnsupportedError`, and screens offer no purchase there.
 */
export interface MarketplaceGateway {
  useSearchRequest(): (search: MarketplaceSearchQuery) => Promise<CatalogPage>;
  /** Null when the marketplace has no such listing for this instance. */
  useListingRequest(): (listingId: string) => Promise<CatalogListingDetail | null>;
  /** One page of an author's listings with their profile; null for an author the marketplace does not know. */
  useAuthorRequest(): (slug: string, page: MarketplacePageRequest) => Promise<AuthorPage | null>;
  /** Null when the marketplace cannot count listings by type. */
  useCountsRequest(): () => Promise<CatalogCounts | null>;
  /** What the account must do to hold the listing; null when there is no such listing. */
  useQuoteRequest(): (listingId: string) => Promise<ListingQuote | null>;
  /** The ids of every listing the account holds. */
  useEntitlementsRequest(): () => Promise<string[]>;
  /** What the account holds, with each listing's catalog entry, newest first. */
  useLibraryRequest(): () => Promise<LibraryHolding[]>;
  /**
   * Makes the account hold a listing it is about to install: claims a free
   * one, confirms one held, or answers with the purchase to pay. Safe to ask
   * again; the answer follows what the account holds.
   */
  useAcquireForInstallRequest(): (listingId: string) => Promise<InstallAcquireOutcome>;
  /**
   * Starts paying the purchase intent an acquire answered, through billing.
   * The payment page returns the browser to the listing with
   * `?checkout=done&checkoutId=...` (or `cancelled`). Rejects with billing's
   * refusal, written for the streamer, for an intent it will not charge.
   * `checkoutId` is null when `url` is our own payment page, which opens the
   * checkout itself.
   */
  usePurchaseCheckoutRequest(): (intentId: string) => Promise<{ url: string; checkoutId: string | null }>;
  /** Where a purchase checkout the browser came back from stands. Rejects only for an outage worth retrying. */
  usePurchaseCheckoutStateRequest(): (checkoutId: string) => Promise<PurchaseCheckoutRead>;
}

/**
 * Overlay scenes and the widgets they place. Reads come from the cache the
 * engine's webhooks keep in Convex; writes go to the engine, and their result
 * reaches the cache the same way.
 */
export interface ScenesGateway {
  /** Every scene. Empty when the caller cannot see the instance. */
  useScenes(options?: ReadOptions): Live<SceneRecord[]>;
  /** One scene by the engine's id; null until its webhook arrives, or when the caller cannot see the instance. */
  useScene(engineSceneId: string): Live<SceneRecord | null>;
  /**
   * The widgets the instance can place, with the name of the module providing
   * each. Empty when the caller cannot see the instance.
   */
  useWidgetCatalog(options?: ReadOptions): Live<SceneWidgetCatalogRow[]>;
  /**
   * Every name an alert widget on the instance's scenes answers to, the
   * default first. Empty when the caller cannot see the instance.
   */
  useAlertWidgetNames(options?: ReadOptions): Live<string[]>;
  /**
   * What one scene's editor needs to warn that an edit leaves Alert steps
   * with no alert widget to play on: every Alert step's target, and the names
   * the alert widgets of the instance's other scenes answer to. Null when the
   * caller cannot see the instance.
   */
  useAlertTargetUsage(engineSceneId: string): Live<AlertTargetUsage | null>;
  useCreateRequest(): (scene: NewScene) => Promise<{ engineSceneId: string }>;
  useUpdateRequest(): (engineSceneId: string, changes: SceneChanges) => Promise<{ success: boolean }>;
  useRemoveRequest(): (engineSceneId: string) => Promise<{ success: boolean }>;
  /**
   * The installed themes made for one widget, read again whenever the set
   * of installed modules changes, since themes come with modules.
   */
  useWidgetThemes(widgetCanonicalId: string): Live<WidgetThemesRead>;
  /**
   * A short-lived token for sceneManager's editor socket for one scene, and
   * the socket's path. Null when the engine does not know the scene or cannot
   * reach sceneManager.
   */
  useEditorSessionRequest(): (engineSceneId: string) => Promise<SceneEditorGrant | null>;
  /**
   * Repair a scene or alert whose stored data the engine cannot read: the
   * engine keeps a copy of what it cannot read, then writes back the readable
   * rest.
   */
  useRepairRequest(): (engineSceneId: string) => Promise<SceneRepairResult>;
  /**
   * Starts reading what a scene's editor opens with, for a pointer heading for
   * the scene, so the editor has it on its first render.
   */
  usePrewarmEditor(): (engineSceneId: string) => void;
}

/**
 * Workflows and the catalog the builder composes them from. Reads come from
 * the mirror the engine's webhooks keep in Convex.
 */
export interface WorkflowsGateway {
  /** Every workflow. Empty when the caller cannot see the instance. */
  useWorkflows(): Live<Workflow[]>;
  /** Whether the instance has any workflow; null while the caller's membership cannot be confirmed. */
  useHasAny(): Live<boolean | null>;
  /**
   * One workflow by the engine's id; null until its webhook arrives, or when
   * the caller cannot see the instance. Skipped (always loading) for a null
   * engine id.
   */
  useWorkflow(engineWorkflowId: string | null): Live<Workflow | null>;
  /** Null when the caller cannot see the instance. */
  useCatalog(): Live<WorkflowCatalog | null>;
  /**
   * Creates a workflow from a definition with its `$` keys escaped
   * (shared/dollar-keys), and resolves once its webhook echo has landed, with
   * the id the engine gave it.
   */
  useCreateRequest(): (definition: unknown) => Promise<{ engineWorkflowId: string }>;
  /**
   * Replaces a workflow's definition (`$` keys escaped); resolves once its webhook
   * echo has landed. With `expectedRevision`, a workflow that has moved on past it
   * stays as it is and the outcome carries what is stored, `$` keys escaped.
   */
  useUpdateRequest(): (
    engineWorkflowId: string,
    definition: unknown,
    expectedRevision?: number
  ) => Promise<WorkflowSaveOutcome>;
  /** Resolves once the delete's webhook echo has landed. */
  useRemoveRequest(): (engineWorkflowId: string) => Promise<{ deleted: true }>;
  /** Resolves once the change's webhook echo has landed. */
  useSetEnabledRequest(): (engineWorkflowId: string, isEnabled: boolean) => Promise<{ isEnabled: boolean }>;
  /** Starts a manual run and resolves at once with its key; the run's progress arrives in transient events. */
  useTriggerRequest(): (run: WorkflowTrigger) => Promise<WorkflowTriggerResult>;
  /** The values `${viewer.*}` resolves on the engine. */
  useViewerFactsRequest(): () => Promise<ViewerFact[]>;
  /** Runs a recorded run again and resolves at once with its key, like a manual run. */
  useReplayRequest(): (replay: WorkflowReplay) => Promise<{ triggerId: string }>;
  /** Stops a recorded run. */
  useCancelRunRequest(): (engineRunId: string) => Promise<WorkflowCancelResult>;
  /** A recorded run with its steps, kept current by the run webhooks. Skipped (always loading) for a null run id. */
  useRun(engineRunId: string | null): Live<WorkflowRunDetail>;
  /** A workflow's recorded runs, newest first, at most `limit`. */
  useRuns(engineWorkflowId: string, limit: number): Live<RecordedWorkflowRun[]>;
  /** Subscribes to runs as the engine pushes them; returns the unsubscribe. Throws while the scope has no instance. */
  useRunsSubscription(): (onRun: (run: WorkflowRun) => void) => () => void;
  /** Enabled workflows the engine reported it could not set up. Empty when the caller cannot see the instance. */
  useNotRunning(): Live<NotRunningWorkflow[]>;
  /** Asks the engine for current workflow health. Throttled per instance; never rejects for an engine problem. */
  useHealthResyncRequest(): (trigger: WorkflowHealthResyncTrigger) => Promise<WorkflowHealthResyncResult>;
  /** Every alert group. Empty when the caller cannot see the instance. */
  useGroups(): Live<WorkflowGroup[]>;
  /**
   * The group writes. Each resolves with the group as the engine stored it,
   * already mirrored; the members' switches follow on their own workflows.
   */
  useCreateGroupRequest(): (group: WorkflowGroupText) => Promise<WorkflowGroup>;
  useUpdateGroupRequest(): (engineGroupId: string, group: WorkflowGroupText) => Promise<WorkflowGroup>;
  useRemoveGroupRequest(): (engineGroupId: string) => Promise<{ deleted: true }>;
  useSetGroupEnabledRequest(): (engineGroupId: string, enabled: boolean) => Promise<WorkflowGroup>;
  useAddGroupMembersRequest(): (engineGroupId: string, engineWorkflowIds: string[]) => Promise<WorkflowGroup>;
  useRemoveGroupMembersRequest(): (engineGroupId: string, engineWorkflowIds: string[]) => Promise<WorkflowGroup>;
}

/**
 * Work the engine finishes after the call that started it returns, followed
 * through the transient events its callbacks leave under a correlation key.
 */
export interface RequestsGateway {
  /**
   * The latest event under a key; null until one arrives, or when the caller
   * cannot see the instance. Skipped (always loading) for a null key.
   */
  useEvent(correlationKey: string | null): Live<TransientEvent | null>;
  /**
   * Every event under a key, oldest first, for keys several runs answer to.
   * Empty when the caller cannot see the instance; skipped (always loading)
   * for a null key.
   */
  useEvents(correlationKey: string | null): Live<TransientEvent[]>;
  /**
   * Sends requests of one kind to the instance's engine under keys it makes
   * up, and reads the answer. `kind` must not change while mounted; `start`
   * throws while the scope has no instance.
   */
  useCorrelated<Kind extends CorrelatedRequestKind>(kind: Kind): Correlated<CorrelatedRequests[Kind]>;
  /**
   * Sends one request of a kind under a key the caller made up, for a caller
   * that follows the answer itself. Resolves once the engine has taken the
   * request, not when it answers. `kind` must not change while mounted.
   */
  useSendRequest<Kind extends CorrelatedRequestKind>(
    kind: Kind
  ): (request: CorrelatedRequests[Kind], correlationKey: string) => Promise<{ correlationKey: string }>;
  /**
   * Follows the latest event under a key from outside a component, such as a
   * check that awaits it. Throws while the scope has no instance.
   */
  useEventWatchRequest(): (correlationKey: string) => EventWatch;
}

/**
 * The instance's macro pad: one shared set of buttons in one order, and
 * running a button on the engine.
 */
export interface MacrosGateway {
  /** The pad's macros in the order shown. */
  useMacros(): Live<Macro[]>;
  /** Adds a macro after the last; resolves with its id. Rejects a blank label or a color that is not `#rrggbb`. */
  useAddRequest(): (input: MacroInput) => Promise<MacroId>;
  /** Replaces a macro's fields. Rejects what the add request rejects, and a macro that is not there. */
  useUpdateRequest(): (macroId: MacroId, input: MacroInput) => Promise<void>;
  /** Deleting a macro already gone succeeds. */
  useDeleteRequest(): (macroId: MacroId) => Promise<void>;
  /** Puts the pad in `macroIds` order; an id no longer there is skipped. */
  useReorderRequest(): (macroIds: MacroId[]) => Promise<void>;
  /**
   * Runs a chat-command, workflow or action macro on the engine. Rejects for
   * an HTTP-request macro, which the browser fetches itself, and for a
   * chat-command macro pressed by someone who does not manage the instance.
   */
  useRunRequest(): (macroId: MacroId, values: MacroVariableValue[]) => Promise<MacroRunResult>;
}

/**
 * Which of `StreamOpsGateway`'s members a gateway serves, for a screen to
 * leave out what it cannot rather than show a failure. A member marked false
 * rejects with `GatewayUnsupportedError`.
 */
export interface StreamOpsSupport {
  /** A recap's clips, which Twitch keeps and the engine cannot list. */
  recapClips: boolean;
  /** A recap's stream markers, which Twitch keeps on the stream's VOD and the engine cannot list. */
  recapMarkers: boolean;
}

/**
 * What the engine records about the channel's streams and the viewers who
 * support them. A recap's session and totals are subscribed to; the rest is
 * read on demand, since no webhook mirrors those figures into Convex. A
 * recap's clips and markers, and a viewer's Twitch profile, come from Twitch,
 * not the engine. Also publishes test events onto the engine's bus.
 */
export interface StreamOpsGateway {
  readonly support: StreamOpsSupport;
  /** The newest sessions' recaps, newest first, at most `limit` (capped at `MAX_RECENT_RECAPS`). */
  useRecentRecaps(limit: number, options?: ReadOptions): Live<StreamRecap[]>;
  /** Null when there is no recap of that session. */
  useRecap(sessionId: string, options?: ReadOptions): Live<StreamRecap | null>;
  /**
   * The clips made while a recapped session was live, asked of Twitch on
   * every call so view counts and deletions are current. Needs
   * `support.recapClips`; rejects with what kept Twitch from answering.
   */
  useRecapClipsRequest(): (sessionId: string) => Promise<RecapClips>;
  /** The markers placed while a recapped session was live, like clips. Needs `support.recapMarkers`. */
  useRecapMarkersRequest(): (sessionId: string) => Promise<RecapMarkers>;
  /**
   * A recapped session's per-minute viewer samples and top cheerers and
   * gifters. An engine that is unregistered or cannot answer resolves with
   * that status rather than rejecting.
   */
  useRecapEngineDetailRequest(): (sessionId: string) => Promise<StreamRecapEngineDetail>;
  /**
   * A recapped session's counted events in time order; resolves with the
   * failure like the detail.
   */
  useRecapTimelineEventsRequest(): (sessionId: string) => Promise<RecapTimelineEvents>;
  /**
   * Brings the open session's recap up to date: stores a snapshot of it as
   * its summary unless a fresh one is stored already, or, where a recap is
   * read from the engine itself, reads it again. The recap itself arrives
   * through the recap reads.
   */
  useOpenSessionRefreshRequest(): () => Promise<OpenSessionRefresh>;
  /** What the streamer chose to count in the totals; null for an engine that has no such choice. */
  useAnalyticsSettingsRequest(): () => Promise<AnalyticsSettings | null>;
  /** Resolves with the settings as the engine stored them. */
  useSetAnalyticsSettingsRequest(): (settings: AnalyticsSettings) => Promise<AnalyticsSettings>;
  /** Recent streams, newest first. Rejects with the reason when the engine cannot be asked. */
  useSupporterStreamsRequest(): () => Promise<SupporterStream[]>;
  /** Top supporters, anonymous ones left out. Rejects for a stream the engine no longer has. */
  useSupporterLeaderboardRequest(): (query: SupporterLeaderboardQuery) => Promise<Supporter[]>;
  /** Rejects for a blank id. */
  useViewerSupportTotalsRequest(): (platformUserId: string) => Promise<ViewerSupportTotals>;
  /** A viewer's Twitch account; null when Twitch has nobody by that login or id, or the login cannot be one. */
  useTwitchViewerRequest(): (lookup: TwitchViewerLookup) => Promise<TwitchChannel | null>;
  /** Publishes an event as given, with no `platform` attribute. */
  usePublishEventRequest(): (event: EngineTestEvent) => Promise<PublishedTestEvent>;
  /**
   * Publishes a synthetic Twitch event, which the engine stamps
   * `platform: "twitch"` so it passes the same filters as a real one.
   */
  useSimulateTwitchEventRequest(): (event: EngineTestEvent) => Promise<PublishedTestEvent>;
}

/**
 * The engine's own configuration: backups of what it runs, and where it keeps
 * uploaded files. Who may see or change it is decided in Convex: owners and
 * admins only.
 */
export interface ConfigGateway {
  /** The configuration as backup JSON text, in chunks to join. */
  useExportRequest(): (request: ConfigExportRequest) => Promise<string[]>;
  /** What importing a backup would do, without doing it. Rejects with the engine's list of problems for a malformed one. */
  usePreviewImportRequest(): (request: ConfigImportRequest) => Promise<ConfigImportPlan>;
  /** Imports a backup. The engine plans it again, so an earlier preview is advisory only. */
  useImportRequest(): (request: ConfigImportRequest) => Promise<ConfigImportResult>;
  /** The storage backend; null when the engine is not registered or does not answer. */
  useStorageConfigRequest(): () => Promise<StorageConfig | null>;
  /** Replaces the storage backend, and its credentials, for everyone on the instance. */
  useSetStorageConfigRequest(): (config: Record<string, unknown>) => Promise<{ success: boolean }>;
}

/**
 * Chat moderation: the filters the engine runs on every chat line, and what
 * they recently did. The engine holds the config and is its authority;
 * everyone on the instance reads it, and owners and admins change it.
 */
export interface ChatModerationGateway {
  useConfigRequest(): () => Promise<ChatModerationRead>;
  /** Replaces the config; resolves with it as the engine stored it. Rejects with the first problem in it. */
  useSetConfigRequest(): (config: ModerationConfig) => Promise<ModerationConfig>;
  /** The latest moderated lines, newest first. */
  useRecentActionsRequest(): (limit?: number) => Promise<ModerationActionRecord[]>;
}

/**
 * The engine's API keys, and the sign-ins that wait for someone to approve
 * them by code. Owners and admins only. Needs an engine that advertises
 * `clients.apiKeys`, and `clients.deviceLogin` for the sign-ins.
 */
export interface ApiKeysGateway {
  /** Oldest first, without their secrets. */
  useListRequest(): () => Promise<ApiKeySummary[]>;
  /** The answer holds the key itself, which nothing can read again: show it once and keep it nowhere. */
  useCreateRequest(): (request: CreateApiKeyRequest) => Promise<CreatedApiKey>;
  /** Resolves with `revoked: false` for a key that was already gone. */
  useRevokeRequest(): (clientId: string) => Promise<RevokeApiKeyResult>;
  /** Finds the sign-in behind a code as typed: in any case, with or without its dash. */
  useLookupSignInRequest(): (userCode: string) => Promise<LookupPairingResponse>;
  useDecideSignInRequest(): (request: DecidePairingRequest) => Promise<DecidePairingResponse>;
}

/**
 * The live connection the engine pushes events and runs over, which the
 * subscriptions in other namespaces share. A gateway opens it to the scope's
 * engine.
 */
export interface SessionGateway {
  /** Keeps the live connection pointed at the scope's engine while mounted. Mount it once, in the app shell. */
  useLiveConnection(): void;
  /** Retries a dropped connection now instead of waiting out its backoff; does nothing while connected. */
  useReconnectRequest(): () => void;
  /** True while the connection holds an engine session that has completed an authenticated round trip. */
  useConnected(): boolean;
  /**
   * The capability ids the scope's engine advertises, cached once per engine
   * and read again when the engine changes or the connection comes back.
   * Empty when the caller cannot see the instance or the engine has not
   * reported yet. Gate on it through `useEngineCapability`.
   */
  useCapabilities(): Live<readonly string[]>;
  /** What the caller may do in the organization that owns the scope's instance: null when they are not in it. */
  useOrganizationAccess(): Live<OrganizationAccess | null>;
  /**
   * The facts every action control resolves against (see `resolveAccess`):
   * the caller's role and each platform's link, scopes and state. One cached
   * answer per engine, kept current by pushes and refetched on reconnect.
   * Undefined while loading; null when the engine cannot report it.
   */
  useAccessFacts(): Live<AccessFacts | null>;
}

/**
 * The Twitch account the instance acts as. Owners and admins link and unlink
 * it; anyone who can see the instance reads it. Linking is a flow the UI
 * follows rather than a URL to visit, so a gateway can link with a browser
 * redirect or with a code the streamer approves elsewhere.
 */
export interface TwitchLinkGateway {
  /** The linked account; null when there is none or the caller cannot see the instance. */
  useLink(): Live<TwitchLink | null>;
  /** Starts and follows linking for the calling component. */
  useLinkFlow(): TwitchLinkFlow;
  /** Whether the viewer may link or replace the link; undefined while that is unknown. */
  useCanManageLink(): Live<boolean>;
  /** Removes the link. Rejects for a caller who is not an owner or admin. */
  useUnlinkRequest(): () => Promise<void>;
}

/** The addresses a scene's overlay is served at: the one OBS loads, and previews of it. */
export interface OverlaysGateway {
  /** The instance's scenes and browser sources; null when the caller cannot see the instance. */
  useFacts(options?: ReadOptions): Live<OverlayFacts | null>;
  /**
   * The scene's preview URL when one is already known, without asking for one
   * to be made. Null when `usePreviewUrlRequest` has to be asked.
   */
  useKnownPreviewUrl(engineSceneId: string): Live<string | null>;
  /**
   * The URL OBS loads the scene from, made on first ask and the same after
   * that until rotated. Rejects for a scene that has not reached the engine.
   */
  useBrowserSourceUrlRequest(): (sceneId: SceneId) => Promise<string>;
  /** Replaces the scene's browser-source URL; the one before stops working. */
  useRotateBrowserSourceUrlRequest(): (sceneId: SceneId) => Promise<string>;
  /**
   * A short-lived URL of the scene's live overlay, for an editor's preview.
   * Null when the scene has not reached the engine or the caller cannot see it.
   */
  usePreviewUrlRequest(): (sceneId: SceneId) => Promise<string | null>;
}

/**
 * Connecting an installed module to a provider its manifest declares under
 * `oauth[]`. The engine keeps the tokens; the provider's approval page needs
 * the browser, so connecting leaves the page and the provider sends it back.
 */
export interface ModuleOAuthGateway {
  /**
   * Sends the browser to the provider to approve, coming back to `returnTo`.
   * Rejects, before leaving, for an integration the module does not declare
   * or an engine that cannot connect one.
   */
  useConnectRequest(): (connect: ModuleOAuthConnect) => Promise<void>;
  /** Finishes the connect the provider came back with, given the one-time code it was handed. */
  useFinishRequest(): (connectCode: string) => Promise<ModuleOAuthFinish>;
}

/**
 * Bringing a setup over from another bot (Firebot, Streamer.bot): an export
 * is read into a report of the groups, counters, commands and workflows it
 * would create, which the streamer reviews before any of it reaches the
 * engine. Owners and admins only.
 */
export interface SetupImportsGateway {
  /** The instance's most recent import with its items; null when it has none. */
  useLatest(): Live<SetupImportReport | null>;
  /** Reads an export into a report to review. Rejects, with words for the streamer, an export it cannot read. */
  useAnalyzeRequest(): (analysis: SetupImportAnalysis) => Promise<{ importId: SetupImportId }>;
  /** Starts creating a reviewed import's items on the engine; each item's outcome arrives through `useLatest`. */
  useStartRequest(): (importId: SetupImportId) => Promise<void>;
  /** Tries again the items that needed a module or failed, and an import that gave up waiting. */
  useRetryRequest(): (importId: SetupImportId) => Promise<void>;
  /** Throws away an import still in review. */
  useDiscardRequest(): (importId: SetupImportId) => Promise<void>;
}

/**
 * The app's starter packs of ready-made commands and workflows, installed
 * onto the engine. The packs are the app's own; what each item made on the
 * engine is tracked so a pack shows what is already in place.
 */
export interface StarterPacksGateway {
  /** Each item's state, keyed by `starterItemKey`; null when the caller cannot see the instance. */
  useStatus(): Live<Record<string, StarterPackItemState> | null>;
  /** Installs a pack's items and resolves with how each went; an item can still be pending on the engine. */
  useInstallRequest(): (install: StarterPackInstall) => Promise<StarterPackInstallOutcome[]>;
}

/**
 * The overlay scene and alerts a new engine starts with
 * (`shared/default-seed.ts`). Each is seeded once: what the streamer deleted
 * is not recreated by applying again.
 */
export interface DefaultSeedGateway {
  /** Where the seed stands; null when the caller cannot see the instance. */
  useStatus(): Live<DefaultSeedStatus | null>;
  /** Applies the seed again, for what is pending or failed. Resolves once it has been asked for, not once it is done. */
  useApplyRequest(): () => Promise<void>;
  /** Records that setup passed the overlay page. A "finished" stays, whatever is recorded after it. */
  useMarkOverlayDoneRequest(): (outcome: OverlayDoneOutcome) => Promise<void>;
}

// The namespaces below act on the linked Twitch channel as its broadcaster.
// A request rejects with words for the streamer, such as a missing Twitch
// permission to reconnect for, an offline channel, or Twitch's own refusal.

/** The channel's ad schedule, and snoozing the next ad. Any member may snooze. */
export interface AdBreaksGateway {
  useScheduleRequest(): () => Promise<AdSchedule>;
  useSnoozeRequest(): () => Promise<AdSnoozeResult>;
}

/**
 * Blocked terms, timeouts and bans, and chat modes. Who may do what depends
 * on the caller's role and the link's scopes; every request enforces it, and
 * a screen offers only what the session's access facts allow.
 */
export interface ModerationGateway {
  useBlockedTermsRequest(): () => Promise<BlockedTermList>;
  useAddBlockedTermRequest(): (text: string) => Promise<BlockedTerm>;
  useRemoveBlockedTermRequest(): (termId: string) => Promise<void>;
  /** Times out a viewer by login for `seconds`. */
  useTimeoutRequest(): (login: string, seconds: number) => Promise<ModeratedUser>;
  useBanRequest(): (login: string, reason?: string) => Promise<ModeratedUser>;
  /** Lifts a ban or a timeout. */
  useUnbanRequest(): (login: string) => Promise<ModeratedUser>;
  useChatSettingsRequest(): () => Promise<ChatSettings>;
  /** Resolves with the chat modes as Twitch holds them afterwards. */
  useUpdateChatSettingsRequest(): (patch: ChatSettingsPatch) => Promise<ChatSettings>;
}

/**
 * The chat's one pinned message, and a history of messages worth pinning
 * again. Twitch keeps a single pin per channel, so pinning replaces it.
 */
export interface PinsGateway {
  /** Newest first. Empty when the caller cannot see the instance. */
  useHistory(options?: ReadOptions): Live<PinHistoryEntry[]>;
  /** Null when nothing is pinned. A pin made outside the app joins the history the first time it is read. */
  useCurrentRequest(): () => Promise<CurrentPin | null>;
  /** Posts a message, pins it, and keeps it in the history. */
  usePinNewRequest(): (text: string) => Promise<PinnedMessage>;
  /** Pins a history entry again, posting its text anew when the original message can no longer be pinned. */
  useRepinRequest(): (entryId: PinHistoryEntryId) => Promise<RepinnedMessage>;
  useUnpinRequest(): (messageId: string) => Promise<void>;
  useRemoveFromHistoryRequest(): (entryId: PinHistoryEntryId) => Promise<void>;
}

/**
 * The shoutout queue: channels waiting for a Twitch shoutout, sent one at a
 * time within Twitch's rate limits. Workflows and chat commands add to the
 * same queue.
 */
export interface ShoutoutsGateway {
  /** Whether the channel's Twitch link may send shoutouts; false when the caller cannot see the instance. */
  useCanShoutOut(options?: ReadOptions): Live<boolean>;
  /** In queue order. Empty when the caller cannot see the instance. */
  useQueue(options?: ReadOptions): Live<ShoutoutEntry[]>;
  /** The channel a login names, to confirm before queueing; null when there is none. */
  useLookupRequest(): (login: string) => Promise<TwitchChannel | null>;
  /** Queues a looked-up channel; a channel already waiting keeps its place. */
  useEnqueueRequest(): (channel: TwitchChannel) => Promise<void>;
  useRemoveRequest(): (entryId: ShoutoutEntryId) => Promise<void>;
  /** Puts the queue in this order, showing it at once; an entry gone meanwhile is skipped. */
  useReorderRequest(): (entryIds: ShoutoutEntryId[]) => Promise<void>;
}

/** Writing in the channel's chat as the broadcaster, and who is in it. */
export interface TwitchChatGateway {
  /** Rejects when Twitch takes the message but drops it (AutoMod, a duplicate), with its reason. */
  useSendMessageRequest(): (message: string) => Promise<void>;
  useSendAnnouncementRequest(): (announcement: Announcement) => Promise<void>;
  /** A Twitch shoutout of another channel now, by login, outside the queue. */
  useSendShoutoutRequest(): (login: string) => Promise<void>;
  /** Everyone in chat now, one page of up to a thousand. */
  useChattersRequest(): () => Promise<Chatter[]>;
}

/** The answers a page form has received, held in the outbox until the engine confirms each. */
export interface FormSubmissionsGateway {
  /** False where forms have no outbox: a local engine has no public page yet. */
  readonly supported: boolean;
  /** A form's submissions by its canonical id, newest first. */
  useList(formId: string, initialNumItems: number): Paginated<FormSubmission>;
  /** Null when the caller can't see it; undefined while loading. */
  useQueueStatus(): FormSubmissionQueueStatus | null | undefined;
  useRetryRequest(): (submissionId: FormSubmissionId) => Promise<void>;
}

/** How a database's rows are listed: by a column id or creation time, one page. */
export interface DatabaseRecordsView {
  sortBy?: string;
  direction?: "asc" | "desc";
  offset?: number;
  limit: number;
}

/**
 * The rows of a database resource instance. The engine owns them and checks
 * every value against the columns, so both gateways ask it; reads are fetched
 * again whenever the engine reports a row of that database changed.
 */
export interface DatabasesGateway {
  /** One page of rows and how many the database holds. */
  useRecords(databaseId: string, view: DatabaseRecordsView, options?: ReadOptions): Fetched<DatabaseRecordPage>;
  /** Null when the database holds no row with that id. */
  useRecord(databaseId: string, recordId: string, options?: ReadOptions): Fetched<DatabaseRecord | null>;
  /** Rejects a value that does not fit its column, naming the column. */
  useCreateRequest(): (create: DatabaseRecordCreate) => Promise<DatabaseRecordCreateResult>;
  useUpdateRequest(): (update: DatabaseRecordUpdate) => Promise<DatabaseRecordUpdateResult>;
  useDeleteRequest(): (databaseId: string, recordId: string) => Promise<DatabaseRecordDeleteResult>;
}

export interface ClipsGateway {
  /** Clips the live stream. Rejects while the channel is offline or has clipping off. */
  useCreateRequest(): () => Promise<CreatedClip>;
}

/** The channel's title, category and tags, VOD markers, and named presets of the three. */
export interface StreamInfoGateway {
  /** `knownBoxArt` saves a lookup when the category has not changed. */
  useChannelRequest(): (knownBoxArt?: KnownBoxArt) => Promise<StreamInfo>;
  /** At most ten; empty for a blank query. */
  useSearchCategoriesRequest(): (query: string) => Promise<StreamCategory[]>;
  /** Writes only the fields given, so a field changed elsewhere since it was read is not reverted. */
  useUpdateRequest(): (changes: StreamInfoChanges) => Promise<StreamInfoUpdate>;
  /** Rejects while the channel is offline or keeps no VODs. */
  useCreateMarkerRequest(): (description?: string) => Promise<StreamMarker>;
  /** By name. Empty when the caller cannot see the instance. */
  usePresets(options?: ReadOptions): Live<StreamInfoPreset[]>;
  useSavePresetRequest(): (preset: NewStreamInfoPreset) => Promise<StreamInfoPresetId>;
  useRemovePresetRequest(): (presetId: StreamInfoPresetId) => Promise<void>;
}
