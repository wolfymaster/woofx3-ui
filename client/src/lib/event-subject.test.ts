import { describe, expect, test } from "bun:test";
import type { DataShapeField } from "@woofx3/api/ui-schema";
import { eventSubject, splitAtViewer } from "./event-subject";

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
    ["an event that names only the broadcaster", "hype_train.started", { broadcasterId: "1", broadcasterName: "me" }],
    [
      "an anonymous chatter the rules name",
      "chat.announcement.posted",
      { chatterId: "4", chatterName: "x", chatterIsAnonymous: true },
    ],
    ["an id with no name beside it", "module.custom.thing", { messageId: "42" }],
    ["a payload without the actor id", "follow.received", { userName: "pip" }],
    ["a payload that is not an object", "follow.received", "nope"],
  ])("%s has no subject", (_name, type, data) => {
    expect(eventSubject({ type, data }, "twitch")).toBeNull();
  });
});

describe("eventSubject when the event carries no platform origin", () => {
  const renewed = {
    chatterId: "890861114",
    chatterName: "PettyOfficerSoccer",
    chatterIsAnonymous: false,
    gifterId: null,
    gifterName: null,
    gifterIsAnonymous: null,
    broadcasterId: "1",
    broadcasterName: "me",
  };
  test.each([null, "my-module"])("a built-in type takes the platform the rules list for it (origin %p)", (origin) => {
    expect(eventSubject({ type: "subscription.renewed", data: renewed }, origin)).toEqual({
      platform: "twitch",
      viewer: { id: "890861114", login: "PettyOfficerSoccer" },
    });
  });
});

describe("eventSubject from the payload's field convention", () => {
  test.each([
    [
      "a type the rules name no actor for",
      "charity.donation.received",
      { broadcasterId: "1", broadcasterName: "me", chatterId: "5", chatterName: "ada", chatterIsAnonymous: false },
      { platform: "twitch", viewer: { id: "5", login: "ada" } },
    ],
    [
      "a type the rules do not know",
      "module.custom.thing",
      { userId: "42", userName: "kit" },
      { platform: "twitch", viewer: { id: "42", login: "kit" } },
    ],
    [
      "a login field instead of a name",
      "module.custom.thing",
      { viewerId: "8", viewerLogin: "sol" },
      { platform: "twitch", viewer: { id: "8", login: "sol" } },
    ],
    [
      "an anonymous chatter skips to the next viewer",
      "shared.subscription.gift_forwarded",
      { chatterId: "4", chatterName: "x", chatterIsAnonymous: true, gifterId: "6", gifterName: "bo" },
      { platform: "twitch", viewer: { id: "6", login: "bo" } },
    ],
  ])("%s", (_name, type, data, want) => {
    expect(eventSubject({ type, data }, "twitch")).toEqual(want as never);
  });
});

const DECLARED: DataShapeField[] = [
  { path: "viewerId", type: "string", identity: "viewer", displayName: "viewerName", anonymousWhen: "hidden" },
];

describe("eventSubject from a trigger's identity", () => {
  test.each([
    [
      "a type the rules do not know, on a platform origin",
      { viewerId: "9", viewerName: "juno" },
      "twitch",
      { platform: "twitch", viewer: { id: "9", login: "juno" } },
    ],
    [
      "an identity with no readable name",
      { viewerId: "9" },
      "twitch",
      { platform: "twitch", viewer: { id: "9", login: null } },
    ],
    ["a withheld identity", { viewerId: "9", viewerName: "juno", hidden: true }, "twitch", null],
    ["an origin that is a module", { viewerId: "9", viewerName: "juno" }, "my-module", null],
    ["a payload without the identity", { viewerName: "juno" }, "twitch", null],
  ])("%s", (_name, data, origin, want) => {
    expect(eventSubject({ type: "module.custom.thing", data }, origin, DECLARED)).toEqual(want as never);
  });

  test("the rules win over the declared identity", () => {
    const got = eventSubject(
      { type: "follow.received", data: { userId: "7", userName: "pip", viewerId: "9" } },
      "twitch",
      DECLARED
    );
    expect(got?.viewer.id).toBe("7");
  });
});

describe("splitAtViewer", () => {
  test.each([
    ["a name inside a sentence", "kit redeemed Hydrate", "kit", { before: "", after: " redeemed Hydrate" }],
    ["a name after a label", "Gift · kit", "kit", { before: "Gift · ", after: "" }],
    ["a name that is absent", "Channel follow", "kit", null],
    ["an empty login", "Channel follow", "", null],
  ])("%s", (_name, text, login, want) => {
    expect(splitAtViewer(text, login)).toEqual(want);
  });
});
