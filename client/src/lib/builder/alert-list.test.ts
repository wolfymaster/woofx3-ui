import { describe, expect, test } from "bun:test";
import { type Category, type CategoryId, place } from "@woofx3/placement";
import type { WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";
import type { ActionNode, ConditionNode, StepNode, WorkflowTree } from "@/lib/workflow-tree";
import { type AlertSection, alertSections, findAlerts, gistOf, type SavedAlert } from "./alert-list";
import { builderCatalog } from "./catalog";
import { storyOf } from "./sentence";

const row = (module: string | null, id: string, more: object = {}) => ({
  id,
  name: id,
  canonicalRef: id,
  event: `e.${id}`,
  handlerType: id,
  moduleName: module ?? "core",
  moduleLabel: module ?? "Built in",
  builtIn: module === null,
  ...more,
});

const catalog = builderCatalog({
  triggers: [
    row("Zed", "Ping"),
    row(null, "Go live", { topic: "stream" }),
    row(null, "Someone raids", { topic: "raid.received" }),
    row(null, "Someone cheers", {
      topic: "cheer.received",
      sentence: "Someone cheers {amount}",
      configFields: [
        {
          id: "amount",
          label: "Bits",
          type: "number",
          unit: "bits",
          operator: "gte",
          operators: ["gte", "eq"],
          anyText: "any bits",
        },
      ],
      emits: [{ path: "name", type: "string", label: "their name" }],
    }),
    row("Acme", "Bell rings"),
    row(null, "Saved", { topic: false }),
  ] as unknown as WorkflowCatalogTrigger[],
  actions: [
    row(null, "say", { sentence: "Say {text}", configFields: [{ id: "text", label: "Text", type: "text" }] }),
    row(null, "find", { topic: "profile.read" }),
  ] as unknown as WorkflowCatalogAction[],
});

const AMOUNT = `\${${"trigger.data.amount"}}`;
const NAME = `\${${"trigger.data.name"}}`;
const action = (kind: string, text: string): ActionNode => ({
  type: "action",
  id: `${kind}-${text}`,
  action: kind,
  ref: kind,
  parameters: { text },
});
const say = (text: string) => action("say", text);
const when = (thenBranch: StepNode[], elseBranch: StepNode[] = []): ConditionNode => ({
  type: "condition",
  id: `if-${thenBranch.length}-${elseBranch.length}`,
  conditions: [{ field: NAME, operator: "exists" }],
  thenBranch,
  elseBranch,
});
function alert(id: string, trigger: string, conditions: object[] = [], ...steps: StepNode[]): SavedAlert {
  const tree = {
    trigger: { type: "trigger", id: "trigger", event: `e.${trigger}`, ref: trigger, conditions },
    steps: steps.length > 0 ? steps : [say(id)],
  };
  return { id, tree: tree as WorkflowTree };
}
const amount = (operator: string, value: unknown) => ({ field: AMOUNT, operator, value });
const layoutOf = (sections: AlertSection<SavedAlert>[]) =>
  sections.map((section) => [section.kind, section.title, section.rows.map((entry) => entry.alert.id)]);

describe("the headings", () => {
  const alerts = [
    alert("gone", "Removed"),
    alert("ping", "Ping"),
    alert("live", "Go live"),
    alert("bell", "Bell rings"),
    alert("raid", "Someone raids"),
    alert("saved", "Saved"),
  ];

  test("follow the categories, then the apps by name, and no alert is lost", () => {
    const sections = alertSections(alerts, catalog);
    expect(sections.map((section) => section.kind)).toEqual(["category", "category", "module", "module", "unlisted"]);
    expect(sections.flatMap((section) => section.rows.map((entry) => entry.alert.id))).toEqual([
      "raid",
      "live",
      "bell",
      "ping",
      "gone",
      "saved",
    ]);
  });

  test("do not depend on the order alerts were saved in", () => {
    expect(layoutOf(alertSections([...alerts].reverse(), catalog))).toEqual(layoutOf(alertSections(alerts, catalog)));
  });

  test("move when the layout does", () => {
    const only: Category = {
      id: "one" as CategoryId,
      parent: null,
      kind: "trigger",
      byModule: false,
      label: "All",
      title: "All of it",
      question: "",
      phrase: null,
      icon: "star",
    };
    const swapped = {
      ...catalog,
      layout: { categories: [only], place, limit: 8 },
      items: catalog.items.map((item) => ({ ...item, places: [only.id] })),
    };
    expect(alertSections(alerts, swapped).map((section) => section.title)).toEqual(["All of it", ""]);
  });
});

test("alerts with one trigger go from the smallest amount up, any amount first", () => {
  const [section] = alertSections(
    [
      alert("big", "Someone cheers", [amount("gte", 1000)]),
      alert("range", "Someone cheers", [amount("between", [100, 999])]),
      alert("any", "Someone cheers"),
      alert("one", "Someone cheers", [amount("eq", 1)]),
      alert("cat", "Someone cheers", [{ field: NAME, operator: "contains", value: "cat" }]),
    ],
    catalog
  );
  expect(section.rows.map((entry) => [entry.alert.id, entry.trigger, entry.narrowedTo])).toEqual([
    ["any", "Someone cheers", ""],
    ["cat", "Someone cheers", "only if their name contains “cat”"],
    ["one", "Someone cheers", "exactly 1 bit"],
    ["range", "Someone cheers", "100 to 999 bits"],
    ["big", "Someone cheers", "1,000 bits or more"],
  ]);
});

describe("the one-line gist", () => {
  const read = (...steps: StepNode[]) => {
    const { steps: shown, more } = gistOf(storyOf(alert("x", "Someone cheers", [], ...steps).tree, catalog).steps);
    const words = shown.map(({ options, sometimes }) => {
      const each = options.map((stop) => stop.parts.map((part) => part.text).join(""));
      return `${sometimes ? "sometimes " : ""}${each.join(" or ")}`;
    });
    return [...words, ...(more > 0 ? [`+${more}`] : [])].join(" > ");
  };

  test.each<[string, StepNode[]]>([
    ["say “a”", [say("a")]],
    ["say “a” > say “b” > +2", [say("a"), say("b"), say("c"), say("d")]],
    ["say “a” or say “b” > +1", [when([say("a")], [say("b")]), say("c")]],
    ["sometimes say “a” > say “c”", [when([say("a")]), say("c")]],
    ["say “b” > +1", [when([when([say("a")])]), say("b")]],
    ["say “a”", [action("find", "x"), say("a")]],
    ["", [when([])]],
  ])("%s", (words, steps) => {
    expect(read(...steps)).toBe(words);
  });
});

describe("finding one", () => {
  const sections = alertSections(
    [
      alert("raid", "Someone raids", [], say("Welcome in!")),
      alert("cheer", "Someone cheers", [amount("gte", 100)], say("Thanks!")),
      alert("bell", "Bell rings", [], say("Ding")),
    ],
    catalog
  );
  const found = (text: string) =>
    findAlerts(sections, text).flatMap((section) => section.rows.map((entry) => entry.alert.id));

  test.each([
    ["RAID", ["raid"]],
    ["welcome in", ["raid"]],
    ["thanks cheers", ["cheer"]],
    ["100 bits", ["cheer"]],
    ["acme", ["bell"]],
    ["raid thanks", []],
    ["  ", ["raid", "cheer", "bell"]],
  ])("%s", (text, ids) => {
    expect(found(text).sort()).toEqual([...ids].sort());
  });
});
