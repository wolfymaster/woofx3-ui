import { describe, expect, test } from "bun:test";
import { Zap } from "lucide-react";
import type { TriggerPreset } from "@/lib/workflow-presets";
import {
  type ActivityAlert,
  type ActivityEvent,
  type EventOriginFields,
  eventOrigin,
  eventTypeGroups,
  mergeActivity,
  triggerForEvent,
  triggersByEventType,
  withEventTypeEnabled,
} from "./activity-feed";

function event(id: string, type: string, time: string, overrides: Partial<ActivityEvent> = {}): ActivityEvent {
  return { id, type, source: "twitch", time, data: { userName: "ana" }, ...overrides };
}

function alert(
  id: string,
  options: { sourceEventId?: string; event?: Record<string, unknown> | null; createdAt?: string } = {}
): ActivityAlert {
  return {
    id,
    createdAt: 0,
    sourceEventId: options.sourceEventId,
    payload: JSON.stringify({ parameters: { target: "default" }, event: options.event ?? null }),
    engineCreatedAt: options.createdAt,
  };
}

const ALL = new Set(["follow.received", "bits.cheered"]);

describe("mergeActivity", () => {
  test("shows enabled events newest first", () => {
    const rows = mergeActivity(
      [event("e1", "follow.received", "2026-10-01T10:00:00Z"), event("e2", "bits.cheered", "2026-10-01T11:00:00Z")],
      [],
      ALL
    );
    expect(rows.map((row) => row.key)).toEqual(["e2", "e1"]);
    expect(rows[0].event).toEqual({ type: "bits.cheered", data: { userName: "ana" } });
    expect(rows[0].alerts).toEqual([]);
  });

  test("leaves out an event whose type is not enabled", () => {
    const rows = mergeActivity([event("e1", "follow.received", "2026-10-01T10:00:00Z")], [], new Set(["bits.cheered"]));
    expect(rows).toEqual([]);
  });

  test("keeps one copy of an event that history and the push both delivered", () => {
    const rows = mergeActivity(
      [event("e1", "follow.received", "2026-10-01T10:00:00Z"), event("e1", "follow.received", "2026-10-01T10:00:00Z")],
      [],
      ALL
    );
    expect(rows).toHaveLength(1);
  });

  test("attaches an alert to its event by sourceEventId instead of adding a row", () => {
    const played = alert("a1", { sourceEventId: "e1", createdAt: "2026-10-01T10:00:01Z" });
    const rows = mergeActivity([event("e1", "follow.received", "2026-10-01T10:00:00Z")], [played], ALL);
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe("e1");
    expect(rows[0].alerts).toEqual([played]);
    expect(rows[0].time).toBe(Date.parse("2026-10-01T10:00:00Z"));
  });

  test("falls back to the id of the event the envelope carries", () => {
    const played = alert("a1", { event: { id: "e1", type: "follow.received" } });
    const rows = mergeActivity([event("e1", "follow.received", "2026-10-01T10:00:00Z")], [played], ALL);
    expect(rows).toHaveLength(1);
    expect(rows[0].alerts).toEqual([played]);
  });

  test("shows one row for an event that played several alerts, newest alert first", () => {
    const first = alert("a1", { sourceEventId: "e1", createdAt: "2026-10-01T10:00:01Z" });
    const second = alert("a2", { sourceEventId: "e1", createdAt: "2026-10-01T10:00:02Z" });
    const rows = mergeActivity([event("e1", "follow.received", "2026-10-01T10:00:00Z")], [first, second], ALL);
    expect(rows).toHaveLength(1);
    expect(rows[0].alerts.map((a) => a.id)).toEqual(["a2", "a1"]);
  });

  test("shows an alert whose event type is switched off, worded from the event it carries", () => {
    const played = alert("a1", {
      sourceEventId: "e9",
      event: { id: "e9", type: "raid.received", time: "2026-10-01T09:00:00Z", data: { fromBroadcasterUserName: "x" } },
    });
    const rows = mergeActivity([], [played], ALL);
    expect(rows).toEqual([
      {
        key: "e9",
        time: Date.parse("2026-10-01T09:00:00Z"),
        event: { type: "raid.received", data: { fromBroadcasterUserName: "x" } },
        origin: null,
        platform: null,
        alerts: [played],
      },
    ]);
  });

  test("shows an alert with no source event on its own, at the alert's time", () => {
    const manual = alert("a1", { createdAt: "2026-10-01T12:00:00Z" });
    const rows = mergeActivity([event("e1", "follow.received", "2026-10-01T10:00:00Z")], [manual], ALL);
    expect(rows.map((row) => row.key)).toEqual(["alert:a1", "e1"]);
    expect(rows[0].event).toBeNull();
  });

  test("drops test events and test alerts, which the dashboard fired itself", () => {
    const testAlert = alert("a1", { event: { id: "e2", type: "follow.received", source: "api" } });
    const rows = mergeActivity(
      [
        event("e1", "follow.received", "2026-10-01T10:00:00Z", { source: "api" }),
        event("e3", "follow.received", "2026-10-01T10:00:00Z"),
      ],
      [testAlert],
      ALL
    );
    expect(rows.map((row) => row.key)).toEqual(["e3"]);
  });

  test("keeps a replay of a real alert, which carries the real event", () => {
    const original = alert("a1", {
      sourceEventId: "e1",
      event: { id: "e1", source: "twitch", type: "follow.received" },
    });
    const replay = alert("a2", { sourceEventId: "e1", event: { id: "e1", source: "twitch", type: "follow.received" } });
    const rows = mergeActivity([], [original, replay], ALL);
    expect(rows).toHaveLength(1);
    expect(rows[0].alerts).toHaveLength(2);
  });
});

