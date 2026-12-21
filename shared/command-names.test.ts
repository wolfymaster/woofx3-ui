import { describe, expect, test } from "bun:test";
import { commandWordKey, duplicateCommandMessage, findCommandWithSameWord } from "./command-names";

const EXISTING = [
  { id: "a", command: "hello" },
  { id: "b", command: "Socials" },
];

describe("commandWordKey", () => {
  test.each([
    ["hello", "hello"],
    ["Hello", "hello"],
    ["!Hello", "hello"],
    ["  hello  ", "hello"],
    ["hello {name}", "hello"],
  ])("%j is %j", (raw, key) => {
    expect(commandWordKey(raw)).toBe(key);
  });
});

describe("findCommandWithSameWord", () => {
  test.each([
    ["the same word", "hello", null, "a"],
    ["another case", "HELLO", null, "a"],
    ["a stored word in another case", "socials", null, "b"],
    ["a different word", "bye", null, undefined],
    ["the command being saved", "hello", "a", undefined],
    ["another command when saving one", "hello", "b", "a"],
  ])("%s", (_name, command, savingId, expectedId) => {
    expect(findCommandWithSameWord(EXISTING, command, savingId)?.id).toBe(expectedId);
  });

  test("the message names the existing command", () => {
    expect(duplicateCommandMessage({ command: "Hello" })).toBe(
      "You already have a command called !hello. Pick a different name."
    );
  });
});
