import { type Infer, v } from "convex/values";

// The organization is stored as `accounts`: its id is the marketplace buyer
// identity and the ops API's `/api/ops/accounts`, so the table keeps its name
// and code keeps saying `account`. User-facing copy says "organization".

export const ORG_ROLES = ["owner", "admin", "member"] as const;
export const ENGINE_ROLES = ["owner", "admin", "member"] as const;

/** `accountMembers.role`: a user's role in the organization. */
export const orgRoleValidator = v.union(v.literal("owner"), v.literal("admin"), v.literal("member"));
/** `instanceMembers.role`: a user's role on one engine, independent of their org role. */
export const engineRoleValidator = v.union(v.literal("owner"), v.literal("admin"), v.literal("member"));

export type OrgRole = Infer<typeof orgRoleValidator>;
export type EngineRole = Infer<typeof engineRoleValidator>;

// Cheapest first: plan-change classifies upgrade and downgrade by index in this array.
export const PLAN_TIERS = ["basic", "starter", "pro"] as const;
export const BILLING_INTERVALS = ["month", "year"] as const;
export const SUBSCRIPTION_STATES = [
  "trialing",
  "payment_processing",
  "active",
  "past_due",
  "payment_lapsed",
  "suspended",
  "exempt",
] as const;

/** The billed plan. Wire values, shared with the Stripe price lookup keys `woofx3_<tier>_<interval>`. */
export const planTierValidator = v.union(v.literal("basic"), v.literal("starter"), v.literal("pro"));
/** Matches the backoffice's `backoffice_plan_prices.billing_interval`. */
export const billingIntervalValidator = v.union(v.literal("month"), v.literal("year"));
export const subscriptionStateValidator = v.union(
  v.literal("trialing"),
  v.literal("payment_processing"),
  v.literal("active"),
  v.literal("past_due"),
  v.literal("payment_lapsed"),
  v.literal("suspended"),
  v.literal("exempt")
);

export type PlanTier = Infer<typeof planTierValidator>;
export type BillingInterval = Infer<typeof billingIntervalValidator>;
export type SubscriptionState = Infer<typeof subscriptionStateValidator>;

export const LIFECYCLE_REASONS = [
  "no_payment_method",
  "payment_failed",
  "subscription_canceled",
  "provider_ended",
  "operator",
] as const;

/** Why a projected standing is past_due or suspended. */
export const lifecycleReasonValidator = v.union(
  v.literal("no_payment_method"),
  v.literal("payment_failed"),
  v.literal("subscription_canceled"),
  v.literal("provider_ended"),
  v.literal("operator")
);
export type LifecycleReason = Infer<typeof lifecycleReasonValidator>;

/**
 * Suspensions of an org with no plan in force: its trial, subscription or complimentary plan is over. A failed payment
 * and an operator's suspension keep the plan, which comes back when they are settled.
 */
export const NO_PLAN_REASONS: readonly LifecycleReason[] = [
  "no_payment_method",
  "subscription_canceled",
  "provider_ended",
];
