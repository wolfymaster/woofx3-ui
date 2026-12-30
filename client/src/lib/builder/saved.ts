import type { WorkflowDefinition } from "@woofx3/api";
import { definitionToTree, type TreeShapeProblem, type WorkflowTree } from "@/lib/workflow-tree";

export type OpenedAutomation =
  | { editable: true; tree: WorkflowTree }
  /** Shown but not changed here, with why, for a person to read. */
  | { editable: false; reason: string };

/**
 * Opens a saved automation for the builder. One that opens to be changed saves back as it
 * was, apart from what a person changes: `definitionToTree` refuses anything it could not
 * write back, including fields only a newer engine knows.
 */
export function openSaved(saved: WorkflowDefinition): OpenedAutomation {
  const read = definitionToTree(saved);
  if (!read.editable) {
    return { editable: false, reason: REASONS[read.problem.kind] };
  }
  if ((read.tree.trigger.triggerType ?? "event") !== "event") {
    return { editable: false, reason: "It starts at set times instead of when something happens." };
  }
  return read;
}

const SIDE_BY_SIDE = "Some of its steps run side by side instead of one after another.";
const SHARED = "One of its steps is shared by more than one part of it.";
const DAMAGED = "It was saved in a way that can't be read.";

const REASONS: Record<TreeShapeProblem["kind"], string> = {
  "joined-step": SHARED,
  "shared-branch-step": SHARED,
  "unsequenced-step": SIDE_BY_SIDE,
  "branch-cycle": DAMAGED,
  "dependency-cycle": DAMAGED,
  "duplicate-task-id": DAMAGED,
  "unknown-task-reference": DAMAGED,
  malformed: DAMAGED,
};
