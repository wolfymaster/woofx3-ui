import { describe, expect, test } from "bun:test";
import type { CategoryId } from "@woofx3/placement";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { builderCatalog } from "./catalog";
import { addCondition, addWait } from "./question";
import { sentenceOf, storyOf, tell, withOpening } from "./sentence";
import {
  type Asked,
  askedOf,
  carryOn,
  goBack,
  openCategory,
  openingOf,
  openModule,
  openSetting,
  openStop,
  openSubject,
  pickItem,
  type Session,
  searchItems,
  startSession,
} from "./session";
import { answerCheck } from "./settings";
import { actionRow, OTHER_CONTRACT, triggerRow } from "./test-rows";
import { WAIT_SETTINGS } from "./waits";

const catalog = builderCatalog({
  triggers: [
    triggerRow("arrives", {
      sentence: "someone arrives",
      emits: [{ path: "name", type: "string", label: "their name" }],
    }),
  ],
  actions: [
    actionRow("wave", { sentence: "wave" }),
    actionRow("say", {
      sentence: "say {message}",
      description: "Talks to viewers",
      configFields: [
        { id: "message", label: "Message", type: "text", required: true },
        { id: "where", label: "Where", type: "text", defaultValue: "here" },
      ],
    }),
  ],
});

type Picking = Extract<Asked, { ask: "pick" }>;

function picking(session: Session): Picking {
  const asked = askedOf(session, catalog);
  if (asked.ask !== "pick") {
    throw new Error(`"${asked.ask}" is asked`);
  }
  return asked;
}

/** Answers with the first category, app and entry until something is picked. */
function pick(start: Session, name: string): Session {
  let session = start;
  for (let step = 0; step < 6; step++) {
    const asked = picking(session);
    const item = asked.answers.sections.flatMap(({ items }) => items).find((candidate) => candidate.row.id === name);
    if (item) {
      return pickItem(session, asked, item, catalog);
    }
    const [category] = asked.answers.categories;
    session = category ? openCategory(session, asked, category) : openModule(session, asked, asked.answers.modules[0]);
  }
  throw new Error(`"${name}" was never offered`);
}

describe("askedOf", () => {
  test("starts with what starts it, then what should happen, then nothing", () => {
    const start = startSession(null);
    expect(picking(start).title).toBe("What starts it?");
    const triggered = pick(start, "arrives");
    expect(picking(triggered).title).toBe("What should happen?");
    expect(askedOf(pick(triggered, "wave"), catalog)).toMatchObject({ ask: "stop", nodeId: "wave", isFinished: true });
  });

  test("asks which app, then what happens there", () => {
    const start = startSession(null);
    const [category] = picking(start).answers.categories;
    const inside = openCategory(start, picking(start), category);
    expect(picking(inside).title).toBe("Which app?");
    const [acme] = picking(inside).answers.modules;
    expect(acme.name).toBe("Acme");
    expect(picking(openModule(inside, picking(inside), acme)).title).toBe("What happens?");
  });

  test("asks for a setting the new step needs", () => {
    const session = pick(pick(startSession(null), "arrives"), "say");
    expect(askedOf(session, catalog)).toMatchObject({
      ask: "setting",
      nodeId: "say",
      title: "Message",
      setting: { field: { id: "message" } },
    });
  });

  test("asks about a setting with a default when it is worth asking", () => {
    const triggered = pick(startSession(null), "arrives");
    const asked = picking(triggered);
    const [say] = catalog.items.filter((item) => item.row.id === "say");
    const session = pickItem(triggered, asked, say, catalog, (field) => field.id === "where");
    expect(askedOf(session, catalog)).toMatchObject({ ask: "setting", setting: { field: { id: "where" } } });
    expect(askedOf(carryOn(session, "say"), catalog)).toMatchObject({ setting: { field: { id: "message" } } });
  });

  test("lays out a stop that is pressed, then goes on with what is needed", () => {
    const session = pick(pick(startSession(null), "arrives"), "say");
    const looking = openStop(session, "trigger");
    expect(askedOf(looking, catalog)).toMatchObject({ ask: "stop", nodeId: "trigger", isFinished: false });
    expect(askedOf(carryOn(looking, "trigger"), catalog)).toMatchObject({ ask: "setting", nodeId: "say" });
  });

  test("asks what it is about first where there is more than fits", () => {
    const topics = ["follow.received", "stream", "bits.cheered"];
    const triggers = topics.flatMap((topic) => [1, 2, 3].map((n) => triggerRow(`${topic} ${n}`, { topic })));
    const crowded = builderCatalog({ triggers, actions: [] });
    let session = startSession(null);
    const titles: string[] = [];
    for (let asked = askedOf(session, crowded) as Picking; ; asked = askedOf(session, crowded) as Picking) {
      titles.push(asked.title);
      const { categories, modules } = asked.answers;
      if (categories.length + modules.length === 0) {
        break;
      }
      session =
        categories.length > 0 ? openCategory(session, asked, categories[0]) : openModule(session, asked, modules[0]);
    }
    expect(titles).toEqual(["What starts it?", "Which app?", "What is it about?", "What happens?"]);
  });

  test("follows a layout it has never seen", () => {
    const other = builderCatalog(
      { triggers: [triggerRow("arrives", { builtIn: true })], actions: [] },
      [],
      OTHER_CONTRACT
    );
    const start = startSession(null);
    const asked = askedOf(start, other) as Picking;
    const inside = askedOf(openCategory(start, asked, asked.answers.categories[0]), other) as Picking;
    expect(inside.answers.sections.flatMap(({ items }) => items).map((item) => item.label)).toEqual(["arrives"]);
  });
});

