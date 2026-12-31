import { resourceKindMatches } from "@shared/resource-kinds";
import {
  type CategoryContract,
  type Entry,
  type EntryKind,
  place,
  QUESTION_LIMIT,
  type Shelf,
  type ShelfId,
} from "@woofx3/placement";
import type {
  DeclaredResourceKind,
  WorkflowCatalog,
  WorkflowCatalogAction,
  WorkflowCatalogTrigger,
} from "@/engine/types";
import { parseConfigFields } from "@/lib/parse-config-fields";

/**
 * What the builder can offer, arranged as the answers to its questions.
 *
 * Where an entry is listed comes from `place`, and nothing here names a module, a trigger,
 * an action or a shelf: a module nobody has heard of is offered the moment it is
 * installed, and a new layout of the shelves needs no change.
 */

export interface BuilderModule {
  id: string;
  name: string;
}

/** A trigger, action or look-up a person can pick. */
export type BuilderItem = CatalogRow & {
  kind: EntryKind;
  module: BuilderModule;
  builtIn: boolean;
  /** Its name where space is tight. */
  label: string;
  /** What it is about: one of {@link BuilderCatalog.shelves}, the same wherever it is listed. */
  group: Shelf;
  /** Every shelf it is listed on. */
  places: readonly ShelfId[];
};

/** The catalog row an entry stands for. */
type CatalogRow = { type: "trigger"; row: WorkflowCatalogTrigger } | { type: "action"; row: WorkflowCatalogAction };

export interface BuilderCatalog {
  /** Everything installed, including what is never offered: a saved step may still use it. */
  rows: WorkflowCatalog;
  items: readonly BuilderItem[];
  /** In reading order: every first answer, each followed by the groups in it. */
  shelves: readonly Shelf[];
  /** The most answers one question shows. */
  limit: number;
}

/** Where a person is while choosing: on a shelf, and inside one app's part of it. */
export interface Position {
  kind: EntryKind;
  /** Null at the first question. */
  shelf: ShelfId | null;
  /** Null until an app is chosen. */
  module: string | null;
}

/** The answers to choose from at one position. Each leads somewhere: none of them is empty. */
export interface Answers {
  shelves: Shelf[];
  modules: BuilderModule[];
  sections: AnswerSection[];
}

export interface AnswerSection {
  /** What its items are about. Null when all the answers are about one thing. */
  group: Shelf | null;
  items: BuilderItem[];
}

/** An icon for a kind of thing whose module chose none. */
const KIND_ICON = "shapes";

/** `kinds` are the kinds of thing the installed modules let a person make. */
export function builderCatalog(
  rows: WorkflowCatalog,
  kinds: readonly DeclaredResourceKind[] = [],
  contract?: CategoryContract
): BuilderCatalog {
  const entries = [
    // One without an event only receives a service's calls for its module, so nothing can start with it.
    ...rows.triggers.filter(({ event }) => event).map((row) => catalogEntry({ type: "trigger", row }, kinds)),
    ...rows.actions.map((row) => catalogEntry({ type: "action", row }, kinds)),
  ];
  const { shelves, placed } = place(
    entries,
    kinds.map((kind) => ({ id: kindId(kind), label: kind.name, icon: kind.icon ?? KIND_ICON })),
    contract
  );
  const byId = new Map(shelves.map((shelf) => [shelf.id, shelf]));
  const items = placed.map(({ entry, kind, places }) => {
    const group = byId.get(places[0]);
    if (!group) {
      throw new Error(`"${entry.source.row.name}" is listed nowhere`);
    }
    return {
      ...entry.source,
      kind,
      module: { id: entry.moduleId, name: entry.source.row.moduleLabel },
      builtIn: entry.builtIn,
      label: entry.source.row.label ?? entry.source.row.name,
      group,
      places,
    };
  });
  return { rows, items, shelves, limit: contract?.limits.question ?? QUESTION_LIMIT };
}

function kindId({ moduleName, kind }: DeclaredResourceKind): string {
  return `${moduleName}:${kind}`;
}

