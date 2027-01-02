import type { ConditionNode, StepNode, WorkflowTree } from "@/lib/workflow-tree";
import type { BuilderCatalog } from "./catalog";
import { foldedLookups, removeStep } from "./lookups";
import {
  addAnotherCondition,
  addCondition,
  addWait,
  type ConditionFit,
  conditionFits,
  wrapInCondition,
} from "./question";
import { answered, openFit, openPlace, openReplacement, removedFrom, type Session } from "./session";
import { stepOf } from "./settings";
import { type Place, placeOf, samePath, stepLists } from "./tree-reading";

/**
 * What can be done to an alert besides answering its questions. Each is offered with where
 * it leads, so a screen only lists them.
 */

export interface Change {
  id: string;
  label: string;
  note?: string;
  /** A Lucide icon name. */
  icon: string;
  next: Session;
}

const END_OF = ({ steps }: WorkflowTree): Place => ({ path: null, index: steps.length });

/** What is offered at a stop once nothing is missing: mostly what can be added. */
export function finishedChanges(session: Session, nodeId: string, catalog: BuilderCatalog): Change[] {
  return session.takesOneStep ? stopChanges(session, nodeId, catalog) : additions(session);
}

/** What can be added once nothing is missing. */
export function additions(session: Session): Change[] {
  const tree = treeOf(session);
  const conditions = allSteps(tree).filter((step): step is ConditionNode => step.type === "condition");
  const last = conditions.at(-1);
  const end: Change = {
    id: "more",
    label: "Do one more thing",
    icon: "plus",
    next: openPlace(session, tree, END_OF(tree)),
  };
  if (!last) {
    const wrapped = wrapInCondition(tree);
    return [
      end,
      {
        id: "sometimes",
        label: "Only do this sometimes",
        icon: "split",
        next: answered(session, wrapped, firstId(wrapped)),
      },
    ];
  }
  const branch = (name: "thenBranch" | "elseBranch") =>
    openPlace(session, tree, { path: { parentId: last.id, branch: name }, index: last[name].length });
  return [
    { ...end, note: "When it's true", next: branch("thenBranch") },
    {
      id: "otherwise",
      label: "Otherwise…",
      note: last.elseBranch.length > 0 ? "One more thing when it isn't" : "When it isn't",
      icon: "split",
      next: branch("elseBranch"),
    },
    { id: "condition", label: "Another condition", icon: "git-branch-plus", next: openFit(session, last.id) },
    {
      id: "after",
      label: "After that, either way",
      note: "Whatever the answer was",
      icon: "merge",
      next: openPlace(session, tree, END_OF(tree)),
    },
  ];
}

/** What can come first where a step is picked: something that is not a thing to do. */
export function preparations(session: Session, place: Place): Change[] {
  if (session.takesOneStep) {
    return [];
  }
  const tree = treeOf(session);
  const added = (next: WorkflowTree) => answered(session, next, stepAt(next, place).id);
  return [
    { id: "wait", label: "Wait first", icon: "hourglass", next: added(addWait(tree, place)) },
    { id: "only-if", label: "Only if…", icon: "split", next: added(addCondition(tree, place)) },
  ];
}

const FITS: Record<ConditionFit, Omit<Change, "id" | "next">> = {
  all: { label: "Both must be true", note: "This, and something else", icon: "plus" },
  any: { label: "Either one is enough", note: "This, or something else", icon: "split" },
  otherwise: { label: "Try it when the first isn't true", note: "Otherwise, check something else", icon: "git-branch" },
  separate: { label: "Check it separately", note: "Every time, whatever the first answer was", icon: "merge" },
};

/** The ways another condition can join the one at `nodeId`. */
export function fits(session: Session, nodeId: string): Change[] {
  const tree = treeOf(session);
  const node = stepOf(tree, nodeId);
  if (node.type !== "condition") {
    throw new Error(`${nodeId} is not a condition`);
  }
  return conditionFits(node).map((fit) => ({
    id: fit,
    ...FITS[fit],
    next: answered(session, addAnotherCondition(tree, node, fit), nodeId),
  }));
}

