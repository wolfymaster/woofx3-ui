import type { WaiverStatus } from "@convex/lib/twitchWaiver";

/** What the card says and offers for each state; the plane's decisions never appear in a person's words but through these. */
export interface WaiverText {
  title: string;
  body: string;
  /** The button that connects Twitch, or null when nothing needs connecting. */
  connectLabel: string | null;
  canDisconnect: boolean;
}

const CHANNEL = "the woofx3 Twitch channel";

export const WAIVER_TEXT: Record<WaiverStatus, WaiverText> = {
  not_linked: {
    title: "Free Basic plan for Twitch subscribers",
    body: `Subscribe to ${CHANNEL}, at any tier (a gifted sub counts), and your Basic plan is free. Connect the Twitch account you subscribe with so we can check.`,
    connectLabel: "Connect Twitch",
    canDisconnect: false,
  },
  linked: {
    title: "Twitch connected",
    body: `When your Basic plan renews we check whether you subscribe to ${CHANNEL}. If you do, that month is free.`,
    connectLabel: null,
    canDisconnect: true,
  },
  waived: {
    title: "Your Basic plan is free",
    body: `You subscribe to ${CHANNEL}, so your Basic plan was free at its last renewal. We check again at every renewal.`,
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
    body: `We didn't find a subscription to ${CHANNEL} when your Basic plan last renewed, so it was billed. Subscribe and your next renewal will be free.`,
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

/** Added when the organization is not on Basic: the connection is kept, and the plan decides whether it saves anything. */
export const NOT_BASIC_NOTE =
  "This applies to the Basic plan. Your organization is on another plan, so nothing changes yet.";

export const WAIVER_RETURN_TEXT = {
  linked: "Twitch is connected.",
} as const;
