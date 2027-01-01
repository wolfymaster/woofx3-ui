import { expect, test } from "bun:test";
import { emptyCommand, storedCommandSteps } from "@/lib/command-drafts";
import { commandFlow } from "@/lib/command-steps";

test("the stored steps are the ones a draft was opened with, whatever it holds by now", () => {
  const stored = { ...emptyCommand, flow: commandFlow("hug", [], [{ action: "wave", parameters: {} }]) };
  const draft = { value: emptyCommand, baseline: JSON.stringify(stored) };
  expect(storedCommandSteps(draft)).toMatchObject([{ type: "action", action: "wave" }]);
  const unreadable = { ...emptyCommand, flow: { editable: false as const, reason: "side by side" } };
  expect(storedCommandSteps({ ...draft, baseline: JSON.stringify(unreadable) })).toEqual([]);
});
