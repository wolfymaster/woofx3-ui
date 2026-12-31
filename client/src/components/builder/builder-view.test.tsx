import { describe, expect, test } from "bun:test";
import { useState } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import type { WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";
import { builderCatalog } from "@/lib/builder/catalog";
import { type Session, startSession } from "@/lib/builder/session";
import { BuilderView } from "./builder-view";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = (id: string, more: object = {}) => ({
  id,
  name: id,
  description: "",
  canonicalRef: id,
  icon: "Bell",
  moduleName: "acme",
  moduleLabel: "Acme",
  builtIn: false,
  ...more,
});

const catalog = builderCatalog({
  triggers: [
    row("arrives", { event: "acme.arrives", sentence: "someone arrives" }),
  ] as unknown as WorkflowCatalogTrigger[],
  actions: Array.from({ length: 12 }, (_, n) =>
    row(`trick-${n}`, { handlerType: `trick-${n}`, sentence: `do trick ${n}` })
  ) as unknown as WorkflowCatalogAction[],
});

function show(onLeave: () => void = () => undefined): ReactTestRenderer {
  function Page() {
    const [session, setSession] = useState<Session>(startSession(null));
    return <BuilderView session={session} catalog={catalog} names={{}} onChange={setSession} onLeave={onLeave} />;
  }
  let renderer: ReactTestRenderer | undefined;
  act(() => {
    renderer = create(<Page />);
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
    expect(sentence(renderer)).toBe("When someone arrives, …");
    expect(title(renderer)).toBe("What should happen?");
    openApp(renderer);
    press(byTestId(renderer, "answer-trick-3"));
    expect(sentence(renderer)).toBe("When someone arrives, do trick 3.");
  });

  test("offers a box to find one among many", () => {
    const renderer = show();
    openApp(renderer);
    press(byTestId(renderer, "answer-arrives"));
    openApp(renderer);
    expect(answers(renderer)).toHaveLength(12);
    act(() => byTestId(renderer, "builder-find").props.onChange({ target: { value: "trick-11" } }));
    expect(answers(renderer).map(words)).toEqual(["trick-11"]);
  });

  test("searches everything at once, and back returns to the choices", () => {
    const renderer = show();
    press(byTestId(renderer, "builder-search"));
    act(() => byTestId(renderer, "builder-search-text").props.onChange({ target: { value: "arr" } }));
    expect(answers(renderer).map(words)).toEqual(["arrivesAcme"]);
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
