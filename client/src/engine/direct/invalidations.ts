import { canonicalIdForStorageKey } from "@shared/resource-values";
import type { QueryKey } from "@tanstack/react-query";
import { type CallbackEnvelope, type CallbackEventByType, type CompositionKind, EngineEventType } from "@woofx3/api";
import { directKeys as k } from "./keys";

type Invalidation<T extends EngineEventType> = (event: CallbackEventByType[T]) => readonly QueryKey[];

/** Nothing cached reads what the event reports. */
const NONE = (): readonly QueryKey[] => [];

/** A run's detail lists the alerts it published, and an alert names the run as its `workflowId`. */
const ALERT = (event: { alert: { workflowId?: string } }): readonly QueryKey[] =>
  event.alert.workflowId ? [k.alertQueue.all, k.workflows.run(event.alert.workflowId)] : [k.alertQueue.all];
/** A recap's figures and whether it is in progress move with the stream and its session. */
const SESSIONS = (): readonly QueryKey[] => [k.status.liveState(), k.streamOps.allRecaps];
// Alert Steps live in commands and workflows, so a change to either can
// leave a scene's alert widgets unused, or used again.
const COMMANDS = (): readonly QueryKey[] => [k.commands.list(), k.scenes.allAlertTargetUsage];
/** Which workflows are enabled also decides which health errors are news. */
const workflowKeys = (engineWorkflowId: string): readonly QueryKey[] => [
  k.workflows.list(),
  k.workflows.detail(engineWorkflowId),
  k.workflows.health(),
  k.scenes.allAlertTargetUsage,
];
/** What modules are installed decides the triggers and actions the builder offers. */
const CATALOG = (): readonly QueryKey[] => [k.workflows.catalog()];
const RUN = (engineRunId: string): readonly QueryKey[] => [k.workflows.run(engineRunId), k.workflows.allRunLists];
const HEALTH = (): readonly QueryKey[] => [k.workflows.health()];
/** Which widgets are installed decides the catalog and which placements host alerts. */
const WIDGETS = (): readonly QueryKey[] => [
  k.scenes.widgetCatalog(),
  k.scenes.alertWidgetNames(),
  k.scenes.allAlertTargetUsage,
];
/** A module's manifest declares its resource kinds and themes, so what is installed decides them too. */
export const MODULE_INVALIDATIONS = (): readonly QueryKey[] => [
  ...WIDGETS(),
  ...CATALOG(),
  k.moduleResources.all,
  k.scenes.allWidgetThemes,
  k.modules.all,
];
const RESOURCE_INSTANCES = (): readonly QueryKey[] => [k.moduleResources.all];

/** The engine keeps scenes and library alerts in one table and reports both as `scene.*`, told apart by kind. */
function compositionKeys(kind: CompositionKind): readonly QueryKey[] {
  return kind === "alert" ? [k.alertLibrary.all] : [k.scenes.all];
}

/**
 * The cached reads each engine event may have made stale. Keyed by every
 * `EngineEventType`, so a type a newer engine contract adds fails the type
 * check here until someone decides what it invalidates; an empty answer says
 * so explicitly. Events that only feed transient events or pushes cache
 * nothing.
 */
