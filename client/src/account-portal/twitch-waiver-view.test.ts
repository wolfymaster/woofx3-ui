import { describe, expect, test } from "bun:test";
import type { WaiverStatus } from "@convex/lib/twitchWaiver";
import { NOT_BASIC_NOTE, WAIVER_TEXT } from "./twitch-waiver-view";

const STATUSES = Object.keys(WAIVER_TEXT) as WaiverStatus[];

describe("the waiver's words", () => {
  test("every state says something and no two say the same", () => {
    expect(new Set(STATUSES.map((status) => WAIVER_TEXT[status].body)).size).toBe(STATUSES.length);
  });

  test.each(STATUSES)("%s is plain language: no ids, codes or internals", (status) => {
    const { title, body } = WAIVER_TEXT[status];
    for (const text of [title, body, NOT_BASIC_NOTE]) {
      expect(text).not.toMatch(/[a-z]+_[a-z]+|user_id|scope|token|invoice|webhook|api\b|helix|oauth/i);
    }
  });

  test("only the states that need a connection offer one", () => {
    const offering = STATUSES.filter((status) => WAIVER_TEXT[status].connectLabel !== null);
    expect(offering.sort()).toEqual(["needs_reconnect", "not_linked"]);
  });

  test("a person with nothing connected has nothing to disconnect", () => {
    expect(WAIVER_TEXT.not_linked.canDisconnect).toBe(false);
  });
});
