import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useCallback } from "react";
import type { WorkflowsGateway } from "@/engine/gateway";
import type {
  Live,
  RecordedWorkflowRun,
  Workflow,
  WorkflowCatalog,
  WorkflowCatalogAction,
  WorkflowCatalogTrigger,
  WorkflowGroup,
  WorkflowGroupText,
  WorkflowHealthResyncTrigger,
  WorkflowReplay,
  WorkflowRun,
  WorkflowRunDetail,
  WorkflowRunRecord,
  WorkflowRunStep,
  WorkflowTrigger,
} from "@/engine/types";
import { $documentVisible } from "@/lib/stores";
import { startVisibleInterval } from "@/lib/visible-interval";
import { toModuleId } from "./ids";
import { useMappedList, useMappedValue } from "./mapped";
import { useInstanceAction, useScopeInstanceId } from "./scope";

type CatalogRow = NonNullable<FunctionReturnType<typeof api.workflowCatalog.get>>;
type RunDetailRow = NonNullable<FunctionReturnType<typeof api.workflowRuns.runWithSteps>>;
type RecordedRunRow = FunctionReturnType<typeof api.workflowRuns.listForWorkflow>[number];

function toWorkflow(row: Doc<"workflows">): Workflow {
  return {
    engineWorkflowId: row.engineWorkflowId,
    definition: row.definition,
    isEnabled: row.isEnabled,
    waitingFor: row.waitingFor ?? [],
    nodes: row.nodes,
    edges: row.edges,
    projectionKey: row.projectionKey,
    projectionUpdatedAt: row.projectionUpdatedAt,
    groupIds: row.groupIds ?? [],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toWorkflowGroup(row: Doc<"workflowGroups">): WorkflowGroup {
  return {
    engineGroupId: row.engineGroupId,
    name: row.name,
    description: row.description,
    enabled: row.enabled,
    memberIds: row.memberIds,
  };
}

/** A group action's answer, which carries the engine's id as `id`. */
function answeredGroup(group: { id: string } & Omit<WorkflowGroup, "engineGroupId">): WorkflowGroup {
  return {
    engineGroupId: group.id,
    name: group.name,
    description: group.description,
    enabled: group.enabled,
    memberIds: group.memberIds,
  };
}

function toWorkflowCatalogTrigger(row: CatalogRow["triggers"][number]): WorkflowCatalogTrigger {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    color: row.color,
    icon: row.icon,
    category: row.category,
    resourceKind: row.resourceKind,
    internal: row.internal,
    lookup: row.lookup,
    alsoOutsideApp: row.alsoOutsideApp,

    label: row.label,
    builtIn: row.builtIn,
    event: row.event,
    allowVariants: row.allowVariants,
    configFields: row.configFields,
    emits: row.emits,
    sentence: row.sentence,
    summary: row.summary,
    summaryDetails: row.summaryDetails,
    projectionKey: row.projectionKey,
    taxonomy: row.taxonomy,
    transport: row.transport,
    canonicalRef: row.canonicalRef,
    moduleId: toModuleId(row.moduleId),
    moduleName: row.moduleName,
    moduleLabel: row.moduleLabel,
  };
}

function toWorkflowCatalogAction(row: CatalogRow["actions"][number]): WorkflowCatalogAction {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    color: row.color,
    icon: row.icon,
    category: row.category,
    resourceKind: row.resourceKind,
    internal: row.internal,
    lookup: row.lookup,
    alsoOutsideApp: row.alsoOutsideApp,

    label: row.label,
    builtIn: row.builtIn,
    configFields: row.configFields,
    returns: row.returns,
    sentence: row.sentence,
    projectionKey: row.projectionKey,
    taxonomy: row.taxonomy,
    canonicalRef: row.canonicalRef,
    handlerType: row.handlerType,
    functionCall: row.functionCall,
    moduleId: toModuleId(row.moduleId),
    moduleName: row.moduleName,
    moduleLabel: row.moduleLabel,
  };
}

function toWorkflowCatalog({ triggers, actions }: CatalogRow): WorkflowCatalog {
  return { triggers: triggers.map(toWorkflowCatalogTrigger), actions: actions.map(toWorkflowCatalogAction) };
}

function toWorkflowRunRecord(row: RunDetailRow["run"]): WorkflowRunRecord {
  return {
    engineRunId: row.engineRunId,
    workflowId: row.workflowId,
    workflowName: row.workflowName,
    status: row.status,
    triggeredBy: row.triggeredBy,
    triggerEvent: row.triggerEvent,
    dryRun: row.dryRun,
    error: row.error,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    engineCreatedAt: row.engineCreatedAt,
    engineUpdatedAt: row.engineUpdatedAt,
  };
}

