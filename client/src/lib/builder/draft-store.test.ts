import { describe, expect, test } from "bun:test";
import { type DraftStorage, draftKey, keepDraft, readDraft, resumeSession } from "./draft-store";
import { openStop, startSession } from "./session";

function memory(): DraftStorage {
  const held = new Map<string, string>();
  return {
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => void held.set(key, value),
    removeItem: (key) => void held.delete(key),
  };
}
const tree = {
  trigger: { type: "trigger" as const, id: "trigger", event: "acme.arrives", ref: "arrives", conditions: [] },
  steps: [],
};
const KEY = draftKey("one", "alert");

describe("drafts", () => {
  test("pick up at the same question, from the same revision", () => {
    const storage = memory();
    const session = openStop(startSession(tree), "trigger");
    expect(keepDraft(storage, KEY, session, 4)).toBe(true);
    const draft = readDraft(storage, KEY);
    expect(draft?.revision).toBe(4);
    expect(draft && resumeSession(draft)).toEqual({ tree, cursor: { at: "stop", nodeId: "trigger" }, past: [] });
  });

  test("are kept apart by engine and by alert", () => {
    const keys = [draftKey("one", null), draftKey("two", null), KEY, draftKey("one", "other")];
    expect(new Set(keys).size).toBe(4);
  });

  test("are dropped when nothing has been chosen", () => {
    const storage = memory();
    keepDraft(storage, KEY, startSession(tree));
    keepDraft(storage, KEY, startSession(null));
    expect(readDraft(storage, KEY)).toBeNull();
  });

  test.each(["{", "null", "{}", '{"tree":{"steps":[]},"cursor":{"at":"next"}}'])("ignores %s", (kept) => {
    const storage = memory();
    storage.setItem(KEY, kept);
    expect(readDraft(storage, KEY)).toBeNull();
  });

  test("say when the browser has no room", () => {
    const full = {
      ...memory(),
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(keepDraft(full, KEY, startSession(tree))).toBe(false);
  });
});
