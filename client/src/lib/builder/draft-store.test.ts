import { describe, expect, test } from "bun:test";
import { builderCatalog } from "./catalog";
import { type DraftStorage, draftKey, keepDraft, readDraft, resumeSession } from "./draft-store";
import { openStop, startSession } from "./session";
import { actionRow, triggerRow } from "./test-rows";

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
const catalog = builderCatalog({ triggers: [triggerRow("arrives")], actions: [actionRow("wave")] });
const KEY = draftKey("one", "alert");

describe("drafts", () => {
  test("of something new are kept apart by where it was started, and one that is saved has only one", () => {
    const keys = [draftKey("one", null), draftKey("one", null, "blue"), draftKey("one", null, "red")];
    expect(new Set(keys).size).toBe(3);
    expect(draftKey("one", null)).toBe("alert-draft.one.new");
    expect(draftKey("one", "alert", "blue")).toBe(draftKey("one", "alert"));
  });

  test("pick up at the same question, from the same revision", () => {
    const storage = memory();
    const session = openStop(startSession(tree), "trigger");
    keepDraft(storage, KEY, { tree, cursor: session.cursor, revision: 4 });
    const draft = readDraft(storage, KEY);
    expect(draft?.revision).toBe(4);
    expect(draft && resumeSession(draft, catalog)).toEqual({
      tree,
      cursor: { at: "stop", nodeId: "trigger" },
      past: [],
    });
  });

  test("pick up at the next question when an app took their place with it", () => {
    const cursor = { at: "setting", nodeId: "trigger", fieldId: "gone" } as const;
    expect(resumeSession({ tree, cursor }, catalog)).toEqual({ tree, cursor: { at: "next" }, past: [] });
  });

  test("are kept apart by engine and by alert", () => {
    const keys = [draftKey("one", null), draftKey("two", null), KEY, draftKey("one", "other")];
    expect(new Set(keys).size).toBe(4);
  });

  test.each(["{", "null", "{}", '{"tree":{"steps":[]},"cursor":{"at":"next"}}'])("ignores %s", (kept) => {
    const storage = memory();
    storage.setItem(KEY, kept);
    expect(readDraft(storage, KEY)).toBeNull();
  });
});