/** What can be done to the stop at `nodeId`. */
export function stopChanges(session: Session, nodeId: string, catalog: BuilderCatalog): Change[] {
  const tree = treeOf(session);
  if (session.takesOneStep) {
    const place = { path: null, index: 0 };
    return nodeId === tree.trigger.id ? [] : [swap(session, { ...place, stepId: nodeId })];
  }
  if (nodeId === tree.trigger.id) {
    const after = addAfter(session, { path: null, index: 0 });
    return session.startIsFixed
      ? [after]
      : [
          { id: "replace", label: "Start with something else", icon: "replace", next: openReplacement(session, null) },
          after,
        ];
  }
  const step = stepOf(tree, nodeId);
  const place = placeOf(tree, nodeId);
  const after = addAfter(session, { ...place, index: place.index + 1 });
  if (step.type !== "action" && step.type !== "condition" && step.type !== "wait") {
    return [after];
  }
  const moves = ([-1, 1] as const).flatMap((by): Change[] => {
    const moved = moveStep(tree, nodeId, by, catalog);
    return moved
      ? [
          {
            id: by < 0 ? "earlier" : "later",
            label: by < 0 ? "Move it earlier" : "Move it later",
            icon: by < 0 ? "arrow-left" : "arrow-right",
            next: answered(session, moved, nodeId),
          },
        ]
      : [];
  });
  const isCondition = step.type === "condition";
  return [
    ...(step.type === "action" ? [swap(session, { ...place, stepId: nodeId })] : []),
    ...(isCondition
      ? [{ id: "condition", label: "Another condition", icon: "git-branch-plus", next: openFit(session, nodeId) }]
      : []),
    after,
    ...moves,
    {
      id: "remove",
      label: isCondition ? "Remove this condition" : "Remove this",
      ...(isCondition ? { note: noteOnRemoving(step) } : {}),
      icon: "trash-2",
      next: removedFrom(session, removeStep(tree, nodeId, catalog)),
    },
  ];
}

function swap(session: Session, step: Place & { stepId: string }): Change {
  return {
    id: "replace",
    label: "Do something else instead",
    icon: "replace",
    next: openReplacement(session, step),
  };
}

function noteOnRemoving({ elseBranch }: ConditionNode): string {
  return elseBranch.length > 0 ? "What happens otherwise goes too" : "What it leads to stays";
}

function addAfter(session: Session, place: Place): Change {
  return {
    id: "add-after",
    label: "Add something after this",
    icon: "plus",
    next: openPlace(session, treeOf(session), place),
  };
}

/**
 * The tree with a step moved past the next one a person sees in its list, or undefined at
 * the end of it. What is looked up for a step moves with it.
 */
export function moveStep(
  tree: WorkflowTree,
  stepId: string,
  by: 1 | -1,
  catalog: BuilderCatalog
): WorkflowTree | undefined {
  const { path } = placeOf(tree, stepId);
  const list = stepLists(tree.steps).find((candidate) => samePath(candidate.path, path))?.steps ?? [];
  const folded = foldedLookups(tree, catalog);
  const groups: StepNode[][] = [];
  let group: StepNode[] = [];
  for (const step of list) {
    group.push(step);
    if (!folded.has(step.id)) {
      groups.push(group);
      group = [];
    }
  }
  const at = groups.findIndex((steps) => steps.at(-1)?.id === stepId);
  const other = groups[at + by];
  if (at < 0 || !other) {
    return undefined;
  }
  const moved = groups
    .with(at, other)
    .with(at + by, groups[at])
    .flat();
  return { ...tree, steps: withList(tree.steps, path, moved) };
}

function withList(steps: StepNode[], path: Place["path"], list: StepNode[]): StepNode[] {
  if (path === null) {
    return list;
  }
  return steps.map((step) => {
    if (step.type !== "condition") {
      return step;
    }
    if (step.id === path.parentId) {
      return { ...step, [path.branch]: list };
    }
    return {
      ...step,
      thenBranch: withList(step.thenBranch, path, list),
      elseBranch: withList(step.elseBranch, path, list),
    };
  });
}

function stepAt(tree: WorkflowTree, { path, index }: Place): StepNode {
  const step = stepLists(tree.steps).find((list) => samePath(list.path, path))?.steps[index];
  if (!step) {
    throw new Error(`there is no step at ${path?.parentId ?? "the top"} ${index}`);
  }
  return step;
}

const firstId = (tree: WorkflowTree) => stepAt(tree, { path: null, index: 0 }).id;

const allSteps = (tree: WorkflowTree) => stepLists(tree.steps).flatMap(({ steps }) => steps);

function treeOf({ tree }: Session): WorkflowTree {
  if (tree === null) {
    throw new Error("nothing starts this alert yet");
  }
  return tree;
}
