import { describe, expect, test } from "bun:test";
import { type TwitchWaiver, type WaiverOutcome, waiverView } from "./twitchWaiver";

const LINKED_AT = 1_000;
const DECIDED_AT = 2_000;

function waiver(overrides: Partial<TwitchWaiver> = {}): TwitchWaiver {
  return {
    enabled: true,
    planWaivable: true,
    link: { grantState: "granted", linkedAt: LINKED_AT },
    lastDecision: null,
    ...overrides,
  };
}

const decided = (outcome: WaiverOutcome, decidedAt = DECIDED_AT) => ({
  outcome,
  periodStart: decidedAt,
  decidedAt,
});

describe("waiverView", () => {
  test("a deployment with no waiver shows nothing", () => {
    expect(waiverView(waiver({ enabled: false }))).toBeNull();
  });

  test("no link asks the owner to connect", () => {
    expect(waiverView(waiver({ link: null }))).toMatchObject({ status: "not_linked" });
  });

  test("a link no renewal has checked yet is waiting", () => {
    expect(waiverView(waiver())).toEqual({ status: "linked", planWaivable: true, checkedAt: null });
  });

  test("a consent Twitch no longer accepts asks the owner to reconnect, whatever was decided before", () => {
    const view = waiverView(
      waiver({ link: { grantState: "needs_reconnect", linkedAt: LINKED_AT }, lastDecision: decided("waived") })
    );
    expect(view).toMatchObject({ status: "needs_reconnect" });
  });

  test.each([
    ["waived", "waived"],
    ["waived_twitch_unreachable", "waived_unconfirmed"],
    ["billed_not_subscribed", "not_subscribed"],
    ["billed_twitch_unreachable", "unreachable"],
    ["billed_unlinked", "linked"],
    ["billed_ineligible", "linked"],
    ["billed_too_late", "linked"],
  ] as const)("a renewal decided %s reads as %s", (outcome, status) => {
    expect(waiverView(waiver({ lastDecision: decided(outcome) }))).toEqual({
      status,
      planWaivable: true,
      checkedAt: DECIDED_AT,
    });
  });

  test("a renewal that found the consent gone is old news once the owner connected again", () => {
    expect(waiverView(waiver({ lastDecision: decided("billed_needs_reconnect") }))).toMatchObject({ status: "linked" });
  });

  test("a decision from before the link says nothing about it", () => {
    const view = waiverView(waiver({ lastDecision: decided("billed_not_subscribed", LINKED_AT - 1) }));
    expect(view).toEqual({ status: "linked", planWaivable: true, checkedAt: null });
  });

  test("the plan the waiver applies to is passed through", () => {
    expect(waiverView(waiver({ planWaivable: false, link: null }))).toMatchObject({ planWaivable: false });
  });
});
