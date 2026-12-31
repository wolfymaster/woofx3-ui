import { describe, expect, test } from "bun:test";
import type { TopicKind } from "@woofx3/placement";
import type { DeclaredResourceKind, WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";
import { type Answers, answersAt, type BuilderCatalog, builderCatalog, type Position } from "./catalog";
import { OTHER_CONTRACT } from "./test-rows";

type Offer = Partial<Pick<WorkflowCatalogTrigger, "topic" | "inCategory" | "label" | "event" | "configFields">>;

function row(module: string | null, name: string, offer: Offer) {
  return {
    id: `${module}/${name}`,
    name,
    moduleName: module ?? "core",
    moduleLabel: module ?? "Built in",
    builtIn: module === null,
    ...offer,
  };
}
const trigger = (module: string | null, name: string, offer: Offer = {}) =>
  ({ ...row(module, name, offer), event: `${module}.${name}`, ...offer }) as WorkflowCatalogTrigger;
const action = (module: string | null, name: string, offer: Offer = {}) =>
  row(module, name, offer) as WorkflowCatalogAction;

const itemsIn = ({ sections }: Answers) => sections.flatMap(({ items }) => items);

/** Everything found by pressing answers from the first question, and the most met on one. */
function walk(catalog: BuilderCatalog, kind: TopicKind) {
  const found = new Set<string>();
  let longest = 0;
  const queue: Position[] = [{ kind, category: null, module: null }];
  for (let at = queue.shift(); at; at = queue.shift()) {
    const answers = answersAt(catalog, at);
    const position = at;
    const count = answers.categories.length + itemsIn(answers).length;
    expect(count + answers.modules.length).toBeGreaterThan(0);
    longest = Math.max(longest, count);
    for (const item of itemsIn(answers)) {
      found.add(item.row.id);
    }
    queue.push(...answers.categories.map((category) => ({ ...position, category: category.id })));
    queue.push(...answers.modules.map((module) => ({ ...position, module: module.id })));
  }
  return { found, longest };
}

const first = (catalog: BuilderCatalog, kind: TopicKind) => answersAt(catalog, { kind, category: null, module: null });
const names = (answers: Answers) => itemsIn(answers).map((item) => item.row.name);

const BUILT_IN = [
  trigger(null, "Follow", { topic: "follow.received" }),
  trigger(null, "Go live", { topic: "stream" }),
  trigger(null, "Workflow saved", { topic: false }),
];

describe("the builder's catalog", () => {
  test("offers a module nobody has heard of, under its own name", () => {
    const catalog = builderCatalog({ triggers: [...BUILT_IN, trigger("toaster", "Toast pops")], actions: [] });
    const [apps] = first(catalog, "trigger").categories.filter((category) => category.byModule);
    const at = { kind: "trigger" as const, category: apps.id, module: null };
    expect(answersAt(catalog, at).modules).toEqual([{ id: "toaster", name: "toaster" }]);
    expect(names(answersAt(catalog, { ...at, module: "toaster" }))).toEqual(["Toast pops"]);
  });

  test("leaves out a trigger without an event, which nothing can start with", () => {
    const triggers = [trigger("shop", "Shop link", { event: undefined }), trigger("shop", "Sale")];
    expect(builderCatalog({ triggers, actions: [] }).items.map((item) => item.row.name)).toEqual(["Sale"]);
  });

  test("leaves out what is never offered, and the categories nothing fills", () => {
    const catalog = builderCatalog({ triggers: BUILT_IN, actions: [] });
    expect([...walk(catalog, "trigger").found].sort()).toEqual(["null/Follow", "null/Go live"]);
    expect(first(catalog, "trigger").categories.some((category) => category.byModule)).toBe(false);
    expect(first(catalog, "action")).toEqual({ categories: [], modules: [], sections: [] });
  });

  test("lists a module's entry in the shared category too only when the module asks", () => {
    const catalog = builderCatalog({
      triggers: [
        ...BUILT_IN,
        trigger("acme", "Quiet follow", { topic: "follow.received" }),
        trigger("acme", "Loud follow", { topic: "follow.received", inCategory: true }),
      ],
      actions: [],
    });
    const [shared] = catalog.items.find((item) => item.row.name === "Follow")?.places ?? [];
    expect(names(answersAt(catalog, { kind: "trigger", category: shared, module: null }))).toEqual([
      "Follow",
      "Loud follow",
    ]);
    expect(catalog.items.filter((item) => item.module.id === "acme").map((item) => item.places.length)).toEqual([1, 2]);
  });

  test("divides a module's entries into groups once it has too many to show at once", () => {
    const topics = ["follow.received", "stream", "bits.cheered", "raid.received", "chat.message.posted"];
    const many = topics.flatMap((topic) => [1, 2].map((n) => trigger("acme", `${topic} ${n}`, { topic })));
    const catalog = builderCatalog({ triggers: many, actions: [] });
    const [apps] = first(catalog, "trigger").categories;
    const inside = answersAt(catalog, { kind: "trigger", category: apps.id, module: "acme" });
    expect(inside.categories.length).toBeGreaterThan(1);
    expect(walk(catalog, "trigger")).toMatchObject({ found: new Set(many.map((entry) => entry.id)) });
    expect(walk(catalog, "trigger").longest).toBeLessThanOrEqual(8);
  });

  test("folds a crowded shared category into the apps, and keeps the built-in ones", () => {
    const modules = Array.from({ length: 12 }, (_, n) => `app ${n}`);
    const catalog = builderCatalog({
      triggers: [
        ...BUILT_IN,
        ...modules.map((module) => trigger(module, "Follow", { topic: "follow.received", inCategory: true })),
      ],
      actions: [],
    });
    const [shared] = catalog.items[0].places;
    const crowded = answersAt(catalog, { kind: "trigger", category: shared, module: null });
    expect(itemsIn(crowded).map((item) => item.row.id)).toEqual(["null/Follow"]);
    expect(crowded.modules.length).toBe(12);
    const one = answersAt(catalog, { kind: "trigger", category: shared, module: "app 3" });
    expect(itemsIn(one).map((item) => item.row.id)).toEqual(["app 3/Follow"]);
  });

  test("uses the short name where a module gives one", () => {
    const actions = [action("acme", "Make some toast", { label: "Toast" }), action("acme", "Clean up")];
    const catalog = builderCatalog({ triggers: [], actions });
    expect(catalog.items.map((item) => item.label)).toEqual(["Toast", "Clean up"]);
  });

  test("shows what fits under what it is about, without a heading when that is one thing", () => {
    const catalog = builderCatalog({
      triggers: [...BUILT_IN, trigger(null, "Sub", { topic: "subscription" })],
      actions: [],
    });
    const headings = first(catalog, "trigger").categories.map(({ id }) =>
      answersAt(catalog, { kind: "trigger", category: id, module: null }).sections.map(({ group }) => group?.label)
    );
    expect(headings).toEqual([["Follows and visits", "Subs and memberships"], [undefined]]);
  });

  test("puts an entry with the kind of thing its settings pick, whoever brings the kind", () => {
    const kind = (moduleName: string, name: string) => ({ moduleName, kind: name, name }) as DeclaredResourceKind;
    const kinds = [kind("core", "counter"), kind("fair", "wheel"), kind("zoo", "counter")];
    const picks = (resourceKind: string) => ({
      configFields: [{ id: "of", label: "Of", type: "resource_ref", resourceKind }],
    });
    const catalog = builderCatalog(
      {
        triggers: [
          trigger(null, "Counted", picks("core:counter")),
          trigger("fair", "Spun", picks("wheel")),
          trigger("fair", "Could be either", picks("counter")),
        ],
        actions: [],
      },
      kinds
    );
    expect(catalog.items.map((item) => item.group.label)).toEqual(["counter", "wheel", "Everything else"]);
  });

  test("works unchanged with a completely different layout", () => {
    const triggers = [...BUILT_IN, trigger("acme", "Follow", { topic: "follow.received", inCategory: true })];
    const swapped = builderCatalog({ triggers, actions: [] }, [], OTHER_CONTRACT);
    expect(walk(swapped, "trigger").found).toEqual(walk(builderCatalog({ triggers, actions: [] }), "trigger").found);
    expect(first(swapped, "trigger").categories.map((at) => at.label)).toEqual([
      "All x",
      "All resourceKind",
      "All module",
    ]);
  });
});