function toWorkflowRunStep(row: Doc<"workflowRunSteps">): WorkflowRunStep {
  return {
    engineStepId: row.engineStepId,
    runId: row.runId,
    taskId: row.taskId,
    stepIndex: row.stepIndex,
    attempt: row.attempt,
    name: row.name,
    status: row.status,
    inputs: row.inputs,
    outputs: row.outputs,
    error: row.error,
    durationMs: row.durationMs,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    engineCreatedAt: row.engineCreatedAt,
    engineUpdatedAt: row.engineUpdatedAt,
  };
}

function toWorkflowRunDetail({ run, steps, alerts }: RunDetailRow): NonNullable<WorkflowRunDetail> {
  return { run: toWorkflowRunRecord(run), steps: steps.map(toWorkflowRunStep), alerts };
}

function toRecordedWorkflowRun(row: RecordedRunRow): RecordedWorkflowRun {
  return {
    engineRunId: row.engineRunId,
    status: row.status,
    triggeredBy: row.triggeredBy,
    error: row.error,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    hasTriggerEvent: row.hasTriggerEvent,
    dryRun: row.dryRun,
    failedAlert: row.failedAlert,
  };
}

function useWorkflows() {
  const instanceId = useScopeInstanceId();
  const rows = useQuery(api.workflows.list, instanceId ? { instanceId } : "skip");
  return useMappedList(rows, toWorkflow);
}

function useHasAny() {
  const instanceId = useScopeInstanceId();
  return useQuery(api.workflows.hasAny, instanceId ? { instanceId } : "skip");
}

function useWorkflow(engineWorkflowId: string | null) {
  const instanceId = useScopeInstanceId();
  const row = useQuery(
    api.workflows.getByEngineId,
    instanceId && engineWorkflowId !== null ? { instanceId, engineWorkflowId } : "skip"
  );
  return useMappedValue(row, toWorkflow);
}

function useCatalog() {
  const instanceId = useScopeInstanceId();
  const catalog = useQuery(api.workflowCatalog.get, instanceId ? { instanceId } : "skip");
  return useMappedValue(catalog, toWorkflowCatalog);
}

function useCreateRequest() {
  const createFromDefinition = useInstanceAction(api.workflowActions.createFromDefinition);
  return useCallback((definition: unknown) => createFromDefinition({ definition }), [createFromDefinition]);
}

function useUpdateRequest() {
  const updateFromDefinition = useInstanceAction(api.workflowActions.updateFromDefinition);
  return useCallback(
    (engineWorkflowId: string, definition: unknown, expectedRevision?: number) =>
      updateFromDefinition({ engineWorkflowId, definition, expectedRevision }),
    [updateFromDefinition]
  );
}

function useRemoveRequest() {
  const deleteByEngineId = useInstanceAction(api.workflowActions.deleteByEngineId);
  return useCallback((engineWorkflowId: string) => deleteByEngineId({ engineWorkflowId }), [deleteByEngineId]);
}

function useSetEnabledRequest() {
  const setEnabled = useInstanceAction(api.workflowActions.setEnabled);
  return useCallback(
    (engineWorkflowId: string, isEnabled: boolean) => setEnabled({ engineWorkflowId, isEnabled }),
    [setEnabled]
  );
}

function useTriggerRequest() {
  const trigger = useInstanceAction(api.workflowActions.trigger);
  return useCallback((run: WorkflowTrigger) => trigger(run), [trigger]);
}

function useViewerFactsRequest() {
  const listViewerFacts = useInstanceAction(api.viewerFacts.list);
  return useCallback(() => listViewerFacts({}), [listViewerFacts]);
}

function useReplayRequest() {
  const replay = useInstanceAction(api.workflowActions.replay);
  return useCallback((run: WorkflowReplay) => replay(run), [replay]);
}

function useCancelRunRequest() {
  const cancelRun = useInstanceAction(api.workflowActions.cancelRun);
  return useCallback((engineRunId: string) => cancelRun({ engineRunId }), [cancelRun]);
}

function useRun(engineRunId: string | null): Live<WorkflowRunDetail> {
  const instanceId = useScopeInstanceId();
  const detail = useQuery(
    api.workflowRuns.runWithSteps,
    instanceId && engineRunId !== null ? { instanceId, engineRunId } : "skip"
  );
  return useMappedValue(detail, toWorkflowRunDetail);
}

