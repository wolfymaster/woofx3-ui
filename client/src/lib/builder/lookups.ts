import { parseDataShapeFields } from "@/lib/parse-config-fields";
import { removeStepFromTree, type StepNode, type WorkflowTree } from "@/lib/workflow-tree";
import type { BuilderCatalog, BuilderItem } from "./catalog";
import { addActionAt } from "./question";
import { itemOfAction, placeOf, referencesOf, stepLists } from "./tree-reading";

/**
 * Look-ups as answers.
 *
 * Something looked up is saved as an ordinary step just before the one that uses it, so
 * it is read again on every run. While exactly one step uses it, a person never sees that
 * step: they see "their points" in the words of the step that says it.
 */

/** One thing a look-up can find, such as "their points". */
export interface Findable {
  item: Extract<BuilderItem, { type: "action" }>;
  path: string;
  label: string;
}

/** Everything that can be looked up. What a module gave no plain name is left out, unless it is all there is. */
export function findables(catalog: BuilderCatalog): Findable[] {
  return catalog.items.flatMap((item) => {
    if (item.type !== "action" || item.kind !== "lookup") {
      return [];
    }
    const found = parseDataShapeFields(item.row.returns);
    const named = found.filter((field) => field.label !== undefined);
    return (named.length > 0 ? named : found.slice(0, 1)).map(({ path, label }) => ({
      item,
      path,
      label: label ?? item.label,
    }));
  });
}

/** Looks `findable` up just before `stepId`, with the reference to what it finds. */
export function lookUp(
  tree: WorkflowTree,
  stepId: string,
  { item, path }: Findable
): { tree: WorkflowTree; ref: string } {
  const added = addLookupFor(tree, stepId, item);
  return { tree: added.tree, ref: `\${${added.lookupId}.${path}}` };
}

/** Adds a look-up just before `stepId`, for that step to use what it finds. */
export function addLookupFor(
  tree: WorkflowTree,
  stepId: string,
  item: Extract<BuilderItem, { type: "action" }>
): { tree: WorkflowTree; lookupId: string } {
  if (item.kind !== "lookup") {
    throw new Error(`"${item.label}" does not look anything up`);
  }
  const added = addActionAt(tree, placeOf(tree, stepId), item);
  return { tree: added.tree, lookupId: added.stepId };
}

/**
 * The look-ups that show only in the words of another step, each with that step's id.
 * One that nothing uses, several steps use, or that has more to say than what it finds
 * (it is turned off, or runs only sometimes) stays a step of its own.
 */
export function foldedLookups(tree: WorkflowTree, catalog: BuilderCatalog): ReadonlyMap<string, string> {
  const lists = stepLists(tree.steps).map(({ steps }) => steps);
  const users = usersOf(lists.flat());
  const folded = new Map<string, string>();
  for (const steps of lists) {
    // From the end, so a look-up that only feeds another one follows it to the step both are for.
    for (let index = steps.length - 1; index >= 0; index--) {
      const step = steps[index];
      const [user, ...others] = users.get(step.id) ?? [];
      if (user === undefined || others.length > 0 || !isPlainLookup(step, catalog)) {
        continue;
      }
      const shownIn = folded.get(user) ?? user;
      const next = steps.slice(index + 1).find((later) => !folded.has(later.id));
      if (next?.id === shownIn) {
        folded.set(step.id, shownIn);
      }
    }
  }
  return folded;
}

/**
 * `after` without the look-ups its change left with no use. Only one that was out of sight
 * goes: a look-up that was a step of its own stays until a person removes it.
 */
export function dropUnusedLookups(before: WorkflowTree, after: WorkflowTree, catalog: BuilderCatalog): WorkflowTree {
  const hidden = [...foldedLookups(before, catalog).keys()];
  let tree = after;
  for (;;) {
    const steps = stepLists(tree.steps).flatMap((list) => list.steps);
    const users = usersOf(steps);
    const unused = hidden.find((id) => steps.some((step) => step.id === id) && !users.has(id));
    if (unused === undefined) {
      return tree;
    }
    tree = { ...tree, steps: removeStepFromTree(tree.steps, unused) };
  }
}

/**
 * The tree without a step. A condition leaves behind what happened when it was true: that
 * was the point of the alert before the condition was added.
 */
export function removeStep(tree: WorkflowTree, stepId: string, catalog: BuilderCatalog): WorkflowTree {
  placeOf(tree, stepId);
  return dropUnusedLookups(tree, { ...tree, steps: withoutStep(tree.steps, stepId) }, catalog);
}

function withoutStep(steps: StepNode[], stepId: string): StepNode[] {
  return steps.flatMap((step) => {
    if (step.type !== "condition") {
      return step.id === stepId ? [] : [step];
    }
    if (step.id === stepId) {
      return step.thenBranch;
    }
    const thenBranch = withoutStep(step.thenBranch, stepId);
    return [{ ...step, thenBranch, elseBranch: withoutStep(step.elseBranch, stepId) }];
  });
}

function isPlainLookup(step: StepNode, catalog: BuilderCatalog): boolean {
  if (step.type !== "action" || step.disabled || step.condition || (step.conditions?.length ?? 0) > 0) {
    return false;
  }
  return itemOfAction(step, catalog)?.kind === "lookup";
}

/** The steps that use what each step hands on, by the id of the step they use. */
function usersOf(steps: readonly StepNode[]): ReadonlyMap<string, readonly string[]> {
  const users = new Map<string, string[]>();
  for (const step of steps) {
    const own = step.type === "condition" ? { ...step, thenBranch: [], elseBranch: [] } : step;
    for (const source of new Set(referencesOf(own).map((reference) => reference.split(".")[0]))) {
      users.set(source, [...(users.get(source) ?? []), step.id]);
    }
  }
  return users;
}
