import { describe, expect, test } from "bun:test";
import type { AlertComposition } from "@/engine/types";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { builderCatalog } from "./catalog";
import { designsInUse, libraryDesigns, lookInWords, readyMadeDesigns } from "./designs";
import { detailsBefore } from "./scope";
import { actionRow, triggerRow } from "./test-rows";

const catalog = builderCatalog({
  triggers: [
    triggerRow("lands", {
      summary: "{who} brought {count} friends",
      emits: [
        { path: "who", type: "string", label: "their name" },
        { path: "count", type: "number", label: "how many" },
      ],
    }),
    triggerRow("waves", { emits: [{ path: "who", type: "string", label: "their name" }] }),
    triggerRow("follows", { event: "follow.received", summary: "{userName} followed" }),
  ],
  actions: [
    actionRow("show", { configFields: [{ id: "look", label: "Look", type: "layout", required: true }] }),
    actionRow("speak", { configFields: [{ id: "text", label: "Text", type: "text" }] }),
  ],
});

const looks = (text: string) => ({
  layout: { width: 640, height: 360 },
  widgets: { t: { widget: "acme:text", name: "Text", x: 0, y: 0, width: 1, height: 1, z: "a1", settings: { text } } },
  behaviors: {},
});
const shows = (event: string, ref: string, look?: unknown): WorkflowTree => ({
  trigger: { type: "trigger", id: "trigger", event, ref, conditions: [] },
  steps: [{ type: "action", id: "s", action: "show", ref: "show", parameters: look === undefined ? {} : { look } }],
});
const target = (tree: WorkflowTree) => ({ tree, stepId: "s", catalog });
const written = (value: unknown) => JSON.stringify(value);

describe("readyMadeDesigns", () => {
  test("say what happened in the event's own words, for any app", () => {
    const designs = readyMadeDesigns(target(shows("acme.lands", "lands")), "https://engine/images");
    expect(designs).toHaveLength(8);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a reference the engine fills in
    expect(designs.every(({ layout }) => written(layout).includes("${trigger.data.who} brought"))).toBe(true);
  });

  test("start with the ones made for the event", () => {
    const [first] = readyMadeDesigns(target(shows("follow.received", "follows")), "https://engine/images");
    expect(first.id).toBe("follow");
    expect(written(first.layout)).toContain("just followed!");
  });

  test("are only text on an engine without the images", () => {
    const designs = readyMadeDesigns(target(shows("acme.lands", "lands")), null);
    expect(designs.map(({ name }) => name)).toEqual(["Just text"]);
  });
});

describe("designsInUse", () => {
  test("offers each look once, and nothing from alerts that show none", () => {
    const tree = shows("acme.waves", "waves", looks("Hi"));
    const plain: WorkflowTree = {
      ...tree,
      steps: [{ type: "action", id: "s", action: "speak", ref: "speak", parameters: {} }],
    };
    const alerts = [
      { id: "a", tree },
      { id: "b", tree },
      { id: "c", tree: plain },
    ];
    expect(designsInUse(alerts, target(shows("acme.waves", "waves"))).map(({ id }) => id)).toEqual(["a s look"]);
  });

  test("says which details the new alert has nothing for", () => {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: references the engine fills in
    const other = {
      id: "a",
      tree: shows("acme.lands", "lands", looks("${trigger.data.who} and ${trigger.data.count}")),
    };
    const [design] = designsInUse([other], target(shows("acme.waves", "waves")));
    expect(design.unfilled).toEqual(["count"]);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a reference the engine fills in
    expect(written(design.layout)).toContain("${trigger.data.who}");
    expect(written(design.layout)).not.toContain("trigger.data.count");
  });
});

test("libraryDesigns fill an alert's details from the ones of the same name", () => {
  const alert: AlertComposition = {
    engineCompositionId: "l",
    name: "Big one",
    widgets: [
      {
        id: "t",
        widgetCanonicalId: "acme:text",
        position: { x: 0, y: 0 },
        size: { width: 1, height: 1 },
        zIndex: 0,
        settings: { text: "Hello {{who}}" },
      },
    ],
    layout: {},
    behaviors: {},
    inputs: [{ id: "who", label: "Who", type: "text" }],
  };
  const [design] = libraryDesigns([alert], target(shows("acme.waves", "waves")));
  expect(design).toMatchObject({ id: "l", name: "Big one", unfilled: [] });
  // biome-ignore lint/suspicious/noTemplateCurlyInString: a reference the engine fills in
  expect(written(design.layout)).toContain("Hello ${trigger.data.who}");
});

test("lookInWords names what comes from the event", () => {
  const tree = shows("acme.lands", "lands");
  const details = detailsBefore(tree, "s", catalog);
  // biome-ignore lint/suspicious/noTemplateCurlyInString: references the engine fills in
  const look = { text: ["${trigger.data.who}", "${trigger.data.isQuiet ? 'Someone' : trigger.data.count}"], size: 4 };
  expect(lookInWords(look, details)).toEqual({ text: ["{their name}", "{count}"], size: 4 });
});
