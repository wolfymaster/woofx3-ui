import { describe, expect, test } from "bun:test";
import type { ChatCommand, ModuleCommandConflict } from "@/engine/types";
import { type ConflictChoice, decisionsFrom, renameProblem } from "./command-conflicts";

const song: ModuleCommandConflict = {
  manifestId: "sr",
  name: "Song request",
  command: "song",
  commandId: "c-1",
  ownerModuleId: "",
};
const skip: ModuleCommandConflict = { ...song, manifestId: "skip", command: "skip", commandId: "c-2" };
const commands = [{ command: "song" }, { command: "skip" }, { command: "hug" }] as ChatCommand[];

function choices(entries: Record<string, ConflictChoice>): Map<string, ConflictChoice> {
  return new Map(Object.entries(entries));
}

describe("decisionsFrom", () => {
  test("waits until every conflict has an answer", () => {
    expect(decisionsFrom([song, skip], choices({ sr: { action: "append", renameTo: "" } }), commands)).toBeNull();
  });

  test("names the command each answer is about, and the new name as it is stored", () => {
    const picked = choices({
      sr: { action: "overwrite", renameTo: "left over" },
      skip: { action: "rename", renameTo: " !NextSong " },
    });
    expect(decisionsFrom([song, skip], picked, commands)).toEqual([
      { manifestId: "sr", commandId: "c-1", action: "overwrite" },
      { manifestId: "skip", commandId: "c-2", action: "rename", renameTo: "nextsong" },
    ]);
  });

  test("a rename that cannot work is not an answer", () => {
    expect(decisionsFrom([song], choices({ sr: { action: "rename", renameTo: "hug" } }), commands)).toBeNull();
  });
});

describe("renameProblem", () => {
  test.each([
    ["", "Use one word, without spaces or the characters . * >"],
    ["two words", "Use one word, without spaces or the characters . * >"],
    ["!HUG", "!hug is already taken."],
    ["song", "!song is already taken."],
    ["play", null],
  ])("%p", (name, problem) => {
    expect(renameProblem(name, song, commands)).toBe(problem);
  });
});
