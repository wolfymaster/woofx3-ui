import type { Category, CategoryId } from "@woofx3/placement";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { type Answers, answersAt, type BuilderCatalog, type BuilderItem, type BuilderModule } from "./catalog";
import { addAction, nextQuestion, type Question, startWith } from "./question";
import type { Opening } from "./sentence";
import type { Place } from "./tree-reading";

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
}

type Moment = Omit<Session, "past">;

/** What is being picked from the categories, and where it goes. */
export type Target = { pick: "trigger" } | { pick: "action"; place: Place };

export type Cursor =
  /** Whatever the tree still needs. */
  | { at: "next" }
  /** Inside the categories. */
  | { at: "browse"; target: Target; category: CategoryId | null; module: BuilderModule | null };

/** The question on screen. */
export type Asked =
  | { ask: "pick"; target: Target; title: string; answers: Answers; phrase?: string }
  | Exclude<Question, { ask: "trigger" | "step" }>;

export function startSession(tree: WorkflowTree | null): Session {
  return { tree, cursor: { at: "next" }, past: [] };
}

export function askedOf({ tree, cursor }: Session, catalog: BuilderCatalog): Asked {
  if (cursor.at === "browse") {
    return pickQuestion(cursor.target, cursor.category, cursor.module, catalog);
  }
  const question = nextQuestion(tree, catalog);
  switch (question.ask) {
    case "trigger":
      return pickQuestion({ pick: "trigger" }, null, null, catalog);
    case "step":
      return pickQuestion({ pick: "action", place: question.place }, null, null, catalog);
    default:
      return question;
  }
}

const ROOT_QUESTION: Record<Target["pick"], string> = { trigger: "What starts it?", action: "What should happen?" };
const APP_QUESTION: Record<Target["pick"], string> = { trigger: "What happens there?", action: "What should it do?" };

function pickQuestion(
  target: Target,
  category: CategoryId | null,
  module: BuilderModule | null,
  catalog: BuilderCatalog
): Asked {
  const here = catalog.layout.categories.find((candidate) => candidate.id === category);
  const isChoosingInApp = module !== null && here?.byModule === true;
  return {
    ask: "pick",
    target,
    title: isChoosingInApp ? APP_QUESTION[target.pick] : (here?.question ?? ROOT_QUESTION[target.pick]),
    answers: answersAt(catalog, { kind: target.pick, category, module: module?.id ?? null }),
    ...(here?.phrase ? { phrase: here.phrase } : {}),
  };
}

/** Where the answer being picked will go, for the sentence and the line. Null when nothing is being picked. */
export function openingOf(asked: Asked): Opening | null {
  if (asked.ask !== "pick") {
    return null;
  }
  const { target, phrase } = asked;
  return {
    kind: target.pick,
    place: target.pick === "action" ? target.place : null,
    ...(phrase ? { phrase } : {}),
  };
}

export function openCategory(session: Session, asked: Asked, { id }: Category): Session {
  return browse(session, asked, (at) => ({ ...at, category: id }));
}

export function openModule(session: Session, asked: Asked, module: BuilderModule): Session {
  return browse(session, asked, (at) => ({ ...at, module }));
}

type Browsing = Extract<Cursor, { at: "browse" }>;

function browse(session: Session, asked: Asked, move: (at: Browsing) => Browsing): Session {
  if (asked.ask !== "pick") {
    throw new Error(`nothing is being picked while "${asked.ask}" is asked`);
  }
  const { cursor } = session;
  const at: Browsing =
    cursor.at === "browse" ? cursor : { at: "browse", target: asked.target, category: null, module: null };
  return goTo(session, { tree: session.tree, cursor: move(at) });
}

export function pickItem(session: Session, { target }: Extract<Asked, { ask: "pick" }>, item: BuilderItem): Session {
  if (target.pick === "trigger" && item.type === "trigger") {
    return change(session, startWith(session.tree, item));
  }
  if (target.pick === "action" && item.type === "action" && session.tree) {
    return change(session, addAction(session.tree, target.place, item));
  }
  throw new Error(`"${item.label}" cannot be picked as ${target.pick}`);
}

/** Everything of the kind being picked that matches every word, wherever it is listed. */
export function searchItems(catalog: BuilderCatalog, { pick }: Target, text: string): BuilderItem[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  return catalog.items.filter((item) => {
    const said = `${item.label} ${item.row.name} ${item.row.description} ${item.module.name}`.toLowerCase();
    return item.kind === pick && words.every((word) => said.includes(word));
  });
}

/** The tree changed, so ask whatever it needs now. */
function change(session: Session, tree: WorkflowTree): Session {
  return goTo(session, { tree, cursor: { at: "next" } });
}

function goTo({ tree, cursor, past }: Session, next: Moment): Session {
  return { ...next, past: [...past, { tree, cursor }] };
}

/** Undefined at the first question, where back leaves the builder. */
export function goBack({ past }: Session): Session | undefined {
  const last = past.at(-1);
  return last && { ...last, past: past.slice(0, -1) };
}
