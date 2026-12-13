import type { WaiverStatus, WaiverView } from "@convex/lib/twitchWaiver";

/** What the card says and offers for each state; the plane's decisions never appear in a person's words but through these. */
export interface WaiverText {
  title: string;
  body: string;
  /** The button that connects Twitch, or null when nothing needs connecting. */
  connectLabel: string | null;
  canDisconnect: boolean;
}

const CHANNEL = "the woofx3 Twitch channel";

/** What a free Basic plan covers and costs, in the words every state shares. */
const MONTHLY_ONLY = "It applies to the monthly Basic plan, and we still ask for a card when you check out.";

export const WAIVER_TEXT: Record<WaiverStatus, WaiverText> = {
  not_linked: {
    title: "Free Basic with a Twitch subscription",
    body: `Subscribe to ${CHANNEL}, at any tier (a gifted sub counts), and your monthly Basic plan costs nothing. Connect the Twitch account you subscribe with so we can check at checkout and again at each renewal. ${MONTHLY_ONLY}`,
    connectLabel: "Connect Twitch",
    canDisconnect: false,
  },
  linked: {
    title: "Twitch connected",
    body: `We check whether you subscribe to ${CHANNEL} when you check out with the monthly Basic plan and each time it renews. When you do, that month is free. ${MONTHLY_ONLY}`,
    connectLabel: null,
    canDisconnect: true,
  },
  waived: {
    title: "Your Basic plan is free",
    body: `You subscribe to ${CHANNEL}, so your last Basic month was free. A free month stays free if your subscription ends, but from the next renewal we bill the card on file unless you subscribe again. We check at every renewal.`,
    connectLabel: null,
    canDisconnect: true,
  },
  waived_unconfirmed: {
    title: "Your Basic plan is free",
    body: "We couldn't reach Twitch to check your subscription, so we kept your Basic plan free this time. We'll check again at your next renewal.",
    connectLabel: null,
    canDisconnect: true,
  },
  not_subscribed: {
    title: "No Twitch subscription found",
    body: `We didn't find a subscription to ${CHANNEL} when your Basic month was last billed, so it was charged to your card. Subscribe and your next renewal will be free.`,
    connectLabel: null,
    canDisconnect: true,
  },
  needs_reconnect: {
    title: "Reconnect Twitch",
    body: "Twitch stopped sharing your subscription with us, so we can't check it. Connect again to keep your Basic plan free.",
    connectLabel: "Connect Twitch again",
    canDisconnect: true,
  },
  unreachable: {
    title: "We couldn't check Twitch",
    body: "We couldn't reach Twitch when your Basic plan last renewed, so it was billed. We'll check again at your next renewal. If you subscribe and were charged, contact support and we'll sort it out.",
    connectLabel: null,
    canDisconnect: true,
  },
};

/** Where the offer is shown: only to an organization on the plan the waiver applies to, so Starter and Pro never see it. */
export function showsWaiverOffer(view: WaiverView | null): view is WaiverView {
  return view !== null && view.planWaivable;
}

export const WAIVER_RETURN_TEXT = {
  linked: "Twitch is connected.",
} as const;
