import { describe, expect, test } from "bun:test";
import { eventSubject } from "./event-subject";

describe("eventSubject", () => {
  test.each([
    [
      "a cheer names its viewer on the platform the rules tally it on",
      "bits.cheered",
      { userId: "42", userName: "kit", amount: 100 },
      null,
      { platform: "twitch", viewer: { id: "42", login: "kit" } },
    ],
    [
      "a follow",
      "follow.received",
      { userId: "7", userName: "pip" },
      "twitch",
      { platform: "twitch", viewer: { id: "7", login: "pip" } },
    ],
    [
      "an origin that is a module does not hide the platform",
      "follow.received",
      { userId: "7", userName: "pip" },
      "my-module",
      { platform: "twitch", viewer: { id: "7", login: "pip" } },
    ],
    [
      "a viewer with no login",
      "follow.received",
      { userId: "7" },
      null,
      { platform: "twitch", viewer: { id: "7", login: null } },
    ],
  ])("%s", (_name, type, data, origin, want) => {
    expect(eventSubject({ type, data }, origin)).toEqual(want as never);
  });

  test("an event with no type has no subject", () => {
    expect(eventSubject({ type: null, data: { userId: "1" } }, "twitch")).toBeNull();
  });

  test.each([
    ["an anonymous cheer", "bits.cheered", { userId: "42", userName: "kit", isAnonymous: true }],
    ["an event with no actor in the rules", "hype_train.started", { userId: "42" }],
    ["a type the rules do not know", "module.custom.thing", { userId: "42" }],
    ["a payload without the actor id", "follow.received", { userName: "pip" }],
    ["a payload that is not an object", "follow.received", "nope"],
  ])("%s has no subject", (_name, type, data) => {
    expect(eventSubject({ type, data }, "twitch")).toBeNull();
  });
});
