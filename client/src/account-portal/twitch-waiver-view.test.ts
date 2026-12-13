import { describe, expect, test } from "bun:test";
import type { WaiverStatus } from "@convex/lib/twitchWaiver";
import { ONBOARDING_OFFER } from "@/billing/plan-details";
import { showsWaiverOffer, WAIVER_TEXT } from "./twitch-waiver-view";

const STATUSES = Object.keys(WAIVER_TEXT) as WaiverStatus[];

describe("the waiver's words", () => {
  test("every state says something and no two say the same", () => {
    expect(new Set(STATUSES.map((status) => WAIVER_TEXT[status].body)).size).toBe(STATUSES.length);
  });

  test.each(STATUSES)("%s is plain language: no ids, codes or internals", (status) => {
    const { title, body } = WAIVER_TEXT[status];
    for (const text of [title, body, ONBOARDING_OFFER]) {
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

describe("who is offered free Basic", () => {
  const view = (planWaivable: boolean) => ({ status: "not_linked", planWaivable, checkedAt: null }) as const;

  test.each([
    ["no waiver on this deployment", null, false],
    ["Basic (or a Basic trial)", view(true), true],
    ["Starter or Pro", view(false), false],
  ])("%s", (_label, input, shown) => {
    expect(showsWaiverOffer(input)).toBe(shown);
  });

  test("no state's words mention a free year", () => {
    for (const status of STATUSES) {
      expect(`${WAIVER_TEXT[status].title} ${WAIVER_TEXT[status].body}`).not.toMatch(/year|2027|grandfather/i);
    }
    expect(ONBOARDING_OFFER).not.toMatch(/year|2027|grandfather/i);
  });
});

describe("every offer says the subscription is checked again at renewal", () => {
  test.each(["not_linked", "linked"] as const)("%s", (status) => {
    expect(WAIVER_TEXT[status].body).toMatch(/(each renewal|each time it renews)/);
  });
});
