import { type BillingInterval, PLAN_TIERS, type PlanTier } from "@convex/lib/organization";

/** The plan a new hosted organization tries for free; the management plane starts it, this is the wording. */
export const TRIAL_PLAN: PlanTier = "basic";

/** Length of the Basic trial; the management plane owns the real value, this is the wording. */
export const TRIAL_DAYS = 30;

/** The line under Basic when choosing a plan, before an organization exists to connect Twitch to. */
export const ONBOARDING_OFFER =
  "Subscribed to the woofx3 Twitch channel? Basic is free. Once you've started, connect Twitch on the Plans page.";

/** Basic is sold monthly only: the plane has no yearly Basic price and refuses a checkout for one. */
const SOLD_YEARLY: Record<PlanTier, boolean> = { basic: false, starter: true, pro: true };

export function isSoldYearly(plan: PlanTier): boolean {
  return SOLD_YEARLY[plan];
}

/** The interval a plan is billed at when `wanted` is picked: a monthly-only plan stays monthly. */
export function billedInterval(plan: PlanTier, wanted: BillingInterval): BillingInterval {
  return isSoldYearly(plan) ? wanted : "month";
}

/** Whether moving from one plan to another goes up or down; `PLAN_TIERS` lists them cheapest first. */
export function planMove(from: PlanTier, to: PlanTier): "up" | "down" | "same" {
  const step = PLAN_TIERS.indexOf(to) - PLAN_TIERS.indexOf(from);
  if (step === 0) {
    return "same";
  }
  return step > 0 ? "up" : "down";
}

export interface PlanDetails {
  tagline: string;
  audience: string;
  /** Plain-language benefits, in the order they are listed when choosing a plan. */
  highlights: string[];
}

/** What each paid plan includes; keep the wording in step with the marketing pricing page (woofx3-marketing `client/src/content/pricing.ts`). */
export const PLAN_DETAILS: Record<PlanTier, PlanDetails> = {
  basic: {
    tagline: "We run it for you, and it sleeps when you're not streaming.",
    audience: "Best for streamers who go live a few hours a day and want woofx3 hosted without an always-on price.",
    highlights: [
      "Everything in Desktop, run for you, so there's nothing to keep running on your PC",
      "150 awake hours every month, and more in 50-hour packs",
      "Wakes up when you go live, sleeps when you stop",
      "Just you on the team",
      "10 GB for modules and 20 GB for images, sounds and clips",
      "7 days of stream stats",
    ],
  },
  starter: {
    tagline: "We run it for you, so you can bring your team.",
    audience:
      "Best for streamers with mods or helpers who want one shared dashboard and a home page for their channel.",
    highlights: [
      "Everything in Desktop, run for you, so there's nothing to keep running on your PC",
      "Up to 5 people on your team, each with their own sign-in",
      "A shared dashboard, so your mods see what you see",
      "Your own public page where viewers can find you",
      "50 GB for modules and 100 GB for media",
      "30 days of stream stats history (coming soon)",
    ],
  },
  pro: {
    tagline: "For full-time streamers with big teams and big libraries.",
    audience: "Best for full-time streamers and larger teams who want room to grow.",
    highlights: [
      "Everything in Starter",
      "As many team members as you need",
      "100 GB for modules and 500 GB for media",
      "90 days of stream stats history (coming soon)",
    ],
  },
};