function useRuns(engineWorkflowId: string, limit: number) {
  const instanceId = useScopeInstanceId();
  const rows = useQuery(
    api.workflowRuns.listForWorkflow,
    instanceId ? { instanceId, workflowId: engineWorkflowId, limit } : "skip"
  );
  return useMappedList(rows, toRecordedWorkflowRun);
}

/** A run as the engine's run poll returns it. */
interface PolledWorkflowRun {
  id: string;
  workflowId: string;
  workflowName: string;
  status: WorkflowRun["status"];
  startedAt: Date;
  completedAt?: Date;
  triggeredBy?: string;
  error?: string;
  progress?: number;
}

export function toWorkflowRun(run: PolledWorkflowRun): WorkflowRun {
  return {
    id: run.id,
    workflowId: run.workflowId,
    workflowName: run.workflowName,
    status: run.status,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    triggeredBy: run.triggeredBy,
    error: run.error,
    progress: run.progress,
  };
}

/** How often the engine's runs are read while the tab is visible. */
const RUNS_POLL_INTERVAL_MS = 10_000;

function useRunsSubscription() {
  const listRuns = useInstanceAction(api.engineLive.workflowRuns);
  return useCallback(
    (onRun: (run: WorkflowRun) => void) => {
      const poll = () => {
        listRuns({})
          .then((runs) => {
            for (const run of runs) {
              onRun(toWorkflowRun(run as unknown as PolledWorkflowRun));
            }
          })
          .catch(() => {
            // A poll that fails is retried by the next tick; the engine being away shows in the connection state.
          });
      };
      return startVisibleInterval(poll, RUNS_POLL_INTERVAL_MS, $documentVisible);
    },
    [listRuns]
  );
}

function useNotRunning() {
  const instanceId = useScopeInstanceId();
  return useQuery(api.workflowHealth.listNotRunning, instanceId ? { instanceId } : "skip");
}

function useHealthResyncRequest() {
  const resync = useInstanceAction(api.workflowHealth.resync);
  return useCallback((trigger: WorkflowHealthResyncTrigger) => resync({ trigger }), [resync]);
}

function useGroups() {
  const instanceId = useScopeInstanceId();
  const rows = useQuery(api.workflowGroups.list, instanceId ? { instanceId } : "skip");
  return useMappedList(rows, toWorkflowGroup);
}

function useCreateGroupRequest() {
  const create = useInstanceAction(api.workflowGroupActions.create);
  return useCallback(async (group: WorkflowGroupText) => answeredGroup(await create(group)), [create]);
}

function useUpdateGroupRequest() {
  const update = useInstanceAction(api.workflowGroupActions.update);
  return useCallback(
    async (engineGroupId: string, group: WorkflowGroupText) => answeredGroup(await update({ engineGroupId, ...group })),
    [update]
  );
}

function useRemoveGroupRequest() {
  const remove = useInstanceAction(api.workflowGroupActions.remove);
  return useCallback((engineGroupId: string) => remove({ engineGroupId }), [remove]);
}

function useSetGroupEnabledRequest() {
  const setEnabled = useInstanceAction(api.workflowGroupActions.setEnabled);
  return useCallback(
    async (engineGroupId: string, enabled: boolean) => answeredGroup(await setEnabled({ engineGroupId, enabled })),
    [setEnabled]
  );
}

function useAddGroupMembersRequest() {
  const addMembers = useInstanceAction(api.workflowGroupActions.addMembers);
  return useCallback(
    async (engineGroupId: string, workflowIds: string[]) =>
      answeredGroup(await addMembers({ engineGroupId, workflowIds })),
    [addMembers]
  );
}

function useRemoveGroupMembersRequest() {
  const removeMembers = useInstanceAction(api.workflowGroupActions.removeMembers);
  return useCallback(
    async (engineGroupId: string, workflowIds: string[]) =>
      answeredGroup(await removeMembers({ engineGroupId, workflowIds })),
    [removeMembers]
  );
}

export const convexWorkflowsGateway: WorkflowsGateway = {
  useWorkflows,
  useHasAny,
  useWorkflow,
  useCatalog,
  useCreateRequest,
  useUpdateRequest,
  useRemoveRequest,
  useSetEnabledRequest,
  useTriggerRequest,
  useViewerFactsRequest,
  useReplayRequest,
  useCancelRunRequest,
  useRun,
  useRuns,
  useRunsSubscription,
  useNotRunning,
  useHealthResyncRequest,
  useGroups,
  useCreateGroupRequest,
  useUpdateGroupRequest,
  useRemoveGroupRequest,
  useSetGroupEnabledRequest,
  useAddGroupMembersRequest,
  useRemoveGroupMembersRequest,
};