export const INVALIDATIONS: { readonly [T in EngineEventType]: Invalidation<T> } = {
  [EngineEventType.MODULE_INSTALLED]: MODULE_INVALIDATIONS,
  [EngineEventType.MODULE_INSTALL_FAILED]: NONE,
  [EngineEventType.MODULE_DELETED]: MODULE_INVALIDATIONS,
  [EngineEventType.MODULE_DELETE_FAILED]: NONE,
  [EngineEventType.MODULE_TRIGGER_REGISTERED]: CATALOG,
  [EngineEventType.MODULE_ACTION_REGISTERED]: CATALOG,
  [EngineEventType.MODULE_FUNCTION_REGISTERED]: CATALOG,
  [EngineEventType.MODULE_WIDGET_REGISTERED]: WIDGETS,
  [EngineEventType.MODULE_TRIGGER_DEREGISTERED]: CATALOG,
  [EngineEventType.MODULE_ACTION_DEREGISTERED]: CATALOG,
  [EngineEventType.MODULE_FUNCTION_DEREGISTERED]: CATALOG,
  [EngineEventType.MODULE_WIDGET_DEREGISTERED]: WIDGETS,
  [EngineEventType.MODULE_ASSET_REGISTERED]: () => [k.modules.all],
  [EngineEventType.MODULE_ASSET_DEREGISTERED]: () => [k.modules.all],
  [EngineEventType.MODULE_RESOURCE_INSTANCE_CREATED]: RESOURCE_INSTANCES,
  [EngineEventType.MODULE_RESOURCE_INSTANCE_UPDATED]: RESOURCE_INSTANCES,
  [EngineEventType.MODULE_RESOURCE_INSTANCE_DELETED]: RESOURCE_INSTANCES,
  // Only a write under a resource value's key changes a value anything here reads.
  [EngineEventType.MODULE_STORAGE_CHANGED]: (event) =>
    canonicalIdForStorageKey(event.key) === null ? [] : [k.moduleResources.values()],
  [EngineEventType.DATABASE_RECORD_CHANGED]: (event) => [k.databases.database(event.databaseId)],
  [EngineEventType.ENGINE_RESPONSE_RECEIVED]: NONE,
  [EngineEventType.WORKFLOW_CREATED]: (event) => workflowKeys(event.workflow.id),
  [EngineEventType.WORKFLOW_UPDATED]: (event) => workflowKeys(event.workflow.id),
  [EngineEventType.WORKFLOW_DELETED]: (event) => workflowKeys(event.workflowId),
  [EngineEventType.WORKFLOW_RUN_STARTED]: NONE,
  [EngineEventType.WORKFLOW_RUN_COMPLETED]: NONE,
  [EngineEventType.WORKFLOW_RUN_FAILED]: NONE,
  [EngineEventType.WORKFLOW_RUN_CANCELLED]: NONE,
  [EngineEventType.WORKFLOW_HEALTH_CHANGED]: HEALTH,
  [EngineEventType.WORKFLOW_HEALTH_SNAPSHOT]: HEALTH,
  [EngineEventType.WORKFLOW_RUN_RECORDED]: (event) => RUN(event.run.id),
  [EngineEventType.WORKFLOW_RUN_UPDATED]: (event) => RUN(event.run.id),
  [EngineEventType.WORKFLOW_RUN_STEP_RECORDED]: (event) => [k.workflows.run(event.step.executionId)],
  [EngineEventType.SCENE_CREATED]: (event) => compositionKeys(event.scene.kind),
  [EngineEventType.SCENE_UPDATED]: (event) => compositionKeys(event.scene.kind),
  [EngineEventType.SCENE_DELETED]: (event) => compositionKeys(event.kind),
  [EngineEventType.ALERT_RECORDED]: ALERT,
  [EngineEventType.ALERT_PLAYING]: ALERT,
  [EngineEventType.ALERT_REPLAYED]: ALERT,
  [EngineEventType.ALERT_COMPLETED]: ALERT,
  [EngineEventType.ALERT_FAILED]: ALERT,
  [EngineEventType.ALERT_TIMED_OUT]: ALERT,
  [EngineEventType.ALERT_SKIPPED]: ALERT,
  [EngineEventType.WIDGET_STATUS_CHANGED]: NONE,
  [EngineEventType.STREAM_ONLINE]: SESSIONS,
  [EngineEventType.STREAM_OFFLINE]: SESSIONS,
  [EngineEventType.SESSION_STARTED]: SESSIONS,
  [EngineEventType.SESSION_SUMMARY]: SESSIONS,
  [EngineEventType.OVERLAY_TOKEN_MINTED]: () => [k.scenes.browserSources()],
  [EngineEventType.OVERLAY_TOKEN_REVOKED]: () => [k.scenes.browserSources()],
  // A notification for approvers; nothing here caches pending pairings.
  [EngineEventType.CLIENT_PAIRING_STARTED]: NONE,
  // The direct runtime is pushed stream events by its own subscription.
  [EngineEventType.STREAM_EVENT_PUSHED]: NONE,
  [EngineEventType.COMMAND_CREATED]: COMMANDS,
  [EngineEventType.COMMAND_UPDATED]: COMMANDS,
  [EngineEventType.COMMAND_DELETED]: COMMANDS,
  [EngineEventType.GROUP_CREATED]: () => [k.commands.groups()],
  [EngineEventType.GROUP_UPDATED]: () => [k.commands.groups()],
  [EngineEventType.GROUP_DELETED]: (event) => [k.commands.groups(), k.commands.members(event.groupId)],
  [EngineEventType.GROUP_MEMBER_ADDED]: (event) => [k.commands.members(event.groupId)],
  [EngineEventType.GROUP_MEMBER_REMOVED]: (event) => [k.commands.members(event.groupId)],
  [EngineEventType.WORKFLOW_GROUP_CREATED]: () => [k.workflows.groups()],
  [EngineEventType.WORKFLOW_GROUP_UPDATED]: () => [k.workflows.groups()],
  // The members' group lists arrive on their own workflow.updated.
  [EngineEventType.WORKFLOW_GROUP_DELETED]: () => [k.workflows.groups()],
  [EngineEventType.UI_SETTING_CHANGED]: (event) => [k.uiSettings.namespace(event.namespace)],
  [EngineEventType.TWITCH_LINK_CHANGED]: () => [k.twitch.link(), k.session.platformAccess()],
  [EngineEventType.ENGINE_CAPABILITIES_REPORTED]: () => [k.session.capabilities()],
};

/**
 * The keys `envelope` makes stale. An event type this build does not know,
 * from a newer engine, is answered with every key, since nothing here can
 * say what it changed.
 */
export function invalidatedBy(envelope: CallbackEnvelope): readonly QueryKey[] | "everything" {
  if (!Object.hasOwn(INVALIDATIONS, envelope.type)) {
    return "everything";
  }
  const invalidate = INVALIDATIONS[envelope.type] as Invalidation<EngineEventType>;
  return invalidate(envelope.data as CallbackEventByType[EngineEventType]);
}
