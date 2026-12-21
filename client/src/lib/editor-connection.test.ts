import { describe, expect, test } from "bun:test";
import { blockedEditMessage, isEditorUnreachable } from "./editor-connection";

describe("isEditorUnreachable", () => {
  test.each([
    ["connecting", true],
    ["offline", true],
    ["unavailable", true],
    ["ready", false],
    ["gone", false],
    ["closed", false],
    [null, false],
  ] as const)("%s is %s", (conn, expected) => {
    expect(isEditorUnreachable(conn)).toBe(expected);
  });
});

describe("blockedEditMessage", () => {
  test.each([
    ["offline", "Can't reach your woofx3"],
    ["unavailable", "Can't reach your woofx3"],
    ["gone", "This scene was deleted."],
    ["closed", "Open it again"],
    [null, "Still loading"],
  ] as const)("%s says why", (conn, text) => {
    expect(blockedEditMessage(conn, "scene")).toContain(text);
  });
});
