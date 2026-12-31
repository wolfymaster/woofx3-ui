import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { useState } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope } from "@/engine/types";
import { type BuilderCatalog, builderCatalog } from "@/lib/builder/catalog";
import { addCondition, addWait } from "@/lib/builder/question";
import { type Session, startSession } from "@/lib/builder/session";
import { actionRow, triggerRow } from "@/lib/builder/test-rows";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { BuilderView } from "./builder-view";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const catalog = builderCatalog({
  triggers: [
    triggerRow("arrives", {
      sentence: "someone arrives with {friends}",
      configFields: [{ id: "friends", label: "Friends", type: "number", operators: ["gte", "eq"], unit: "friends" }],
      emits: [
        { path: "name", type: "string", label: "their name" },
        { path: "raw", type: "string" },
        { path: "hue", type: "string", label: "their color" },
      ],
    }),
  ],
  actions: [
    actionRow("say", {
      sentence: "say {message}",
      configFields: [{ id: "message", label: "Message", type: "text", required: true }],
    }),
    actionRow("fade", {
      sentence: "fade over {time}",
      configFields: [{ id: "time", label: "How long", type: "number", unit: "seconds", required: true, min: 1 }],
    }),
    actionRow("glow", {
      sentence: "glow {color}",
      configFields: [
        {
          id: "color",
          label: "Which color",
          type: "select",
          required: true,
          options: [
            { value: "r", label: "Red" },
            { value: "b", label: "Blue" },
          ],
        },
      ],
    }),
    ...Array.from({ length: 12 }, (_, n) => actionRow(`trick-${n}`, { sentence: `do trick ${n}` })),
  ],
});

