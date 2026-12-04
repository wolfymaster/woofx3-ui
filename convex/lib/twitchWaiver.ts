import type { components } from "./billing/schema.generated";

/**
 * The Twitch-subscriber waiver as the portal reads it: the plane's decision
 * history reduced to what a person is told. The plane's own reasons never
 * reach the browser.
 */

type WireWaiver = components["schemas"]["BillingTwitchWaiver"];
export type WaiverOutcome = NonNullable<WireWaiver["lastDecision"]>["outcome"];

/** What the portal shows for the organization's waiver. */
export type WaiverStatus =
  | "not_linked"
  /** Linked, and no renewal has been checked yet. */
  | "linked"
  | "waived"
  /** Waived because Twitch could not be asked, on last month's word. */
  | "waived_unconfirmed"
  | "not_subscribed"
  /** The owner has to connect Twitch again. */
  | "needs_reconnect"
  /** Twitch could not be asked at the last renewal. */
  | "unreachable";

/** Every outcome the plane can record, each with what the portal says; the compiler refuses a new outcome left out. */
const STATUS_OF_OUTCOME: Record<WaiverOutcome, WaiverStatus> = {
  waived: "waived",
  waived_twitch_unreachable: "waived_unconfirmed",
  billed_not_subscribed: "not_subscribed",
  billed_unlinked: "linked",
  billed_needs_reconnect: "needs_reconnect",
  billed_twitch_unreachable: "unreachable",
  billed_too_late: "linked",
  billed_ineligible: "linked",
};

export const WAIVER_OUTCOMES = Object.keys(STATUS_OF_OUTCOME) as [WaiverOutcome, ...WaiverOutcome[]];

/** The plane's waiver with times as epoch milliseconds and no Twitch ids or reasons. */
export interface TwitchWaiver {
  enabled: boolean;
  planWaivable: boolean;
  link: { grantState: "granted" | "needs_reconnect"; linkedAt: number } | null;
  lastDecision: { outcome: WaiverOutcome; periodStart: number; decidedAt: number } | null;
}

export interface WaiverView {
  status: WaiverStatus;
  /** Whether the organization is on the plan the waiver applies to. */
  planWaivable: boolean;
  /** When the status was last decided at a renewal; null before one. */
  checkedAt: number | null;
}

/** What the portal shows, or null when this deployment has no waiver to show. */
export function waiverView(waiver: TwitchWaiver): WaiverView | null {
  if (!waiver.enabled) {
    return null;
  }
  const checkedAt = waiver.lastDecision?.decidedAt ?? null;
  const base = { planWaivable: waiver.planWaivable, checkedAt };
  if (waiver.link === null) {
    return { ...base, status: "not_linked" };
  }
  if (waiver.link.grantState === "needs_reconnect") {
    return { ...base, status: "needs_reconnect" };
  }
  // A decision older than the link was made under another account, so it says nothing about this one.
  if (waiver.lastDecision === null || waiver.lastDecision.decidedAt < waiver.link.linkedAt) {
    return { ...base, status: "linked", checkedAt: null };
  }
  const decided = STATUS_OF_OUTCOME[waiver.lastDecision.outcome];
  // The link is granted again, so a renewal that found the consent gone is no longer what the owner needs to hear.
  return decided === "needs_reconnect" ? { ...base, status: "linked" } : { ...base, status: decided };
}
