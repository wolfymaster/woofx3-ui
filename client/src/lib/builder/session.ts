import type { ConditionConfig } from "@woofx3/api";
import type { ConfigField } from "@woofx3/api/ui-schema";
import type { Shelf, ShelfId } from "@woofx3/placement";
import { findStepInTree, type WorkflowTree } from "@/lib/workflow-tree";
import {
  type Answers,
  answersAt,
  type BuilderCatalog,
  type BuilderItem,
  type BuilderModule,
  itemsWithin,
} from "./catalog";
import { removeStep } from "./lookups";
import { addActionAt, nextQuestion, startWith } from "./question";
import { type Detail, detailsBefore } from "./scope";
import type { Opening } from "./sentence";
import { answerSetting, type Setting, settingsOf, stepOf } from "./settings";
import type { Place } from "./tree-reading";
import { WAIT_SETTINGS, waitCatalog, waitForEvent } from "./waits";

/**
 * Where a person is in the builder. Only `tree` is ever saved. The rest is which question
 * is on screen, and the way back from it.
 */
export interface Session {
  /** Null until something is chosen to start it. */
  tree: WorkflowTree | null;
  cursor: Cursor;
  /** Newest last. "Back" returns to these, so it also undoes what the last answer changed. */
  past: readonly Moment[];
  /** An action chosen before anything starts it. It goes in as soon as a trigger is picked. */
  thenDo?: Choice;
  /** What starts it belongs to something else, such as a saved thing that always starts the same way. */
  startIsFixed?: boolean;
  /** It runs one action and nothing else, so nothing is offered to go with that action. */
  takesOneStep?: boolean;
}

type Moment = Pick<Session, "tree" | "cursor">;

/** A trigger or an action chosen before the builder opens, by its catalog reference, with the settings already known. */
export interface Choice {
  ref: string;
  settings: Readonly<Record<string, unknown>>;
}

/** What a new automation begins with when another page opens the builder. */
export type Beginning = { trigger: Choice } | { action: Choice };

/** What is being picked from the shelves, and where it goes. */
export type Target =
  | { pick: "trigger" }
  /** `replaces` is the step whose place it takes. */
  | { pick: "action"; place: Place; replaces?: string }
  | { pick: "wait"; nodeId: string };

export type Cursor =
  /**
   * Whatever the tree still needs. `nodeId` is the stop that was worked on last, and
   * `removed` says that getting here took a stop away.
   */
  | { at: "next"; nodeId?: string; removed?: true }
  /** On the shelves. */
  | { at: "browse"; target: Target; shelf: ShelfId | null; module: BuilderModule | null }
  /** Looking at one stop. */
  | { at: "stop"; nodeId: string }
  /** At one of a stop's settings, by the id its words in the sentence have. */
  | { at: "setting"; nodeId: string; fieldId: string }
  /** Choosing how another condition joins the one at `nodeId`. */
  | { at: "fit"; nodeId: string }
  /** Choosing what one of a condition's checks looks at. */
  | { at: "subject"; nodeId: string; index: number };

/** The question on screen. */
export type Asked = { title: string } /** `app` is the one whose part of the shelves this is. */ & (
  | { ask: "pick"; target: Target; answers: Answers; app: BuilderModule | null; phrase?: string }
  /** One setting of the trigger, of an action, or of what a wait waits for. */
  | { ask: "setting"; nodeId: string; setting: Setting }
  /** What a check looks at. */
  | { ask: "subject"; nodeId: string; index: number }
  /** What a check compares it with. */
  | { ask: "compare"; nodeId: string; index: number; check: ConditionConfig; detail: Detail }
  | { ask: "waitFor" | "waitTime" | "waitEnough" | "waitIfNot"; nodeId: string }
  /** How another condition joins the one at `nodeId`. */
  | { ask: "fit"; nodeId: string }
  /** Nothing in particular: the settings of one stop are laid out to change. */
  | { ask: "stop"; nodeId: string; isFinished: boolean }
);

