import { parseDataShapeFields } from "@/lib/parse-config-fields";
import {
  DELAY_BOUNDS,
  type DurationBounds,
  type EventWaitConfig,
  formatGoDuration,
  isDelayWait,
  setWaitTimeoutEnabled,
  switchWaitType,
  TIMEOUT_BOUNDS,
} from "@/lib/wait-config";
import {
  aggregationFieldFor,
  isWaitable,
  numericPayloadFields,
  resolveWaitEvent,
  setWaitHowMany,
  thresholdProblem,
  type WaitHowMany,
  waitEventIncomplete,
  waitHowMany,
} from "@/lib/wait-event";
import {
  type ConditionNode,
  type StepNode,
  updateStepInTree,
  type WaitNode,
  type WorkflowTree,
} from "@/lib/workflow-tree";
import type { BuilderCatalog, BuilderItem } from "./catalog";
import { eventSettings, unansweredFilters } from "./event-settings";
import { freeStepId } from "./question";
import { stepOf } from "./settings";
import { type Place, withConditions } from "./tree-reading";

/**
 * A wait's own settings, by the id each goes by in its sentence. The event it waits for
 * has settings too, and no module can name one with an "@".
 */
export const WAIT_SETTINGS = {
  kind: "@kind",
  time: "@time",
  event: "@event",
  enough: "@enough",
  ifNot: "@ifNot",
} as const;

type TriggerItem = Extract<BuilderItem, { type: "trigger" }>;

/** The catalog with only what a wait can wait for, to walk the same categories as a trigger. */
export function waitCatalog(catalog: BuilderCatalog): BuilderCatalog {
  return {
    ...catalog,
    items: catalog.items.filter((item) => item.type === "trigger" && canEndWait(item, catalog)),
  };
}

/** A wait saves only the event's name, so the event has to lead back to the trigger it was picked as. */
function canEndWait({ row }: TriggerItem, catalog: BuilderCatalog): boolean {
  if (!isWaitable(row) || resolveWaitEvent(row.event, catalog.rows.triggers)?.choice.row !== row) {
    return false;
  }
  return !waitEventIncomplete(row.event) || eventSettings(row).nameField !== undefined;
}

export function waitForTime(tree: WorkflowTree, nodeId: string, durationMs: number): WorkflowTree {
  assertWithin(durationMs, DELAY_BOUNDS);
  return withWait(tree, nodeId, (node) => ({ ...node, wait: { type: "delay", durationMs } }));
}

/** Waits for the first time `item` happens. The time limit stays; what was about the old event goes. */
export function waitForEvent(
  tree: WorkflowTree,
  nodeId: string,
  item: TriggerItem,
  catalog: BuilderCatalog
): WorkflowTree {
  const { row } = item;
  if (!isWaitable(row) || !canEndWait(item, catalog)) {
    throw new Error(`a wait cannot wait for "${row.name}" (${row.id})`);
  }
  return withWait(tree, nodeId, (node) => {
    const { aggregation: _, ...wait } = asEventWait(node);
    return {
      ...node,
      wait: withConditions({ ...wait, type: "event", event: row.event }, unansweredFilters(row, "event")),
    };
  });
}

/** When a wait for something to happen has had enough. */
export interface Enough {
  how: WaitHowMany;
  /** The ways this event can be counted: only one that hands on a number can add up. */
  offered: WaitHowMany[];
  /** The numbers that can add up. */
  amounts: { field: string; label: string | undefined; path: string }[];
  /** The number being added up. */
  field?: string;
  /** How many times, or how much. Undefined for the first time. */
  target?: number;
  problem: string | null;
}

export function enoughOf(tree: WorkflowTree, nodeId: string, catalog: BuilderCatalog): Enough {
  const wait = eventWaitOf(tree, nodeId);
  const how = waitHowMany(wait);
  const amounts = numbersOf(wait, catalog).map(({ path, label }) => ({
    field: aggregationFieldFor(path),
    label,
    path,
  }));
  const offered: WaitHowMany[] = ["first", "count", ...(amounts.length > 0 ? (["sum"] as const) : [])];
  const { field, threshold } = wait.aggregation ?? {};
  return {
    how,
    offered: offered.includes(how) ? offered : [...offered, how],
    amounts,
    field,
    target: threshold,
    problem: threshold === undefined ? null : thresholdProblem(how, threshold),
  };
}

export function setEnough(
  tree: WorkflowTree,
  nodeId: string,
  { how, target, field }: { how: WaitHowMany; target?: number; field?: string },
  catalog: BuilderCatalog
): WorkflowTree {
  if (!enoughOf(tree, nodeId, catalog).offered.includes(how)) {
    throw new Error(`${nodeId} cannot wait for "${how}"`);
  }
  return withWait(tree, nodeId, (node) => {
    const saved = asEventWait(node);
    const wait = setWaitHowMany(saved, how, numbersOf(saved, catalog));
    if (!wait.aggregation) {
      return { ...node, wait };
    }
    const aggregation = {
      ...wait.aggregation,
      ...(target === undefined ? {} : { threshold: target }),
      ...(field === undefined ? {} : { field }),
    };
    return { ...node, wait: { ...wait, aggregation } };
  });
}

function numbersOf(wait: EventWaitConfig, catalog: BuilderCatalog) {
  return numericPayloadFields(
    parseDataShapeFields(resolveWaitEvent(wait.event, catalog.rows.triggers)?.choice.row.emits)
  );
}

/** What to do when it doesn't happen. */
export type IfNot =
  /** No time limit. */
  | "keepWaiting"
  | "stop"
  | "carryOn"
  /** What comes after the wait only happens if it did; something else happens if it didn't. */
  | "somethingElse";

