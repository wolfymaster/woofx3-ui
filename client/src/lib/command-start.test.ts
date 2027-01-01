import { expect, test } from "bun:test";
import { builderCatalog } from "@/lib/builder/catalog";
import { detailsBefore } from "@/lib/builder/scope";
import { sentenceOf } from "@/lib/builder/sentence";
import { actionRow, triggerRow } from "@/lib/builder/test-rows";
import { withCommandStart } from "@/lib/command-start";
import { commandFlow } from "@/lib/command-steps";

// The installed entry covers every command, as the real one does.
const installed = builderCatalog({
  triggers: [triggerRow("any", { event: "command.*.invoked", sentence: "any command is used" })],
  actions: [actionRow("wave", { sentence: "wave" })],
});

function open(word: string, input: string) {
  const flow = commandFlow(word, [], [{ action: "wave", parameters: {} }]);
  if (!flow.editable) {
    throw new Error(flow.reason);
  }
  return { tree: flow.tree, catalog: withCommandStart(installed, flow.tree.trigger.event, input) };
}

test.each([
  ["hug", "hug", "When someone types !hug, wave."],
  ["hug", "hug {who} {why}", "When someone types !hug, who and why, wave."],
  // The word can change while it is edited; the steps keep the event they were opened with.
  ["hug", "cuddle", "When someone types !cuddle, wave."],
  ["", "", "When someone types a command, wave."],
])("%s typed as %s", (word, input, sentence) => {
  const { tree, catalog } = open(word, input);
  expect(sentenceOf(tree, catalog, {})).toBe(sentence);
});

test("the steps can use who typed it, and each input by its name", () => {
  const { tree, catalog } = open("sr", "sr {songTitle}");
  const details = detailsBefore(tree, tree.steps[0].id, catalog);
  expect(details).toContainEqual(expect.objectContaining({ ref: "${trigger.data.chatter}", label: "chatter" }));
  expect(details).toContainEqual(
    expect.objectContaining({ ref: "${trigger.data.variables.songTitle}", label: "songTitle" })
  );
});

test("it is not something to pick", () => {
  expect(withCommandStart(installed, "command.hug.invoked", "hug").items).toEqual(installed.items);
});