export type Picking = Extract<Asked, { ask: "pick" }>;

/** `startOn` is the shelf a new automation starts looking for its trigger on. */
export function startSession(tree: WorkflowTree | null, startOn?: ShelfId): Session {
  const start: Moment = { tree, cursor: { at: "next" } };
  if (startOn === undefined) {
    return { ...start, past: [] };
  }
  return { tree, cursor: { at: "browse", target: { pick: "trigger" }, shelf: startOn, module: null }, past: [start] };
}

export function beginningRef(beginning: Beginning): string {
  return "trigger" in beginning ? beginning.trigger.ref : beginning.action.ref;
}

/** The steps of something whose start is its own. Opening `at` the start is for one that still has to be filled in. */
export function startFixed(tree: WorkflowTree, at: "start" | "next"): Session {
  const session: Session = { ...startSession(tree), startIsFixed: true };
  return at === "start" ? { ...session, cursor: { at: "stop", nodeId: tree.trigger.id } } : session;
}

/** The one action of something that runs no more than that. Its settings are asked like any other's. */
export function startOneStep(tree: WorkflowTree): Session {
  return { ...startFixed(tree, "next"), takesOneStep: true };
}

/** A new automation that begins with something chosen elsewhere. What is no longer installed is left out. */
export function beginWith(beginning: Beginning, catalog: BuilderCatalog): Session {
  const start = startSession(null);
  if ("action" in beginning) {
    return { ...start, thenDo: beginning.action };
  }
  const { ref, settings } = beginning.trigger;
  const item = catalog.items.find((candidate) => candidate.type === "trigger" && candidate.row.canonicalRef === ref);
  if (item?.type !== "trigger") {
    return start;
  }
  const tree = startWith(null, item);
  return { ...start, tree: withSettings(tree, tree.trigger.id, settings, catalog) };
}

/** Leaves out settings that are no longer declared, as after an update, so that what replaced them is asked. */
function withSettings(
  tree: WorkflowTree,
  nodeId: string,
  settings: Choice["settings"],
  catalog: BuilderCatalog
): WorkflowTree {
  return Object.entries(settings).reduce((next, [fieldId, value]) => {
    const isDeclared = settingsOf(next, nodeId, catalog).some(({ field }) => field.id === fieldId);
    return isDeclared ? answerSetting(next, nodeId, fieldId, { value }, catalog) : next;
  }, tree);
}

/** Adds the action that was waiting for a trigger. Settings it still needs are asked for like any other's. */
function withWaiting(tree: WorkflowTree, { ref, settings }: Choice, catalog: BuilderCatalog): WorkflowTree {
  const item = catalog.items.find((candidate) => candidate.type === "action" && candidate.row.canonicalRef === ref);
  if (item?.type !== "action") {
    return tree;
  }
  const added = addActionAt(tree, { path: null, index: 0 }, item);
  return withSettings(added.tree, added.stepId, settings, catalog);
}