/** A dropdown in a form sets a hidden select, for which it reaches for the browser's own class. */
class HTMLSelectElement {
  set value(_: string) {}
}
const before = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: { HTMLSelectElement, clearTimeout, setTimeout },
  });
});
afterAll(() => {
  if (before) {
    Object.defineProperty(globalThis, "window", before);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

/** As much of an element as the components reach for. */
const NODE = { focus: () => undefined, closest: () => null, querySelector: () => null, parentElement: null };

/** What the questions read from the engine, for an instance with nothing set up. */
const engine = {
  requests: {
    useCorrelated: () => ({
      correlationKey: null,
      start: () => undefined,
      clear: () => undefined,
      event: null,
      failure: null,
    }),
  },
  moduleResources: {
    useKindInstances: () => [],
    useKind: () => null,
    useCreateRequest: () => () => Promise.reject(new Error("nothing is made here")),
  },
  scenes: { useScenes: () => [], useAlertWidgetNames: () => [] },
  commands: { useCommands: () => [] },
} satisfies { [Group in keyof EngineGateway]?: Partial<EngineGateway[Group]> };
const gateway = engine as unknown as EngineGateway;

function show(
  onLeave: () => void = () => undefined,
  tree: WorkflowTree | null = null,
  offered: BuilderCatalog = catalog
): ReactTestRenderer {
  function Page() {
    const [session, setSession] = useState<Session>(startSession(tree));
    return (
      <BuilderView
        session={session}
        catalog={offered}
        names={{}}
        onChange={setSession}
        onLook={() => undefined}
        onLeave={onLeave}
      />
    );
  }
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = create(
      <EngineGatewayProvider gateway={gateway}>
        <EngineScopeProvider scope={{ instanceId: null } as EngineScope}>
          <Page />
        </EngineScopeProvider>
      </EngineGatewayProvider>,
      { createNodeMock: () => NODE }
    );
  });
  if (!renderer) {
    throw new Error("nothing rendered");
  }
  return renderer;
}

const words = (node: ReactTestInstance): string =>
  node.children.map((child) => (typeof child === "string" ? child : words(child))).join("");
const byTestId = (renderer: ReactTestRenderer, id: string) =>
  renderer.root.find((node) => typeof node.type === "string" && node.props["data-testid"] === id);
const answers = (renderer: ReactTestRenderer) =>
  renderer.root.findAll((node) => node.type === "button" && String(node.props["data-testid"]).startsWith("answer-"));
const press = (node: ReactTestInstance) => act(() => node.props.onClick());
const sentence = (renderer: ReactTestRenderer) => words(byTestId(renderer, "builder-sentence"));
const title = (renderer: ReactTestRenderer) => words(renderer.root.findByType("h2"));

/** Opens the only category and the only app, which is where everything here is listed. */
function openApp(renderer: ReactTestRenderer) {
  press(answers(renderer)[0]);
  press(answers(renderer)[0]);
}

describe("BuilderView", () => {
  test("builds an alert one answer at a time, and says it as it grows", () => {
    const renderer = show();
    expect(sentence(renderer)).toBe("When …");
    openApp(renderer);
    press(byTestId(renderer, "answer-arrives"));
    expect(sentence(renderer)).toBe("When someone arrives with any friends, …");
    expect(title(renderer)).toBe("What should happen?");
    openApp(renderer);
    press(byTestId(renderer, "answers-show-all"));
    press(byTestId(renderer, "answer-trick-3"));
    expect(sentence(renderer)).toBe("When someone arrives with any friends, do trick 3.");
  });

  test("offers a box to find one among many", () => {
    const renderer = show();
    openApp(renderer);
    press(byTestId(renderer, "answer-arrives"));
    openApp(renderer);
    expect(answers(renderer)).toHaveLength(8);
    press(byTestId(renderer, "answers-show-all"));
    expect(answers(renderer)).toHaveLength(15);
    act(() => byTestId(renderer, "builder-find").props.onChange({ target: { value: "trick-11" } }));
    expect(answers(renderer).map(words)).toEqual(["trick-11"]);
  });

  test("divides an app with many entries into groups that say what is in them", () => {
    const topics = ["follow.received", "stream", "bits.cheered"];
    const triggers = topics.flatMap((topic) => [1, 2, 3].map((n) => triggerRow(`${topic} ${n}`, { category: topic })));
    const renderer = show(undefined, null, builderCatalog({ triggers, actions: [] }));
    openApp(renderer);
    const groups = answers(renderer).map(words);
    expect(groups).toHaveLength(3);
    expect(groups.some((group) => group.endsWith("bits.cheered 1, bits.cheered 2 and 1 more"))).toBe(true);
    press(answers(renderer)[0]);
    expect(answers(renderer)).toHaveLength(3);
  });

  test("shows what fits on one screen under what each is about", () => {
    const triggers = ["stream", "follow.received"].map((topic) => triggerRow(topic, { category: topic }));
    const renderer = show(undefined, null, builderCatalog({ triggers, actions: [] }));
    openApp(renderer);
    const groups = renderer.root.findAll(
      (node) => node.type === "section" && node.props["data-testid"] === "answer-group"
    );
    expect(groups.map(words)).toEqual(["Follows and visitsfollow.received", "My streamstream"]);
  });

  test("searches everything at once, and back returns to the choices", () => {
    const renderer = show();
    press(byTestId(renderer, "builder-search"));
    act(() => byTestId(renderer, "builder-search-text").props.onChange({ target: { value: "arr" } }));
    expect(answers(renderer).map(words)).toEqual(["arrivesAcme, Everything else"]);
    press(byTestId(renderer, "builder-back"));
    expect(title(renderer)).toBe("What starts it?");
    press(byTestId(renderer, "builder-search"));
    act(() => byTestId(renderer, "builder-search-text").props.onChange({ target: { value: "arr" } }));
    press(byTestId(renderer, "answer-arrives"));
    expect(title(renderer)).toBe("What should happen?");
  });

  test("goes back one question at a time, then leaves", () => {
    let left = 0;
    const renderer = show(() => {
      left++;
    });
    press(answers(renderer)[0]);
    press(byTestId(renderer, "builder-back"));
    expect(title(renderer)).toBe("What starts it?");
    expect(left).toBe(0);
    press(byTestId(renderer, "builder-back"));
    expect(left).toBe(1);
  });
});

const arrives: WorkflowTree = {
  trigger: { type: "trigger", id: "trigger", event: "acme.arrives", ref: "arrives", conditions: [] },
  steps: [],
};
const change = (renderer: ReactTestRenderer, id: string, value: string) =>
  act(() => byTestId(renderer, id).props.onChange({ target: { value } }));
const use = (renderer: ReactTestRenderer) =>
  act(() =>
    byTestId(renderer, "answer-form").props.onSubmit({
      preventDefault: () => undefined,
      currentTarget: { querySelector: () => null },
    })
  );
const doing = (action: string): WorkflowTree => ({
  ...arrives,
  steps: [{ type: "action", id: action, action, ref: action, parameters: {} }],
});

describe("settings", () => {
  test("types a text with what the alert knows in it", () => {
    const renderer = show(undefined, doing("say"));
    expect(title(renderer)).toBe("Message");
    expect(byTestId(renderer, "answer-use").props.disabled).toBe(true);
    change(renderer, "answer-text", "Hi");
    press(byTestId(renderer, "detail-their name"));
    expect(byTestId(renderer, "answer-text").props.value).toBe("Hi {their name}");
    use(renderer);
    expect(sentence(renderer)).toBe("When someone arrives with any friends, say “Hi {their name}”.");
    press(byTestId(renderer, "word-say-message"));
    expect(byTestId(renderer, "answer-text").props.value).toBe("Hi {their name}");
  });

  test("picks from a list, or takes what the alert knows", () => {
    const renderer = show(undefined, doing("glow"));
    expect(answers(renderer).map(words)).toEqual(["Red", "Blue"]);
    press(byTestId(renderer, "answer-b"));
    expect(sentence(renderer)).toBe("When someone arrives with any friends, glow Blue.");
    press(byTestId(renderer, "setting-color"));
    press(byTestId(renderer, "detail-their color"));
    expect(sentence(renderer)).toBe("When someone arrives with any friends, glow their color.");
  });

  test("keeps details without a plain name behind More details", () => {
    const renderer = show(undefined, doing("glow"));
    const chips = () => words(byTestId(renderer, "detail-chips"));
    expect(chips()).toBe("Or useTheir nameTheir colorMore details");
    press(byTestId(renderer, "more-details"));
    expect(chips()).toBe("Or useTheir nameRawTheir color");
  });

  test("refuses a number the step cannot take, and says why", () => {
    const renderer = show(undefined, doing("fade"));
    change(renderer, "answer-number-0", "0");
    expect(words(byTestId(renderer, "answer-problem"))).toBe("Choose 1 or more.");
    use(renderer);
    expect(title(renderer)).toBe("How long");
    change(renderer, "answer-number-0", "3");
    use(renderer);
    expect(sentence(renderer)).toBe("When someone arrives with any friends, fade over 3 seconds.");
  });

  test("narrows down what starts it, and opens it up again", () => {
    const renderer = show(undefined, doing("trick-1"));
    press(byTestId(renderer, "word-trigger-friends"));
    change(renderer, "answer-number-0", "5");
    use(renderer);
    expect(sentence(renderer)).toBe("When someone arrives with 5 friends or more, do trick 1.");
    press(byTestId(renderer, "word-trigger-friends"));
    press(byTestId(renderer, "answer-without"));
    expect(sentence(renderer)).toBe("When someone arrives with any friends, do trick 1.");
  });
});

describe("conditions and waits", () => {
  const top = { path: null, index: 0 };

  test("asks what a condition looks at, then what it compares with", () => {
    const renderer = show(undefined, addCondition(doing("trick-1"), top));
    expect(title(renderer)).toBe("Only if what?");
    press(byTestId(renderer, "answer-${trigger.data.name}"));
    expect(title(renderer)).toBe("Only if their name…");
    expect(byTestId(renderer, "answer-use").props.disabled).toBe(true);
    change(renderer, "input-condition-value-0", "Sam");
    use(renderer);
    expect(sentence(renderer)).toContain("if their name is “Sam”");
  });

  test("waits for a set time", () => {
    const renderer = show(undefined, addWait(doing("trick-1"), top));
    press(byTestId(renderer, "answer-time"));
    use(renderer);
    expect(sentence(renderer)).toBe("When someone arrives with any friends, wait 5 seconds, then do trick 1.");
  });

  test("waits for something, and does something else when it doesn't happen", () => {
    const renderer = show(undefined, addWait(doing("trick-1"), top));
    press(byTestId(renderer, "answer-event"));
    openApp(renderer);
    press(byTestId(renderer, "answer-arrives"));
    press(byTestId(renderer, "setting-@enough"));
    press(byTestId(renderer, "answer-count"));
    change(renderer, "answer-number-0", "3");
    use(renderer);
    expect(sentence(renderer)).toContain("wait until someone arrives with any friends 3 times, then do trick 1");
    press(byTestId(renderer, "setting-@ifNot"));
    press(byTestId(renderer, "answer-somethingElse"));
    use(renderer);
    expect(title(renderer)).toBe("What should happen?");
    openApp(renderer);
    press(byTestId(renderer, "answer-trick-2"));
    expect(sentence(renderer)).toContain("do trick 1. Otherwise, do trick 2.");
  });
});

describe("changing steps", () => {
  test("removes a step and brings it back", () => {
    const { trigger, steps } = doing("trick-1");
    const renderer = show(undefined, { trigger, steps: [...steps, ...doing("trick-2").steps] });
    press(byTestId(renderer, "stop-trick-1"));
    press(byTestId(renderer, "answer-remove"));
    expect(sentence(renderer)).toBe("When someone arrives with any friends, do trick 2.");
    press(byTestId(renderer, "builder-undo"));
    expect(sentence(renderer)).toBe("When someone arrives with any friends, do trick 1, then do trick 2.");
  });

  test("waits first, where a step is picked", () => {
    const renderer = show(undefined, arrives);
    press(byTestId(renderer, "change-wait"));
    expect(title(renderer)).toBe("Wait for what?");
  });

  test("offers nothing but an action in place of one", () => {
    const renderer = show(undefined, doing("trick-1"));
    press(byTestId(renderer, "stop-trick-1"));
    press(byTestId(renderer, "answer-replace"));
    expect(title(renderer)).toBe("What should happen?");
    expect(renderer.root.findAllByProps({ "data-testid": "change-wait" })).toHaveLength(0);
  });
});
