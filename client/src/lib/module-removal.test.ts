import { describe, expect, test } from "bun:test";
import type { ModuleRemovalItem, ModuleRemovalPlan } from "@woofx3/api";
import {
  choiceFor,
  defaultAction,
  itemKey,
  outcomeText,
  removalAnswers,
  removalSummary,
  savedDataText,
} from "./module-removal";

const untouchedByModule: ModuleRemovalItem = {
  type: "workflow",
  id: "w1",
  name: "Big tip",
  fromModule: true,
  usesTrigger: false,
  moduleSteps: 0,
  totalSteps: 2,
  moduleWidgets: 0,
  canKeepWithoutSteps: false,
};
const someSteps = { ...untouchedByModule, id: "w2", moduleSteps: 2, totalSteps: 5, canKeepWithoutSteps: true };
const itsTrigger = { ...untouchedByModule, id: "w3", usesTrigger: true };

const plan: ModuleRemovalPlan = {
  items: [untouchedByModule, someSteps],
  untouched: 13,
  overlays: [{ id: "s1", name: "Starting soon" }],
  instances: [],
  hasSavedValues: false,
  usedByModules: [],
};

describe("module removal", () => {
  test("nothing is removed, or stopped, unless it is picked", () => {
    expect(defaultAction(untouchedByModule)).toBe("keep");
    expect(defaultAction(someSteps)).toBe("keep_without_steps");
    expect(removalAnswers(plan, new Map(), false)).toEqual({
      decisions: [
        { type: "workflow", id: "w1", action: "keep" },
        { type: "workflow", id: "w2", action: "keep_without_steps" },
      ],
      deleteSavedData: false,
    });
  });

  test("a pick belongs to one item of one type", () => {
    const choices = new Map([[itemKey({ type: "command", id: "w1" }), "remove" as const]]);
    expect(choiceFor(untouchedByModule, choices)).toBe("keep");
    expect(choiceFor({ ...untouchedByModule, type: "command" }, choices)).toBe("remove");
  });

  test.each([
    [untouchedByModule, "keep", "Stays as it is. It doesn't need Hype Board."],
    [itsTrigger, "keep", "Hype Board starts it. Switched off until you reinstall."],
    [someSteps, "keep_without_steps", "2 of its 5 steps use Hype Board. The rest keeps working."],
    [someSteps, "keep", "2 of its 5 steps use Hype Board. Switched off until you reinstall."],
    [
      { ...untouchedByModule, moduleSteps: 1, totalSteps: 1 },
      "keep",
      "Its only step uses Hype Board. Switched off until you reinstall.",
    ],
    [{ ...untouchedByModule, moduleWidgets: 1 }, "keep", "Stays. Its alert plays without Hype Board's design."],
    [someSteps, "remove", "Deleted. You can't undo this."],
  ] as const)("says what happens to it (%#)", (item, action, text) => {
    expect(outcomeText(item, action, "Hype Board")).toBe(text);
  });

  test("the summary counts what goes and what is the streamer's", () => {
    expect(removalSummary(plan)).toBe("13 things it added go with it. These 3 are yours, so you choose.");
    expect(removalSummary({ ...plan, items: [], overlays: [], untouched: 1 })).toBe("1 thing it added goes with it.");
    expect(removalSummary({ ...plan, items: [], untouched: 0 })).toBe("This one is yours and stays.");
    expect(removalSummary({ ...plan, items: [], overlays: [], untouched: 0 })).toBe("Nothing of yours uses it.");
  });

  test("saved data is named only when there is some", () => {
    expect(savedDataText(plan)).toBeNull();
    expect(savedDataText({ ...plan, hasSavedValues: true })).toBe("its settings and saved values");
    const instances = ["Points", "Wheel", "Deaths", "Wins"].map((name) => ({ kind: "counter", name }));
    expect(savedDataText({ ...plan, instances })).toBe("Points, Wheel, Deaths and 1 more");
  });
});