export function askedOf({ tree, cursor, startIsFixed, takesOneStep }: Session, catalog: BuilderCatalog): Asked {
  if (cursor.at === "browse") {
    return pickQuestion(cursor.target, cursor.shelf, cursor.module, catalog);
  }
  if (tree === null) {
    return pickQuestion({ pick: "trigger" }, null, null, catalog);
  }
  switch (cursor.at) {
    case "stop": {
      const title =
        startIsFixed && cursor.nodeId === tree.trigger.id ? "What starts it?" : "What do you want to change?";
      return { ask: "stop", nodeId: cursor.nodeId, isFinished: false, title };
    }
    case "setting":
      return settingQuestion(tree, cursor.nodeId, cursor.fieldId, catalog);
    case "fit":
      return { ask: "fit", nodeId: cursor.nodeId, title: "How does the new condition fit in?" };
    case "subject":
      return { ask: "subject", nodeId: cursor.nodeId, index: cursor.index, title: "Only if what?" };
  }
  const question = nextQuestion(tree, catalog);
  switch (question.ask) {
    case "trigger":
      return pickQuestion({ pick: "trigger" }, null, null, catalog);
    case "step":
      return pickQuestion({ pick: "action", place: question.place }, null, null, catalog);
    case "waitFor":
      return settingQuestion(tree, question.nodeId, WAIT_SETTINGS.kind, catalog);
    case "check":
      return checkQuestion(tree, question.nodeId, question.index, catalog);
    case "setting":
      return settingQuestion(tree, question.nodeId, question.fieldId, catalog);
    case "more": {
      const first = takesOneStep ? tree.steps[0].id : tree.trigger.id;
      const nodeId = cursor.nodeId !== undefined && hasNode(tree, cursor.nodeId) ? cursor.nodeId : first;
      const title = takesOneStep ? "Want to change anything?" : "Want to add anything?";
      return { ask: "stop", nodeId, isFinished: true, title };
    }
  }
}

const WAIT_QUESTIONS: Readonly<Record<string, Pick<Extract<Asked, { ask: `wait${string}` }>, "ask" | "title">>> = {
  [WAIT_SETTINGS.kind]: { ask: "waitFor", title: "Wait for what?" },
  [WAIT_SETTINGS.time]: { ask: "waitTime", title: "Wait how long?" },
  [WAIT_SETTINGS.enough]: { ask: "waitEnough", title: "When is that enough?" },
  [WAIT_SETTINGS.ifNot]: { ask: "waitIfNot", title: "What if it doesn't happen?" },
};

function settingQuestion(tree: WorkflowTree, nodeId: string, fieldId: string, catalog: BuilderCatalog): Asked {
  if (fieldId === WAIT_SETTINGS.event) {
    return pickQuestion({ pick: "wait", nodeId }, null, null, catalog);
  }
  const wait = WAIT_QUESTIONS[fieldId];
  if (wait) {
    return { ...wait, nodeId };
  }
  if (nodeId !== tree.trigger.id && stepOf(tree, nodeId).type === "condition") {
    return checkQuestion(tree, nodeId, Number(fieldId), catalog);
  }
  const setting = settingsOf(tree, nodeId, catalog).find((candidate) => candidate.field.id === fieldId);
  if (!setting) {
    throw new Error(`${nodeId} has no setting "${fieldId}"`);
  }
  const title = setting.field.type === "layout" ? "What should it look like?" : setting.field.label;
  return { ask: "setting", nodeId, setting, title };
}

function checkQuestion(tree: WorkflowTree, nodeId: string, index: number, catalog: BuilderCatalog): Asked {
  const step = stepOf(tree, nodeId);
  const check = step.type === "condition" ? step.conditions[index] : undefined;
  if (!check) {
    throw new Error(`${nodeId} has no check ${index}`);
  }
  // One written by hand, or about something that is gone, can only be started over.
  const detail = detailsBefore(tree, nodeId, catalog).find((candidate) => candidate.ref === check.field);
  return detail
    ? { ask: "compare", nodeId, index, check, detail, title: `Only if ${detail.label}…` }
    : { ask: "subject", nodeId, index, title: "Only if what?" };
}

function hasNode(tree: WorkflowTree, nodeId: string): boolean {
  return nodeId === tree.trigger.id || findStepInTree(tree.steps, nodeId) !== undefined;
}

const ROOT_QUESTION: Record<Target["pick"], string> = {
  trigger: "What starts it?",
  action: "What should happen?",
  wait: "Wait until what happens?",
};
/** Asked once it is known where to look. */
const ITEM_QUESTION: Record<Target["pick"], string> = {
  trigger: "What happens?",
  action: "What should it do?",
  wait: "What happens?",
};

/** A wait ends with the same things that start an alert. */
const PICKED_KIND = { trigger: "trigger", action: "action", wait: "trigger" } as const;