export function ifNotOf(tree: WorkflowTree, nodeId: string): IfNot {
  const { timeout, onTimeout } = eventWaitOf(tree, nodeId);
  if (!timeout) {
    return "keepWaiting";
  }
  if (onTimeout !== "continue") {
    return "stop";
  }
  return splitAfter(tree, nodeId) ? "somethingElse" : "carryOn";
}

/**
 * The answers to choose between. While something is set to happen when it doesn't, that is
 * the only one: every other answer would leave those steps with no way to run.
 */
export function ifNotChoices(tree: WorkflowTree, nodeId: string): IfNot[] {
  const split = splitAfter(tree, nodeId);
  return split && split.elseBranch.length > 0 ? ["somethingElse"] : ["keepWaiting", "stop", "carryOn", "somethingElse"];
}

/** Without `timeoutMs`, a time limit that is there stays, and a new one starts at its usual length. */
export function setIfNot(tree: WorkflowTree, nodeId: string, choice: IfNot, timeoutMs?: number): WorkflowTree {
  if (!ifNotChoices(tree, nodeId).includes(choice)) {
    throw new Error(`${nodeId} cannot be set to "${choice}" while something happens when it doesn't`);
  }
  if (timeoutMs !== undefined) {
    assertWithin(timeoutMs, TIMEOUT_BOUNDS);
  }
  const next = withWait(tree, nodeId, (node) => {
    const { onTimeout: _, ...wait } = setWaitTimeoutEnabled(asEventWait(node), choice !== "keepWaiting");
    if (choice === "keepWaiting") {
      return { ...node, wait };
    }
    return {
      ...node,
      wait: {
        ...wait,
        ...(timeoutMs === undefined ? {} : { timeout: formatGoDuration(timeoutMs) }),
        onTimeout: choice === "stop" ? "fail" : "continue",
      },
    };
  });
  const split = splitAfter(next, nodeId);
  if (choice === "somethingElse") {
    return split ? next : splitOnWait(next, nodeId);
  }
  return split
    ? { ...next, steps: editAfter(next.steps, nodeId, ([, ...rest]) => [...split.thenBranch, ...rest]) }
    : next;
}

const happened = (waitId: string) => `\${${waitId}.satisfied}`;

/** Where what happens instead goes. Undefined unless the wait is set to do something else. */
export function placeIfNot(tree: WorkflowTree, nodeId: string): Place | undefined {
  const split = splitAfter(tree, nodeId);
  return split && { path: { parentId: split.id, branch: "elseBranch" }, index: split.elseBranch.length };
}

/** Puts everything after the wait under a condition on whether it happened. */
function splitOnWait(tree: WorkflowTree, waitId: string): WorkflowTree {
  const id = freeStepId(tree, "Condition");
  const conditions = [{ field: happened(waitId), operator: "eq" as const, value: true }];
  return {
    ...tree,
    steps: editAfter(tree.steps, waitId, (after) => [
      { type: "condition", id, conditions, thenBranch: after, elseBranch: [] },
    ]),
  };
}

/** The condition right after a wait that asks only whether it happened. */
function splitAfter(tree: WorkflowTree, waitId: string): ConditionNode | undefined {
  let next: StepNode | undefined;
  editAfter(tree.steps, waitId, (after) => {
    next = after[0];
    return after;
  });
  if (next?.type !== "condition" || next.condition || next.disabled || next.conditions.length !== 1) {
    return undefined;
  }
  const [{ field, operator, value }] = next.conditions;
  return field === happened(waitId) && operator === "eq" && value === true ? next : undefined;
}

/** The steps with those after `id`, in the same list, replaced. */
function editAfter(steps: StepNode[], id: string, edit: (after: StepNode[]) => StepNode[]): StepNode[] {
  const at = steps.findIndex((step) => step.id === id);
  if (at >= 0) {
    return [...steps.slice(0, at + 1), ...edit(steps.slice(at + 1))];
  }
  return steps.map((step) =>
    step.type === "condition"
      ? { ...step, thenBranch: editAfter(step.thenBranch, id, edit), elseBranch: editAfter(step.elseBranch, id, edit) }
      : step
  );
}

function withWait(tree: WorkflowTree, nodeId: string, change: (node: WaitNode) => WaitNode): WorkflowTree {
  const next = change(waitOf(tree, nodeId));
  return { ...tree, steps: updateStepInTree(tree.steps, nodeId, () => next) };
}

function waitOf(tree: WorkflowTree, nodeId: string): WaitNode {
  const step = stepOf(tree, nodeId);
  if (step.type !== "wait") {
    throw new Error(`${nodeId} is not a wait`);
  }
  return step;
}

/** A wait for a set time starts over as a wait for nothing yet. */
function asEventWait({ wait }: WaitNode): EventWaitConfig {
  return isDelayWait(wait) ? (switchWaitType(wait, "event") as EventWaitConfig) : wait;
}

function eventWaitOf(tree: WorkflowTree, nodeId: string): EventWaitConfig {
  const { wait } = waitOf(tree, nodeId);
  if (isDelayWait(wait)) {
    throw new Error(`${nodeId} waits for a set time`);
  }
  return wait;
}

function assertWithin(durationMs: number, { minMs, maxMs = Number.POSITIVE_INFINITY }: DurationBounds): void {
  if (!Number.isInteger(durationMs) || durationMs < minMs || durationMs > maxMs) {
    throw new Error(`a wait cannot last ${durationMs}ms`);
  }
}
