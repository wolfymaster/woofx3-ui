import { describe, expect, test } from "bun:test";
import { browserSourcesFrom, formatSourceList, type OverlayTokenRow, type SceneRow } from "./browser-sources";

const SCENES: SceneRow[] = [
  { id: "s-main", kind: "scene", name: "Main" },
  { id: "s-brb", kind: "scene", name: "BRB" },
  { id: "a-follow", kind: "alert", name: "Follow alert" },
];

describe("browserSourcesFrom", () => {
  test.each([
    ["no tokens", [], []],
    [
      "active scene tokens, by scene name",
      [
        { sceneId: "s-main", status: "active", url: "http://127.0.0.1:41234/o/main" },
        { sceneId: "s-brb", status: "active", url: "http://127.0.0.1:41234/o/brb" },
      ],
      [
        { sceneName: "BRB", url: "http://127.0.0.1:41234/o/brb" },
        { sceneName: "Main", url: "http://127.0.0.1:41234/o/main" },
      ],
    ],
    ["revoked tokens", [{ sceneId: "s-main", status: "revoked", url: "http://x/o/old" }], []],
    ["alert tokens", [{ sceneId: "a-follow", status: "active", url: "http://x/o/alert" }], []],
    ["tokens of a deleted scene", [{ sceneId: "s-gone", status: "active", url: "http://x/o/gone" }], []],
    [
      "two tokens for one scene",
      [
        { sceneId: "s-main", status: "active", url: "http://x/o/b" },
        { sceneId: "s-main", status: "active", url: "http://x/o/a" },
      ],
      [
        { sceneName: "Main", url: "http://x/o/a" },
        { sceneName: "Main", url: "http://x/o/b" },
      ],
    ],
  ] satisfies Array<[string, OverlayTokenRow[], ReturnType<typeof browserSourcesFrom>]>)(
    "%s",
    (_name, tokens, expected) => {
      expect(browserSourcesFrom(tokens, SCENES)).toEqual(expected);
    }
  );
});

describe("formatSourceList", () => {
  test.each([
    ["nothing", [], ""],
    ["one source", [{ sceneName: "Main", url: "http://x/o/a" }], "Main: http://x/o/a"],
    [
      "one line per source",
      [
        { sceneName: "BRB", url: "http://x/o/b" },
        { sceneName: "Main", url: "http://x/o/a" },
      ],
      "BRB: http://x/o/b\nMain: http://x/o/a",
    ],
  ])("%s", (_name, sources, expected) => {
    expect(formatSourceList(sources)).toBe(expected);
  });
});