function offeredTo({ pick }: Target, catalog: BuilderCatalog): BuilderCatalog {
  return pick === "wait" ? waitCatalog(catalog) : catalog;
}

function pickQuestion(
  target: Target,
  shelf: ShelfId | null,
  module: BuilderModule | null,
  catalog: BuilderCatalog
): Asked {
  const position = { kind: PICKED_KIND[target.pick], shelf, module: module?.id ?? null };
  const answers = answersAt(offeredTo(target, catalog), position);
  const phrase = catalog.shelves.find(({ id }) => id === shelf)?.phrase;
  return {
    ask: "pick",
    target,
    title: shelf === null ? ROOT_QUESTION[target.pick] : questionFor(answers, target),
    answers,
    app: module,
    ...(phrase ? { phrase } : {}),
  };
}

function questionFor({ shelves, sections }: Answers, { pick }: Target): string {
  if (shelves.length > 0) {
    return "What is it about?";
  }
  return sections.length > 0 ? ITEM_QUESTION[pick] : "Which app?";
}

/**
 * Where the answer being picked will go, for the sentence and the line. Null when no stop is being added:
 * one that is being replaced stays until its replacement is picked.
 */
export function openingOf(asked: Asked): Opening | null {
  if (asked.ask !== "pick" || asked.target.pick === "wait") {
    return null;
  }
  const { target, phrase } = asked;
  if (target.pick === "action" && target.replaces !== undefined) {
    return null;
  }
  return {
    kind: target.pick,
    place: target.pick === "action" ? target.place : null,
    ...(phrase ? { phrase } : {}),
  };
}

export function openShelf(session: Session, asked: Picking, { id }: Shelf): Session {
  return browse(session, asked, (at) => ({ ...at, shelf: id }));
}

export function openModule(session: Session, asked: Picking, module: BuilderModule): Session {
  return browse(session, asked, (at) => ({ ...at, module }));
}

type Browsing = Extract<Cursor, { at: "browse" }>;

function browse(session: Session, asked: Picking, move: (at: Browsing) => Browsing): Session {
  const { cursor } = session;
  const at: Browsing =
    cursor.at === "browse" ? cursor : { at: "browse", target: asked.target, shelf: null, module: null };
  return goTo(session, { tree: session.tree, cursor: move(at) });
}

/**
 * `isWorthAsking` picks out a setting to ask about at once although it has a default, such
 * as which alert box to use when there are several.
 */
export function pickItem(
  session: Session,
  { target }: Picking,
  item: BuilderItem,
  catalog: BuilderCatalog,
  isWorthAsking: (field: ConfigField) => boolean = () => false
): Session {
  const { tree } = session;
  if (target.pick === "trigger" && item.type === "trigger") {
    const started = startWith(tree, item);
    const next = tree === null && session.thenDo ? withWaiting(started, session.thenDo, catalog) : started;
    return answered(session, next, next.trigger.id);
  }
  if (target.pick === "wait" && item.type === "trigger" && tree) {
    return answered(session, waitForEvent(tree, target.nodeId, item, catalog), target.nodeId);
  }
  if (target.pick === "action" && item.type === "action" && tree) {
    const { tree: next, stepId } = withAction(tree, target, item, catalog);
    const asked = settingsOf(next, stepId, catalog).find(({ field }) => isWorthAsking(field));
    return asked
      ? goTo(session, { tree: next, cursor: { at: "setting", nodeId: stepId, fieldId: asked.field.id } })
      : answered(session, next, stepId);
  }
  throw new Error(`"${item.label}" cannot be picked as ${target.pick}`);
}

type ActionItem = Extract<BuilderItem, { type: "action" }>;

/** A replacement goes in after the step it replaces, whose own look-ups then go with it. */
function withAction(
  tree: WorkflowTree,
  { place, replaces }: Extract<Target, { pick: "action" }>,
  item: ActionItem,
  catalog: BuilderCatalog
): { tree: WorkflowTree; stepId: string } {
  if (replaces === undefined) {
    return addActionAt(tree, place, item);
  }
  const added = addActionAt(tree, { ...place, index: place.index + 1 }, item);
  return { ...added, tree: removeStep(added.tree, replaces, catalog) };
}