function catalogEntry(source: CatalogRow, kinds: readonly DeclaredResourceKind[]): Entry & { source: CatalogRow } {
  const { type, row } = source;
  return {
    kind: type,
    source,
    moduleId: row.moduleName ?? row.moduleLabel,
    builtIn: row.builtIn,
    category: row.category ?? null,
    event: source.type === "trigger" ? source.row.event : undefined,
    internal: row.internal ?? false,
    lookup: row.lookup ?? false,
    resourceKind: worksOn(row, kinds),
    alsoOutsideApp: row.alsoOutsideApp ?? false,
  };
}

/** The kind of thing an entry names, else the one its settings pick, unless several modules have one of that name. */
function worksOn(
  { resourceKind, configFields }: WorkflowCatalogTrigger | WorkflowCatalogAction,
  kinds: readonly DeclaredResourceKind[]
): string | undefined {
  const named =
    resourceKind ?? parseConfigFields(configFields).find(({ type }) => type === "resource_ref")?.resourceKind;
  const matches = kinds.map(kindId).filter((id) => resourceKindMatches(named, id));
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * The answers at a position: an app where the apps are listed, else what is there.
 *
 * - Up to the limit everything is shown at once, under what each is about. With more, that is asked first.
 * - A group outside the apps with too many answers keeps the built-in ones and folds the rest
 *   into the apps they come from, so it stays short however many modules are installed.
 */
export function answersAt(catalog: BuilderCatalog, { kind, shelf, module }: Position): Answers {
  const { shelves, limit } = catalog;
  const answers = (some: Partial<Answers>): Answers => ({ shelves: [], modules: [], sections: [], ...some });
  if (shelf === null) {
    return answers({
      shelves: shelves.filter(
        ({ id, kind: ofKind, parent }) =>
          parent === null && ofKind === kind && itemsWithin(catalog, { kind, module }, id).length > 0
      ),
    });
  }
  const inside = itemsWithin(catalog, { kind, module }, shelf);
  if (module === null && shelves.some(({ id, byModule }) => id === shelf && byModule)) {
    return answers({ modules: modulesOf(inside) });
  }
  const sections = shelves
    .filter(({ parent }) => parent === shelf)
    .map((group) => ({ group, items: inside.filter(({ places }) => places.includes(group.id)) }))
    .filter(({ items }) => items.length > 0);
  if (sections.length > 1) {
    return inside.length > limit ? answers({ shelves: sections.map(({ group }) => group) }) : answers({ sections });
  }
  if (module !== null || inside.length <= limit) {
    return answers({ sections: [{ group: null, items: inside }] });
  }
  const builtIn = inside.filter((item) => item.builtIn);
  return answers({
    sections: builtIn.length > 0 ? [{ group: null, items: builtIn }] : [],
    modules: modulesOf(inside.filter((item) => !item.builtIn)),
  });
}

/** Everything of one kind found by going on from a shelf, within the app when one is chosen. */
export function itemsWithin(
  { items, shelves }: BuilderCatalog,
  { kind, module }: Omit<Position, "shelf">,
  shelf: ShelfId
): BuilderItem[] {
  return items.filter(
    (item) =>
      item.kind === kind &&
      (module === null || item.module.id === module) &&
      item.places.some((at) => isWithin(shelves, at, shelf))
  );
}

function isWithin(shelves: readonly Shelf[], id: ShelfId, ancestor: ShelfId): boolean {
  for (let at: ShelfId | null = id; at !== null; ) {
    if (at === ancestor) {
      return true;
    }
    const current: ShelfId = at;
    at = shelves.find((shelf) => shelf.id === current)?.parent ?? null;
  }
  return false;
}

/** Each module once, by name. */
function modulesOf(items: readonly BuilderItem[]): BuilderModule[] {
  const modules = new Map(items.map((item) => [item.module.id, item.module]));
  return [...modules.values()].sort((a, b) => a.name.localeCompare(b.name));
}
