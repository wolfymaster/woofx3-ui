import { escapeDollarKeys, unescapeDollarKeys } from "@shared/dollar-keys";
import type { WorkflowDefinition } from "@woofx3/api";
import type { WorkflowSaveOutcome } from "@/engine/types";
import { actionErrorMessage } from "@/lib/action-error";
import { storedExpressionProblem } from "@/lib/variable-display";
import { isDelayWait } from "@/lib/wait-config";
import { countActionSteps, type StepNode, treeToDefinition, type WorkflowTree } from "@/lib/workflow-tree";
import type { BuilderCatalog } from "./catalog";
import { nextQuestion } from "./question";
import { type OpenedAutomation, openSaved } from "./saved";
import { stepLists } from "./tree-reading";

/** What an alert is saved under. */
export interface AlertWords {
  name: string;
  /** The same as `name` while that is what the alert says, rather than what a person called it. */
  description?: string;
}

/** An alert as the engine has it. */
export interface StoredAlert extends AlertWords {
  engineWorkflowId: string;
  tree: WorkflowTree;
  /** The revision `tree` was read at; absent on an engine that doesn't count them. */
  revision?: number;
}

/** How far along an alert is: `draft` can be kept switched off, `finished` can also run. */
export type Readiness = "started" | "draft" | "finished";

/**
 * The engine keeps an alert whose settings are not all answered, but none without a step, or
 * with a condition or a wait that doesn't say what it is about.
 */
export function readinessOf(tree: WorkflowTree | null, catalog: BuilderCatalog): Readiness {
  if (tree === null || countActionSteps(tree.steps) === 0) {
    return "started";
  }
  if (nextQuestion(tree, catalog).ask === "more") {
    return "finished";
  }
  const steps = stepLists(tree.steps).flatMap((list) => list.steps);
  return tree.trigger.conditions.some(isUnsaid) || steps.some(isStepUnsaid) ? "started" : "draft";
}

const isUnsaid = ({ field }: { field: string }) => field.trim() === "";

function isStepUnsaid(step: StepNode): boolean {
  if (step.type === "condition") {
    return step.conditions.some(isUnsaid);
  }
  if (step.type === "wait" && !isDelayWait(step.wait)) {
    return step.wait.event.trim() === "" || (step.wait.conditions ?? []).some(isUnsaid);
  }
  return false;
}

/** Why an alert can't be saved, and the stop to put right when one is known. */
export interface SaveProblem {
  text: string;
  nodeId: string | null;
}

export type SaveOutcome =
  | { kind: "saved"; stored: StoredAlert; isCreated: boolean }
  /** Someone else saved it since it was read. Nothing of theirs was replaced. */
  | { kind: "conflict"; theirs: OpenedAutomation; revision: number | undefined }
  | { kind: "failed"; problem: SaveProblem };

export interface SaveRequests {
  /** Takes a `$`-escaped definition and resolves once the engine has the alert. */
  create: (definition: unknown) => Promise<{ engineWorkflowId: string }>;
  /** Takes a `$`-escaped definition and the revision it was made from. */
  update: (engineWorkflowId: string, definition: unknown, revision: number | undefined) => Promise<WorkflowSaveOutcome>;
}

/** Saves an alert. A new one is stored switched off. */
export async function saveAlert(
  tree: WorkflowTree,
  words: AlertWords,
  stored: Pick<StoredAlert, "engineWorkflowId" | "revision"> | null,
  { create, update }: SaveRequests
): Promise<SaveOutcome> {
  const unusable = expressionProblem(tree);
  if (unusable) {
    return { kind: "failed", problem: unusable };
  }
  const { id: _unset, ...definition } = { ...treeToDefinition(tree), ...words };
  try {
    if (stored === null) {
      const { engineWorkflowId } = await create(escapeDollarKeys(definition));
      return { kind: "saved", stored: { engineWorkflowId, ...words, tree }, isCreated: true };
    }
    const { engineWorkflowId } = stored;
    const outcome = await update(
      engineWorkflowId,
      escapeDollarKeys({ ...definition, id: engineWorkflowId }),
      stored.revision
    );
    if (outcome.conflict) {
      const theirs = openSaved(unescapeDollarKeys(outcome.definition) as WorkflowDefinition);
      return { kind: "conflict", theirs, revision: outcome.revision };
    }
    return {
      kind: "saved",
      stored: { engineWorkflowId, ...words, tree, revision: outcome.revision },
      isCreated: false,
    };
  } catch (error) {
    return { kind: "failed", problem: refusal(actionErrorMessage(error), definition.tasks, tree) };
  }
}

/** The first stop with a calculation in it that can't work. */
function expressionProblem({ trigger, steps }: WorkflowTree): SaveProblem | null {
  const stops = [trigger, ...stepLists(steps).flatMap((list) => list.steps)];
  for (const stop of stops) {
    const own = stop.type === "condition" ? stop.conditions : stop;
    const text = storedExpressionProblem(own);
    if (text !== null) {
      return { text, nodeId: stop.id };
    }
  }
  return null;
}

/** One of the engine's reasons: where it is, and what is wrong there. */
const REASON = /^(?:tasks\[(\d+)\]|(trigger))[^:]*: ([^;]+)/;

/**
 * What to say about a save that failed. The engine writes a refusal as "path: reason", with
 * a step's path starting `tasks[2]`; must match validateWorkflowDefinition in the engine's
 * api/src/workflow/validate-definition.ts.
 */
function refusal(text: string, tasks: WorkflowDefinition["tasks"], tree: WorkflowTree): SaveProblem {
  const [, index, isTrigger, reason] = text.match(REASON) ?? [];
  const nodeId = isTrigger ? tree.trigger.id : tasks[Number(index)]?.id;
  const isStop =
    nodeId === tree.trigger.id || stepLists(tree.steps).some(({ steps }) => steps.some(({ id }) => id === nodeId));
  return { text: reason ? `This can't be saved: ${reason}` : text, nodeId: isStop && nodeId ? nodeId : null };
}

/**
 * The words to save an alert under: what it says, so lists elsewhere stay right as it changes,
 * unless a person named it. A stored name can't be told apart by saying the stored alert again:
 * a counter or a reward in it may have another name by now.
 */
export function wordsFor(said: string, stored: AlertWords | null): AlertWords {
  return stored !== null && stored.name !== stored.description
    ? { name: stored.name, description: stored.description }
    : { name: said, description: said };
}
