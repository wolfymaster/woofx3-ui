import { removeStepFromTree, type StepNode, type WorkflowTree } from "@/lib/workflow-tree";
import type { BuilderCatalog, BuilderItem } from "./catalog";
import { addAction } from "./question";
import { itemOfAction, placeOf, referencesOf, stepLists } from "./tree-reading";

/**
 * Look-ups as answers.
 *
 * Something looked up is saved as an ordinary step just before the one that uses it, so
 * it is read again on every run. While exactly one step uses it, a person never sees that
 * step: they see "their points" in the words of the step that says it.
 */

/** Adds a look-up just before `stepId`, for that step to use what it finds. */
export function addLookupFor(
  tree: WorkflowTree,
  stepId: string,
  item: Extract<BuilderItem, { type: "action" }>
): { tree: WorkflowTree; lookupId: string } {
  if (item.kind !== "lookup") {
    throw new Error(`"${item.label}" does not look anything up`);
  }
  const place = placeOf(tree, stepId);
  const next = addAction(tree, place, item);
  const list = stepLists(next.steps).find(({ path }) => samePath(path, place.path));
  const lookup = list?.steps[place.index];
  if (!lookup) {
    throw new Error(`the look-up for "${stepId}" was not added`);
  }
  return { tree: next, lookupId: lookup.id };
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

export function removeStep(tree: WorkflowTree, stepId: string, catalog: BuilderCatalog): WorkflowTree {
  placeOf(tree, stepId);
  return dropUnusedLookups(tree, { ...tree, steps: removeStepFromTree(tree.steps, stepId) }, catalog);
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

function samePath(a: ReturnType<typeof placeOf>["path"], b: ReturnType<typeof placeOf>["path"]): boolean {
  return a?.parentId === b?.parentId && a?.branch === b?.branch;
}