function preset(overrides: Partial<TriggerPreset>): TriggerPreset {
  return {
    id: "t1",
    name: "Trigger",
    description: "",
    icon: Zap,
    category: "General",
    color: "#888888",
    event: "follow.received",
    ...overrides,
  };
}

const follow = preset({
  id: "follow",
  canonicalRef: "twitch:trigger:follow",
  name: "Follow",
  event: "follow.received",
  taxonomy: ["platform.twitch", "alert.follow"],
  source: "Twitch",
});
const adBreak = preset({
  id: "ad",
  name: "Ad break",
  event: "ad_break.started",
  taxonomy: ["platform.twitch"],
  source: "Twitch",
});

describe("withEventTypeEnabled", () => {
  const defaults = ["follow.received", "bits.cheered"];
  const none = { shown: [], hidden: [] };

  test("turning a default on removes it from hidden", () => {
    expect(withEventTypeEnabled({ shown: [], hidden: ["follow.received"] }, defaults, "follow.received", true)).toEqual(
      none
    );
  });

  test("turning a non-default on adds it to shown, and takes it out of hidden", () => {
    expect(withEventTypeEnabled(none, defaults, "ad_break.started", true)).toEqual({
      shown: ["ad_break.started"],
      hidden: [],
    });
    expect(
      withEventTypeEnabled({ shown: [], hidden: ["ad_break.started"] }, defaults, "ad_break.started", true)
    ).toEqual({ shown: ["ad_break.started"], hidden: [] });
  });

  test("turning a default off adds it to hidden", () => {
    expect(withEventTypeEnabled(none, defaults, "bits.cheered", false)).toEqual({
      shown: [],
      hidden: ["bits.cheered"],
    });
  });

  test("turning a non-default off removes it from shown", () => {
    expect(
      withEventTypeEnabled({ shown: ["ad_break.started"], hidden: [] }, defaults, "ad_break.started", false)
    ).toEqual(none);
  });

  test("leaves every other override alone and never duplicates one", () => {
    const selection = { shown: ["wheel.landed"], hidden: ["follow.received"] };
    expect(withEventTypeEnabled(selection, defaults, "follow.received", false)).toEqual(selection);
    expect(withEventTypeEnabled(selection, defaults, "wheel.landed", true)).toEqual(selection);
  });
});

describe("eventTypeGroups", () => {
  test("names each offered type by its trigger and groups it by module", () => {
    const kofi = preset({ id: "kofi", name: "Donation", event: "kofi.donation.received", source: "Ko-fi" });
    const groups = eventTypeGroups(
      ["follow.received", "kofi.donation.received", "ad_break.started", "mystery.event"],
      triggersByEventType([follow, adBreak, kofi])
    );
    expect(groups).toEqual([
      { source: "Ko-fi", types: [{ type: "kofi.donation.received", label: "Donation" }] },
      { source: "Other", types: [{ type: "mystery.event", label: "mystery.event" }] },
      {
        source: "Twitch",
        types: [
          { type: "ad_break.started", label: "Ad break" },
          { type: "follow.received", label: "Follow" },
        ],
      },
    ]);
  });

  test("names a type by its eventbus trigger when another kind claims it too", () => {
    const command = { ...follow, id: "cmd", name: "Follow command", transport: "command" };
    expect(triggersByEventType([command, follow]).get("follow.received")?.id).toBe("follow");
    expect(triggersByEventType([follow, command]).get("follow.received")?.id).toBe("follow");
  });
});

describe("triggerForEvent", () => {
  const command = preset({ id: "cmd", name: "Chat command", event: "command.*.invoked" });
  const triggers = triggersByEventType([follow, command]);

  test.each([
    ["an exact type", "follow.received", "follow"],
    ["a type a wildcard covers", "command.thatmommae.invoked", "cmd"],
    ["a type nothing declares", "raid.received", undefined],
    ["no type", null, undefined],
  ])("%s", (_, type, expected) => {
    expect(triggerForEvent(triggers, type)?.id).toBe(expected);
  });
});

describe("eventOrigin", () => {
  const cases: [string, EventOriginFields, string | null][] = [
    ["a platform", { platform: "twitch" }, "Twitch"],
    [
      "a platform beating its module",
      { platform: "twitch", moduleId: "twitch", moduleName: "Twitch module" },
      "Twitch",
    ],
    ["a module only", { moduleId: "goals", moduleName: "Goals" }, "Goals"],
    ["an uninstalled module, whose name is its id", { moduleId: "goals", moduleName: "goals" }, "goals"],
    ["a module id with no name", { moduleId: "goals" }, "goals"],
    ["an empty platform", { platform: "", moduleName: "Goals" }, "Goals"],
    ["neither", {}, null],
  ];
  for (const [name, frame, expected] of cases) {
    test(`reads ${name}`, () => {
      expect(eventOrigin(frame)).toBe(expected);
    });
  }

  test("a platform-less event is a row labelled by its module", () => {
    const rows = mergeActivity(
      [event("e1", "goal.reached", "2026-10-01T10:00:00Z", { moduleId: "goals", moduleName: "Goals" })],
      [],
      new Set(["goal.reached"])
    );
    expect(rows.map((row) => row.origin)).toEqual(["Goals"]);
  });

  test("a row keeps the wire platform id, not the origin's display label", () => {
    const rows = mergeActivity(
      [event("e1", "subscription.renewed", "2026-10-01T10:00:00Z", { platform: "twitch" })],
      [],
      new Set(["subscription.renewed"])
    );
    expect(rows.map((row) => [row.origin, row.platform])).toEqual([["Twitch", "twitch"]]);
  });
});