describe("goBack", () => {
  test("returns through every question, undoing what each answer changed", () => {
    const start = startSession(null);
    const triggered = pick(start, "arrives");
    const done = pick(triggered, "wave");
    let session: Session | undefined = done;
    const trees = [];
    while (session) {
      trees.push(session.tree?.steps.length ?? null);
      session = goBack(session);
    }
    expect(trees[0]).toBe(1);
    expect(trees).toContain(0);
    expect(trees.at(-1)).toBeNull();
    expect(goBack(start)).toBeUndefined();
  });
});

describe("searchItems", () => {
  const asked = picking(pick(startSession(null), "arrives"));
  const found = (text: string) => searchItems(catalog, asked, text);

  test("finds by name, description or app, only among what is being picked", () => {
    expect(found("wave").map((item) => item.label)).toEqual(["wave"]);
    expect(found("viewers TALKS").map((item) => item.label)).toEqual(["say"]);
    expect(found("acme")).toHaveLength(2);
    expect(found("arrives")).toEqual([]);
    expect(found("  ")).toEqual([]);
  });

  test("stays inside an app once one is chosen", () => {
    const [app] = catalog.items.map((item) => item.module);
    expect(searchItems(catalog, { ...asked, app }, "wave")).toHaveLength(1);
    expect(searchItems(catalog, { ...asked, app: { id: "other", name: "Other" } }, "wave")).toEqual([]);
  });
});

describe("withOpening", () => {
  const said = (session: Session) => {
    const { tree } = session;
    const opening = openingOf(askedOf(session, catalog));
    const story = tree && storyOf(tree, catalog);
    const shown = opening ? withOpening(story, tree, opening) : story;
    if (!shown) {
      throw new Error("there is nothing to tell");
    }
    return tell(shown)
      .map((piece) => piece.text)
      .join("");
  };

  test("leaves a gap where the answer goes", () => {
    const start = startSession(null);
    expect(said(start)).toBe("When …");
    const triggered = pick(start, "arrives");
    expect(said(triggered)).toBe("When someone arrives, …");
    expect(said(pick(triggered, "wave"))).toBe("When someone arrives, wave.");
  });

  test("says what the category is about while choosing in it", () => {
    const start = startSession(null);
    const [category] = picking(start).answers.categories;
    expect(said(openCategory(start, picking(start), category))).toBe(`When ${category.phrase}…`);
  });

  test("puts the gap between the steps around it, and inside a condition", () => {
    const wave = (id: string) => ({ type: "action" as const, id, action: "wave", parameters: {} });
    const check = { field: "${trigger.data.x}", operator: "eq" as const, value: 1 };
    const { tree } = pick(startSession(null), "arrives");
    if (!tree) {
      throw new Error("no tree");
    }
    const steps = [
      wave("a"),
      { type: "condition" as const, id: "c", conditions: [check], thenBranch: [wave("b")], elseBranch: [] },
    ];
    const full = { ...tree, steps };
    const shown = (path: Parameters<typeof withOpening>[2]["place"]) =>
      withOpening(storyOf(full, catalog), full, { kind: "action", place: path });
    expect(shown({ path: null, index: 1 }).steps.map((stop) => stop.open ?? stop.nodeId)).toEqual(["a", true, "c"]);
    const inNo = shown({ path: { parentId: "c", branch: "elseBranch" }, index: 0 }).steps[1];
    expect(inNo.no?.map((stop) => stop.open)).toEqual([true]);
    expect(inNo.yes?.map((stop) => stop.nodeId)).toEqual(["b"]);
    const empty = { ...tree, steps: [{ ...steps[1], thenBranch: [] }, wave("d")] as WorkflowTree["steps"] };
    expect(sentenceOf(empty, catalog)).toEndWith(", … Either way, wave.");
  });
});

describe("a wait", () => {
  const waiting = (): Session => {
    const { tree } = pick(startSession(null), "arrives");
    return startSession(tree && addWait(tree, { path: null, index: 0 }));
  };

  test("asks what to wait for, then the event, then what comes after", () => {
    const start = waiting();
    expect(askedOf(start, catalog)).toMatchObject({ ask: "waitFor", nodeId: "wait" });
    const until = openSetting(start, "wait", WAIT_SETTINGS.event);
    expect(picking(until)).toMatchObject({ title: "Wait until what happens?", target: { pick: "wait" } });
    expect(openingOf(picking(until))).toBeNull();
    const waited = pick(until, "arrives");
    expect(picking(waited).title).toBe("What should happen?");
    expect(askedOf(openSetting(waited, "wait", WAIT_SETTINGS.ifNot), catalog).title).toBe("What if it doesn't happen?");
  });
});

test("asks for a check by what it looks at, then by what it compares with", () => {
  const { tree } = pick(startSession(null), "arrives");
  const start = startSession(tree && addCondition(tree, { path: null, index: 0 }));
  expect(askedOf(start, catalog)).toMatchObject({ ask: "subject", nodeId: "condition", index: 0 });
  if (!start.tree) {
    throw new Error("nothing starts it");
  }
  const looked = answerCheck(start.tree, "condition", 0, { field: "${trigger.data.name}", operator: "eq" }, catalog);
  expect(askedOf(startSession(looked), catalog)).toMatchObject({ ask: "compare", detail: { label: "their name" } });
  expect(askedOf(openSubject(startSession(looked), "condition", 0), catalog).ask).toBe("subject");
});

test("a new automation can start in one category, with everything one step back", () => {
  const session = startSession(null, "raids" as CategoryId);
  expect(session.cursor).toMatchObject({ at: "browse", category: "raids" });
  expect(goBack(session)).toMatchObject({ tree: null, cursor: { at: "next" } });
});
