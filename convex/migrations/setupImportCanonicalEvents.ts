import { logger } from "../logger";
import { migrations } from "./index";

/**
 * Event names the setup importers wrote into a pending import's trigger before
 * the engine moved to canonical names. A frozen copy: this migration is the
 * record of that rename, and nothing else reads the table.
 */
const LEGACY_TRIGGER_EVENTS: Readonly<Record<string, string>> = {
  "user.message": "chat.message.posted",
  "channel.follow": "follow.received",
  "channel.cheer": "bits.cheered",
  "channel.subscribe": "subscription.started",
  "channel.subscriptionGift": "subscription.gifted",
  "channel.resub": "subscription.renewed",
  "channel.giftPaidUpgrade": "subscription.gift_upgraded",
  "channel.primePaidUpgrade": "subscription.prime_upgraded",
  "channel.payItForward": "subscription.gift_forwarded",
  "channel.raid": "raid.received",
  "channel.unraid": "raid.cancelled",
  "channel.hypetrain": "hype_train.started",
  "channelpoints.redeem": "reward.redeemed",
  "channel.announcement": "chat.announcement.posted",
  "channel.charityDonation": "charity.donation.received",
  "channel.bitsBadgeTier": "bits.badge_tier.reached",
  "channel.watchStreak": "watch_streak.shared",
  "channel.sharedSubscribe": "shared.subscription.started",
  "channel.sharedSubscriptionGift": "shared.subscription.gifted",
  "channel.sharedRaid": "shared.raid.received",
  "channel.sharedResub": "shared.subscription.renewed",
  "channel.sharedGiftPaidUpgrade": "shared.subscription.gift_upgraded",
  "channel.sharedPrimePaidUpgrade": "shared.subscription.prime_upgraded",
  "channel.sharedPayItForward": "shared.subscription.gift_forwarded",
  "channel.sharedAnnouncement": "shared.chat.announcement.posted",
  "channel.ad_break.upcoming": "ad_break.scheduled",
  "channel.ad_break.begin": "ad_break.started",
  "channel.ad_break.end": "ad_break.ended",
  "stream.online": "stream.started",
  "stream.offline": "stream.ended",
};

const LEGACY_CHAT_COMMAND_PREFIX = "chat.command.";

/** A chat command slug is one segment: no dot, wildcard or whitespace. */
const SLUG_SEGMENT = /^[^.*>\s]+$/;

/** The canonical spelling of a stored trigger event, or null when no rename covers it. */
export function canonicalImportEvent(event: string): string | null {
  const mapped = LEGACY_TRIGGER_EVENTS[event];
  if (mapped !== undefined) {
    return mapped;
  }
  if (event.startsWith(LEGACY_CHAT_COMMAND_PREFIX)) {
    const slug = event.slice(LEGACY_CHAT_COMMAND_PREFIX.length);
    return SLUG_SEGMENT.test(slug) ? `command.${slug}.invoked` : null;
  }
  return null;
}

/**
 * Only a workflow item's `spec.trigger.event` holds an event name; message
 * templates and the report's prose are never touched.
 */
function triggerOf(spec: unknown): { kind: "event"; event: string } | null {
  if (typeof spec !== "object" || spec === null) {
    return null;
  }
  const trigger = (spec as { trigger?: unknown }).trigger;
  if (typeof trigger !== "object" || trigger === null) {
    return null;
  }
  const { kind, event } = trigger as { kind?: unknown; event?: unknown };
  return kind === "event" && typeof event === "string" ? { kind, event } : null;
}

/**
 * Rewrites the trigger event of each stored import item to its canonical name.
 * Idempotent: an event that is already canonical, or that no rename covers, is
 * left as it is, and an unrecognised legacy-looking spec is logged and skipped.
 *
 *   bunx convex run migrations/index:run '{"fn": "migrations/setupImportCanonicalEvents:setupImportCanonicalEvents"}'
 */
export const setupImportCanonicalEvents = migrations.define({
  table: "setupImportItems",
  migrateOne: async (ctx, item) => {
    const trigger = triggerOf(item.spec);
    if (trigger === null) {
      return;
    }
    const event = canonicalImportEvent(trigger.event);
    if (event === null) {
      if (trigger.event.startsWith(LEGACY_CHAT_COMMAND_PREFIX)) {
        logger.warn("setupImportCanonicalEvents: chat command trigger is not a single command", {
          itemId: item._id,
          event: trigger.event,
        });
      }
      return;
    }
    await ctx.db.patch(item._id, { spec: { ...item.spec, trigger: { ...item.spec.trigger, event } } });
  },
});