/** What a shelf being offered leads to. */
export function itemsBehind({ target, app }: Picking, { id }: Shelf, catalog: BuilderCatalog): BuilderItem[] {
  const position = { kind: PICKED_KIND[target.pick], module: app?.id ?? null };
  return itemsWithin(offeredTo(target, catalog), position, id);
}

/** Everything that can be picked here and matches every word, wherever it is listed, within the app once one is chosen. */
export function searchItems(catalog: BuilderCatalog, { target, app }: Picking, text: string): BuilderItem[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  return offeredTo(target, catalog).items.filter((item) => {
    const { label, row, module, group } = item;
    const said = `${label} ${row.name} ${row.description} ${module.name} ${group.label}`.toLowerCase();
    return (
      item.kind === PICKED_KIND[target.pick] &&
      (app === null || module.id === app.id) &&
      words.every((word) => said.includes(word))
    );
  });
}

/** The tree changed at `nodeId`, so ask whatever it needs now. */
export function answered(session: Session, tree: WorkflowTree, nodeId: string): Session {
  return goTo(session, { tree, cursor: { at: "next", nodeId } });
}

export function openStop(session: Session, nodeId: string): Session {
  return goTo(session, { tree: session.tree, cursor: { at: "stop", nodeId } });
}

export function openSetting(session: Session, nodeId: string, fieldId: string): Session {
  return goTo(session, { tree: session.tree, cursor: { at: "setting", nodeId, fieldId } });
}

/** Chooses again what a check looks at. */
export function openSubject(session: Session, nodeId: string, index: number): Session {
  return goTo(session, { tree: session.tree, cursor: { at: "subject", nodeId, index } });
}

/** Asks what should happen at `place`, in a tree that may have just changed. */
export function openPlace(session: Session, tree: WorkflowTree, place: Place): Session {
  return goTo(session, {
    tree,
    cursor: { at: "browse", target: { pick: "action", place }, shelf: null, module: null },
  });
}

/** Picks something else for a step, or for what starts it all when `step` is null. */
export function openReplacement(session: Session, step: (Place & { stepId: string }) | null): Session {
  if (step === null && session.startIsFixed) {
    throw new Error("what starts this can't be replaced");
  }
  const target: Target = step
    ? { pick: "action", place: { path: step.path, index: step.index }, replaces: step.stepId }
    : { pick: "trigger" };
  return goTo(session, { tree: session.tree, cursor: { at: "browse", target, shelf: null, module: null } });
}

export function openFit(session: Session, nodeId: string): Session {
  return goTo(session, { tree: session.tree, cursor: { at: "fit", nodeId } });
}

/** The tree lost a stop. "Back" brings it back, which the screen says. */
export function removedFrom(session: Session, tree: WorkflowTree): Session {
  return goTo(session, { tree, cursor: { at: "next", removed: true } });
}

/** The tree changed, and the same question goes on. */
export function stayAt(session: Session, tree: WorkflowTree, nodeId: string, fieldId: string): Session {
  return goTo(session, { tree, cursor: { at: "setting", nodeId, fieldId } });
}

/** Leaves the stop being looked at for whatever is still needed. */
export function carryOn(session: Session, nodeId: string): Session {
  return goTo(session, { tree: session.tree, cursor: { at: "next", nodeId } });
}

function goTo(session: Session, next: Moment): Session {
  const { tree, cursor, past } = session;
  return { ...session, ...next, past: [...past, { tree, cursor }] };
}

/** Undefined at the first question, where back leaves the builder. */
export function goBack(session: Session): Session | undefined {
  const last = session.past.at(-1);
  return last && { ...session, ...last, past: session.past.slice(0, -1) };
}
