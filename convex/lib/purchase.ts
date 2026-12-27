import { type Infer, v } from "convex/values";
import { billingIntervalValidator, planTierValidator } from "./organization";

export const sponsorshipIntervalValidator = v.union(v.literal("month"), v.literal("once"));

/** What our own payment page takes money for, or, for `card` (a sponsorship's) and `planCard`, takes a new card for. */
export const purchaseValidator = v.union(
  v.object({
    kind: v.literal("plan"),
    accountId: v.id("accounts"),
    plan: planTierValidator,
    interval: billingIntervalValidator,
    promotionCode: v.optional(v.string()),
  }),
  v.object({ kind: v.literal("pack"), instanceId: v.id("instances") }),
  v.object({ kind: v.literal("module"), instanceId: v.id("instances"), intentId: v.string() }),
  v.object({ kind: v.literal("sponsorship"), amountCents: v.number(), interval: sponsorshipIntervalValidator }),
  v.object({ kind: v.literal("card"), sponsorshipId: v.string() }),
  v.object({ kind: v.literal("planCard"), accountId: v.id("accounts") })
);
export type Purchase = Infer<typeof purchaseValidator>;

/** A purchase that takes money, rather than a new card. */
export type ChargedPurchase = Exclude<Purchase, { kind: "card" | "planCard" }>;

export function isCharged(purchase: Purchase): purchase is ChargedPurchase {
  return purchase.kind !== "card" && purchase.kind !== "planCard";
}
