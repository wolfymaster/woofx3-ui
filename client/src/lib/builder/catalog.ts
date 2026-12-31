import { CATEGORIES, type Category, type CategoryId, type Entry, place, type TopicKind } from "@woofx3/placement";
import type { WorkflowCatalog, WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";

/**
 * What the builder can offer, arranged as the answers to its questions.
 *
 * Where an entry is listed comes from `place`, and nothing here names a module, a trigger,
 * an action or a category: a module nobody has heard of is offered the moment it is
 * installed, and a new layout of the categories needs no change.
 */

export interface BuilderModule {
  id: string;
  name: string;
}

/** A trigger, action or look-up a person can pick. */
export type BuilderItem = CatalogRow & {
  kind: TopicKind;
  module: BuilderModule;
  builtIn: boolean;
  /** Its name where space is tight. */
  label: string;
  /** Every category it is listed in. */
  places: readonly CategoryId[];
};

/** The catalog row an entry stands for. */
type CatalogRow = { type: "trigger"; row: WorkflowCatalogTrigger } | { type: "action"; row: WorkflowCatalogAction };

/** How the categories are laid out and which of them an entry is listed in. */
export interface Layout {
  categories: readonly Category[];
  place: typeof place;
  /** The most answers one question shows. */
  limit: number;
}

/** `limit` must match `limits.question` in the engine's shared/common/contracts/categories.json. */
const LAYOUT: Layout = { categories: CATEGORIES, place, limit: 8 };

export interface BuilderCatalog {
  /** Everything installed, including what is never offered: a saved step may still use it. */
  rows: WorkflowCatalog;
  items: readonly BuilderItem[];
  layout: Layout;
}

/** Where a person is while choosing: inside a category, and inside one app's part of it. */
export interface Position {
  kind: TopicKind;
  /** Null at the first question. */
  category: CategoryId | null;
  /** Null until an app is chosen. */
  module: string | null;
}

/** The answers to choose from at one position. Each leads somewhere: none of them is empty. */
export interface Answers {
  categories: Category[];
  modules: BuilderModule[];
  items: BuilderItem[];
}

export function builderCatalog(rows: WorkflowCatalog, layout: Layout = LAYOUT): BuilderCatalog {
  const entries = [
    // One without an event only receives a service's calls for its module, so nothing can start with it.
    ...rows.triggers.filter(({ event }) => event).map((row) => catalogEntry({ type: "trigger", row })),
    ...rows.actions.map((row) => catalogEntry({ type: "action", row })),
  ];
  const items = layout.place(entries).map(({ entry, kind, places }) => ({
    ...entry.source,
    kind,
    module: { id: entry.moduleId, name: entry.source.row.moduleLabel },
    builtIn: entry.builtIn,
    label: entry.source.row.label ?? entry.source.row.name,
    places,
  }));
  return { rows, items, layout };
}

function catalogEntry(source: CatalogRow): Entry & { source: CatalogRow; event: string | undefined } {
  const { type, row } = source;
  return {
    kind: type,
    source,
    moduleId: row.moduleName ?? row.moduleLabel,
    builtIn: row.builtIn,
    topic: row.topic ?? null,
    event: source.type === "trigger" ? source.row.event : undefined,
    inCategory: row.inCategory ?? false,
  };
}

/**
 * The answers at a position.
 *
 * - The category that lists the apps asks which app first.
 * - A shared category with too many answers keeps the built-in ones and folds the rest into
 *   the apps they come from, so it stays short however many modules are installed.
 */
export function answersAt(catalog: BuilderCatalog, { kind, category, module }: Position): Answers {
  const { categories, limit } = catalog.layout;
  const offered = catalog.items.filter((item) => item.kind === kind && (module === null || item.module.id === module));
  const holds = (id: CategoryId) => offered.some((item) => item.places.some((at) => isWithin(categories, at, id)));

  const here = categories.find((candidate) => candidate.id === category);
  if (here?.byModule && module === null) {
    const inside = offered.filter((item) => item.places.some((at) => isWithin(categories, at, here.id)));
    return { categories: [], modules: modulesOf(inside), items: [] };
  }

  const children = categories.filter((child) => child.parent === category && child.kind === kind && holds(child.id));
  const items = offered.filter((item) => item.places.some((at) => at === category));
  if (module !== null || children.length + items.length <= limit) {
    return { categories: children, modules: [], items };
  }
  return {
    categories: children,
    modules: modulesOf(items.filter((item) => !item.builtIn)),
    items: items.filter((item) => item.builtIn),
  };
}

/** Everything of one kind found by going on from a category, within the app when one is chosen. */
export function itemsWithin(
  { items, layout: { categories } }: BuilderCatalog,
  { kind, module }: Position,
  category: CategoryId
): BuilderItem[] {
  return items.filter(
    (item) =>
      item.kind === kind &&
      (module === null || item.module.id === module) &&
      item.places.some((at) => isWithin(categories, at, category))
  );
}

export function isWithin(categories: readonly Category[], id: CategoryId, ancestor: CategoryId): boolean {
  for (let at: CategoryId | null = id; at !== null; ) {
    if (at === ancestor) {
      return true;
    }
    const current: CategoryId = at;
    at = categories.find((category) => category.id === current)?.parent ?? null;
  }
  return false;
}

/** Each module once, by name. */
function modulesOf(items: readonly BuilderItem[]): BuilderModule[] {
  const modules = new Map(items.map((item) => [item.module.id, item.module]));
  return [...modules.values()].sort((a, b) => a.name.localeCompare(b.name));
}
