import { z } from "zod";
import spec from "./billing/openapi.billing.json";
import type { components, paths } from "./billing/schema.generated";
import { parseHttpsUrl } from "./httpsUrl";
import { type TwitchWaiver, WAIVER_OUTCOMES } from "./twitchWaiver";

/**
 * Typed facade over the management plane's billing API. Convex asks the plane
 * to do the money things a person triggers (open a checkout or the customer
 * portal, list invoices, check a code); it never calls from a browser or on a
 * read path. The plane owns the payment provider, so nothing here names one.
 *
 * Every command answers a `BillingResult`: a refusal the plane decided, an
 * outage worth retrying, or a transport failure, as data rather than a throw.
 * Uses the same deployment credential as the engine client
 * (`MAINTENANCE_API_URL` / `MAINTENANCE_API_KEY`); the key needs the
 * `billing:read` and `billing:write` scopes.
 *
 * Request, response and error-code types come from the plane's OpenAPI
 * document (`./billing/schema.generated.ts`); only the epoch-millisecond
 * conversion of timestamps and the client-only transport codes are defined here.
 */

export const BILLING_CLIENT = {
  // Opening a checkout makes the plane call the payment provider, so it is slower than an engine call.
  requestTimeoutMs: 30_000,
  // Repeated clicks on the same plan within one window share an Idempotency-Key and so one checkout.
  checkoutKeyWindowMs: 30 * 60_000,
} as const;

type Schemas = components["schemas"];
type JsonResponse<
  Path extends keyof paths,
  Method extends "get" | "post",
  Status extends number,
> = paths[Path][Method] extends { responses: Record<Status, { content: { "application/json": infer Body } }> }
  ? Body
  : never;

interface SpecSchema {
  enum?: string[];
  properties?: Record<string, { enum?: string[] }>;
}

/** The values the spec lists for a schema, or for one of its properties; the generated types carry none at runtime. */
function specEnum(schemaName: string, property?: string): [string, ...string[]] {
  const schema = (spec.components.schemas as unknown as Record<string, SpecSchema>)[schemaName];
  const values = property === undefined ? schema?.enum : schema?.properties?.[property]?.enum;
  if (values === undefined || values.length === 0) {
    throw new Error(
      `openapi.billing.json lists no enum for ${schemaName}${property === undefined ? "" : `.${property}`}`
    );
  }
  return values as [string, ...string[]];
}

function specEnumSchema<T extends string>(schemaName: string, property?: string): z.ZodType<T> {
  return z.enum(specEnum(schemaName, property)) as unknown as z.ZodType<T>;
}

export type BillingTier = Schemas["BillingCheckoutBody"]["plan"];
export type BillingInterval = Schemas["BillingCheckoutBody"]["interval"];

/** Decided by the plane for this request and state: asking again gets the same answer. */
export type BillingRefusalCode = Schemas["BillingRefusalCode"];

/** A dependency of the plane failed; nothing was decided and a retry may succeed. */
export type BillingUnavailableCode = Schemas["BillingUnavailableCode"];

/** Failures between Convex and the plane that the plane did not decide. */
export const BILLING_TRANSPORT_CODES = [
  "not_configured",
  "unreachable",
  // The API key was refused or lacks `billing:read` / `billing:write`.
  "unauthorized",
  "bad_request",
  "unexpected_response",
] as const;

export type BillingErrorCode = BillingRefusalCode | BillingUnavailableCode | (typeof BILLING_TRANSPORT_CODES)[number];

export type BillingError = { code: BillingErrorCode; message: string };

export type BillingResult<T> = { ok: true; value: T } | { ok: false; error: BillingError };

export function billingOk<T>(value: T): BillingResult<T> {
  return { ok: true, value };
}

export function billingErr<T>(code: BillingErrorCode, message: string): BillingResult<T> {
  return { ok: false, error: { code, message } };
}

/** Every code the plane can answer, as the spec lists them. */
export const PLANE_CODES: readonly BillingErrorCode[] = [
  ...(specEnum("BillingRefusalCode") as BillingRefusalCode[]),
  ...(specEnum("BillingUnavailableCode") as BillingUnavailableCode[]),
];
const KNOWN_CODES: ReadonlySet<string> = new Set(PLANE_CODES);

export type AppliedDiscount = JsonResponse<"/v1/billing/promotion-codes/{code}", "get", 200>;
export type DiscountDuration = AppliedDiscount["spec"]["duration"];

const durationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("once") }),
  z.object({ kind: z.literal("months"), months: z.number() }),
  z.object({ kind: z.literal("forever") }),
]);

const appliedDiscountSchema: z.ZodType<AppliedDiscount> = z.object({
  spec: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("percent_off"), percent: z.number(), duration: durationSchema }),
    z.object({
      kind: z.literal("amount_off"),
      amountCents: z.number(),
      currency: z.literal("usd"),
      duration: durationSchema,
    }),
  ]),
  code: z.string().nullable(),
  /** Epoch milliseconds. */
  endsAt: z.number().nullable(),
  /** What the discount is limited to; null when it covers everything. */
  products: z
    .array(
      z.object({
        id: z.string(),
        kind: z.enum(["plan:basic", "plan:starter", "plan:pro", "sponsorship"]).nullable(),
        label: z.string().nullable(),
      })
    )
    .nullable(),
});

export type InvoiceStatus = Schemas["BillingInvoice"]["status"];

type InvoiceWire = Omit<Schemas["BillingInvoice"], "pdfUrl"> & { pdfUrl?: string | null };

const invoiceWireSchema: z.ZodType<InvoiceWire> = z.object({
  id: z.string(),
  periodStart: z.string(),
  amountCents: z.number(),
  status: specEnumSchema<InvoiceStatus>("BillingInvoice", "status"),
  hostedUrl: z.string().nullable(),
  // A plane too old to send it has no PDF to offer; the rest of the invoice still shows.
  pdfUrl: z.string().nullable().optional(),
});

export type BillingPaymentMethod = NonNullable<Schemas["BillingSettings"]["paymentMethod"]>;

const billingSettingsWireSchema: z.ZodType<Schemas["BillingSettings"]> = z.object({
  email: z.string().nullable(),
  paymentMethod: z
    .object({
      kind: z.enum(["card", "other"]),
      card: z.object({ brand: z.string(), last4: z.string(), expMonth: z.number(), expYear: z.number() }).nullable(),
    })
    .nullable(),
  cancelAt: z.string().nullable(),
});
const planCancellationWireSchema: z.ZodType<Schemas["BillingPlanCancellation"]> = z.object({
  cancelAt: z.string().nullable(),
});

/** How an org pays for its plan. `cancelAt` is when a booked cancellation ends it, in epoch milliseconds. */
export type BillingSettings = Omit<Schemas["BillingSettings"], "cancelAt"> & { cancelAt: number | null };

const epochOrNull = (at: string | null) => (at === null ? null : Date.parse(at));

/** `periodStart` is epoch milliseconds; `hostedUrl` is null while the invoice is a draft. */
export type Invoice = Omit<Schemas["BillingInvoice"], "periodStart"> & { periodStart: number };

const purchaseWireSchema: z.ZodType<Schemas["BillingPurchase"]> = z.object({
  id: z.string(),
  kind: z.enum(["awake_pack", "marketplace"]),
  hours: z.number().nullable(),
  listingName: z.string().nullable(),
  amountCents: z.number(),
  status: z.enum(["paid", "partially_refunded", "refunded"]),
  paidAt: z.string(),
  receiptUrl: z.string().nullable(),
});

/** An hours pack or a module the org bought, which is on no invoice. `paidAt` is epoch milliseconds. */
export type BillingPurchase = Omit<Schemas["BillingPurchase"], "paidAt"> & { paidAt: number };

/** `needs_review` is a module purchase that was paid but could not be granted; support settles it. */
export type CheckoutState = Schemas["BillingCheckout"]["state"];
const checkoutStateSchema = specEnumSchema<CheckoutState>("BillingCheckout", "state");

/** `accountId` is the Convex organization id the checkout was opened for. */
export type CheckoutView = Pick<Schemas["BillingCheckout"], "id" | "state"> & { accountId: string };

/** One plan's list price for one interval, in whole cents. */
export type PlanPrice = Schemas["BillingPlanPrice"];
const planPricesSchema = z.object({
  prices: z.array(
    z.object({
      plan: specEnumSchema<BillingTier>("BillingPlanPrice", "plan"),
      interval: specEnumSchema<BillingInterval>("BillingPlanPrice", "interval"),
      amountCents: z.number(),
      currency: z.literal("usd"),
    })
  ),
});

export type SponsorshipInterval = Schemas["BillingSponsorship"]["interval"];
export type SponsorshipState = Schemas["BillingSponsorship"]["state"];

export type SponsorshipTerms = Schemas["BillingSponsorshipTerms"];
const sponsorshipTermsSchema: z.ZodType<SponsorshipTerms> = z.object({
  minCents: z.number(),
  maxCents: z.number(),
  currency: z.literal("usd"),
});

type SponsorshipPaymentWire = Pick<
  Schemas["BillingSponsorship"]["payments"][number],
  "id" | "amountCents" | "status" | "paidAt" | "receiptUrl"
>;
type SponsorshipWire = Omit<Schemas["BillingSponsorship"], "payments"> & { payments: SponsorshipPaymentWire[] };

const sponsorshipWireSchema: z.ZodType<SponsorshipWire> = z.object({
  id: z.string(),
  interval: specEnumSchema<SponsorshipInterval>("BillingSponsorship", "interval"),
  amountCents: z.number(),
  currency: z.string(),
  state: specEnumSchema<SponsorshipState>("BillingSponsorship", "state"),
  cancelAtPeriodEnd: z.boolean(),
  currentPeriodEnd: z.string().nullable(),
  createdAt: z.string(),
  payments: z.array(
    z.object({
      id: z.string(),
      amountCents: z.number(),
      status: z.enum(["paid", "partially_refunded", "refunded"]),
      paidAt: z.string(),
      receiptUrl: z.string().nullable(),
    })
  ),
});
const sponsorshipsSchema = z.object({ sponsorships: z.array(sponsorshipWireSchema) });

/** `paidAt` is epoch milliseconds; `receiptUrl` is the provider's hosted receipt, null when there is none to open. */
export type SponsorshipPayment = Omit<SponsorshipPaymentWire, "paidAt"> & { paidAt: number };

/**
 * Times are epoch milliseconds. `cancelAtPeriodEnd` is a monthly sponsorship that stops at the end of the paid
 * period; `currentPeriodEnd` is null for a one-time sponsorship.
 */
export type Sponsorship = Omit<SponsorshipWire, "currentPeriodEnd" | "createdAt" | "payments"> & {
  currentPeriodEnd: number | null;
  createdAt: number;
  payments: SponsorshipPayment[];
};

/** A change answers with the changed row; the portal reloads its list rather than reading it. */
const changedSchema = z.object({}).passthrough();

export type SponsorshipCheckoutView = Pick<Schemas["BillingCheckout"], "id" | "state">;
const sponsorshipCheckoutViewSchema: z.ZodType<SponsorshipCheckoutView> = z.object({
  id: z.string(),
  state: checkoutStateSchema,
});

const checkoutOpenedSchema: z.ZodType<Schemas["BillingCheckoutOpened"]> = z.object({
  url: z.string(),
  checkoutId: z.string(),
});
const noContentSchema = z.null();
const urlSchema: z.ZodType<Schemas["BillingUrl"]> = z.object({ url: z.string() });
const ensureSchema: z.ZodType<Pick<Schemas["BillingSubscription"], "accountId" | "version">> = z.object({
  accountId: z.string(),
  version: z.number(),
});
const planTargetShape = {
  plan: specEnumSchema<BillingTier>("BillingPlanTarget", "plan"),
  interval: specEnumSchema<BillingInterval>("BillingPlanTarget", "interval"),
};
const planChangePreviewWireSchema = z.object({
  timing: z.enum(["now", "period_end"]),
  effectiveAt: z.string(),
  currency: z.string(),
  lines: z.array(z.object({ description: z.string(), amountCents: z.number() })),
  dueNowCents: z.number(),
  next: z.object({ amountCents: z.number(), at: z.string() }),
});
const scheduledPlanChangeWireSchema = z.object({ ...planTargetShape, at: z.string() });
const planChangeOutcomeWireSchema = z.object({
  kind: z.enum(["applied", "scheduled", "kept"]),
  scheduled: scheduledPlanChangeWireSchema.nullable(),
});
const planChangeStateWireSchema = z.object({ scheduled: scheduledPlanChangeWireSchema.nullable() });
const ensureMissSchema: z.ZodType<Pick<Schemas["BillingEnsureMiss"], "attempts">> = z.object({
  attempts: z.number(),
});
const invoicesSchema = z.object({ invoices: z.array(invoiceWireSchema) });
const purchasesSchema = z.object({ purchases: z.array(purchaseWireSchema) });
const twitchWaiverWireSchema = z.object({
  enabled: z.boolean(),
  planWaivable: z.boolean(),
  link: z
    .object({ grantState: z.enum(["granted", "needs_reconnect"]), linkedAt: z.string() })
    .passthrough()
    .nullable(),
  lastDecision: z
    .object({
      outcome: z.enum(WAIVER_OUTCOMES),
      periodStart: z.string(),
      decidedAt: z.string(),
    })
    .passthrough()
    .nullable(),
});
const checkoutViewSchema: z.ZodType<CheckoutView> = z.object({
  id: z.string(),
  accountId: z.string(),
  state: checkoutStateSchema,
});

/** What moving to another plan would charge: `lines` and `dueNowCents` are what is taken now, nothing for a move down. */
export interface PlanChangePreview {
  timing: "now" | "period_end";
  effectiveAt: number;
  currency: string;
  lines: Array<{ description: string; amountCents: number }>;
  dueNowCents: number;
  next: { amountCents: number; at: number };
}

/** A move to another plan that the plane will make at the end of the paid period. */
export interface ScheduledPlanChange {
  plan: BillingTier;
  interval: BillingInterval;
  at: number;
}

export type PlanChangeOutcome = { kind: "applied" | "kept" } | { kind: "scheduled"; change: ScheduledPlanChange };

export interface CheckoutRequest {
  accountId: string;
  tier: BillingTier;
  interval: BillingInterval;
  promotionCode?: string;
  /** Stable across retries of one user intent; see `checkoutIdempotencyKey`. */
  idempotencyKey: string;
}

export interface MarketplaceCheckoutRequest {
  accountId: string;
  /** The marketplace's purchase intent; the plane charges its amount, never one the caller names. */
  intentId: string;
  /** Stable across retries of one user intent; see `marketplaceCheckoutIdempotencyKey`. */
  idempotencyKey: string;
}

export interface AwakePackCheckoutRequest {
  accountId: string;
  /** A fresh key per click: the plane replays a stored answer for a key, so a reused key would hand back a paid checkout. */
  idempotencyKey: string;
}

export interface SponsorshipCheckoutRequest {
  /** The Convex user the sponsorship belongs to: always the signed-in viewer. */
  userId: string;
  amountCents: number;
  interval: SponsorshipInterval;
  /** Where the provider returns the sponsor; the plane adds the outcome to it. */
  returnUrl: string;
  /** Stable across retries of one user intent; see `sponsorshipCheckoutIdempotencyKey`. */
  idempotencyKey: string;
}

/** One thing a person buys, as the plane's checkout routes take it. */
export type CheckoutPurchase =
  | ({ kind: "plan" } & CheckoutRequest)
  | ({ kind: "pack" } & AwakePackCheckoutRequest)
  | ({ kind: "module" } & MarketplaceCheckoutRequest)
  | ({ kind: "sponsorship" } & SponsorshipCheckoutRequest);

/** What our payment page mounts. The secret is for the buyer's browser only: never log or store it. */
export type EmbeddedSession = Schemas["BillingEmbeddedSession"];
const embeddedSessionSchema: z.ZodType<EmbeddedSession> = z.object({
  clientSecret: z.string(),
  publishableKey: z.string(),
});

/** An embedded checkout, with where the buyer goes once paid and on backing out. */
export type EmbeddedCheckout = Schemas["BillingEmbeddedCheckout"];
const embeddedCheckoutSchema: z.ZodType<EmbeddedCheckout> = z.object({
  clientSecret: z.string(),
  publishableKey: z.string(),
  checkoutId: z.string(),
  returnUrl: z.string(),
  cancelUrl: z.string(),
});

/** Whose checkout or sponsorship a call is about. */
export type CheckoutOwner = { accountId: string } | { userId: string };

export interface BillingClient {
  /** Starts the org's trial if it has no billing yet. Idempotent. */
  ensure(accountId: string): Promise<BillingResult<{ accountId: string; version: number }>>;
  /** Tells the plane an org's `ensure` still fails, so operators see it; each call counts one more attempt. */
  reportEnsureMiss(accountId: string, reason: string): Promise<BillingResult<{ attempts: number }>>;
  startCheckout(request: CheckoutRequest): Promise<BillingResult<{ url: string; checkoutId: string }>>;
  /** Opens a checkout for our own payment page instead of the provider's. */
  startEmbeddedCheckout(purchase: CheckoutPurchase): Promise<BillingResult<EmbeddedCheckout>>;
  /** Records that the buyer accepted the terms on our payment page, before the payment is confirmed. */
  acceptCheckoutTerms(checkoutId: string, owner: CheckoutOwner): Promise<BillingResult<null>>;
  /** A checkout for a module purchase; paying it returns the buyer to the listing's page. */
  startMarketplaceCheckout(
    request: MarketplaceCheckoutRequest
  ): Promise<BillingResult<{ url: string; checkoutId: string }>>;
  /** The plane returns the customer to its billing page; it also accepts a `returnPath`, which no page sends yet. */
  openPortal(accountId: string): Promise<BillingResult<{ url: string }>>;
  listInvoices(accountId: string): Promise<BillingResult<Invoice[]>>;
  listPurchases(accountId: string): Promise<BillingResult<BillingPurchase[]>>;
  billingSettings(accountId: string): Promise<BillingResult<BillingSettings>>;
  /** Where the provider sends the org's receipts; the owner's sign-in address is untouched. */
  updateBillingEmail(accountId: string, email: string): Promise<BillingResult<null>>;
  /** `cancel` books the plan's end for the end of its paid period; otherwise a booked end is taken back. */
  setPlanCancellation(accountId: string, cancel: boolean): Promise<BillingResult<{ cancelAt: number | null }>>;
  /** A provider page where the owner replaces the plan's card; it returns to `returnUrl`. */
  planPaymentMethodSession(accountId: string, returnUrl: string): Promise<BillingResult<{ url: string }>>;
  /** The same card form for our own page. */
  embeddedPlanPaymentMethodSession(accountId: string, returnUrl: string): Promise<BillingResult<EmbeddedSession>>;
  /** Reads what the move would charge; changes nothing. */
  previewPlanChange(
    accountId: string,
    target: { plan: BillingTier; interval: BillingInterval }
  ): Promise<BillingResult<PlanChangePreview>>;
  /** Up is charged now, down is booked for the period's end, and the current plan cancels a booked move. */
  changePlan(
    accountId: string,
    target: { plan: BillingTier; interval: BillingInterval }
  ): Promise<BillingResult<PlanChangeOutcome>>;
  /** The move booked for the period's end, or null. */
  scheduledPlanChange(accountId: string): Promise<BillingResult<ScheduledPlanChange | null>>;
  /** Where the org stands with the Twitch-subscriber waiver of the Basic plan. */
  twitchWaiver(accountId: string): Promise<BillingResult<TwitchWaiver>>;
  /** Binds the Twitch user a sign-in verified, after the owner consented; one Twitch user backs one org. */
  linkTwitch(accountId: string, twitchUserId: string): Promise<BillingResult<TwitchWaiver>>;
  unlinkTwitch(accountId: string): Promise<BillingResult<TwitchWaiver>>;
  /** `null` when no active code by that name exists. */
  lookupPromotionCode(code: string): Promise<BillingResult<AppliedDiscount | null>>;
  /** One 50-hour pack for the org's metered engines; refused on any other plan or while the subscription is not paying. */
  startAwakePackCheckout(
    request: AwakePackCheckoutRequest
  ): Promise<BillingResult<{ url: string; checkoutId: string }>>;
  /** `accountId` is the org the caller acts for; another org's checkout answers `checkout_not_found`. */
  checkoutState(checkoutId: string, accountId: string): Promise<BillingResult<CheckoutView>>;
  /** What each plan sells for now; the plane is the only source of prices. */
  planPrices(): Promise<BillingResult<PlanPrice[]>>;
  /** What a sponsorship may cost; the plane's own limits, never Convex's. */
  sponsorshipTerms(): Promise<BillingResult<SponsorshipTerms>>;
  startSponsorshipCheckout(
    request: SponsorshipCheckoutRequest
  ): Promise<BillingResult<{ url: string; checkoutId: string }>>;
  /** The user's sponsorships, newest first. */
  listSponsorships(userId: string): Promise<BillingResult<Sponsorship[]>>;
  /** Monthly sponsorships only; a one-time one answers `sponsorship_not_recurring`. */
  changeSponsorshipAmount(userId: string, sponsorshipId: string, amountCents: number): Promise<BillingResult<null>>;
  /** Monthly sponsorships only. `atPeriodEnd` false stops it now. */
  cancelSponsorship(userId: string, sponsorshipId: string, atPeriodEnd: boolean): Promise<BillingResult<null>>;
  /** A provider page where the sponsor replaces the card; it returns to `returnUrl`. */
  sponsorshipPaymentMethodSession(
    userId: string,
    sponsorshipId: string,
    returnUrl: string
  ): Promise<BillingResult<{ url: string }>>;
  /** The same card form for our own page. */
  embeddedSponsorshipPaymentMethodSession(
    userId: string,
    sponsorshipId: string,
    returnUrl: string
  ): Promise<BillingResult<EmbeddedSession>>;
  /** `userId` is the viewer; another person's checkout answers `checkout_not_found`. */
  sponsorshipCheckoutState(checkoutId: string, userId: string): Promise<BillingResult<SponsorshipCheckoutView>>;
}

const twitchWaiverPath = (accountId: string) => `/v1/billing/accounts/${encodeURIComponent(accountId)}/twitch-waiver`;
const twitchLinkPath = (accountId: string) => `/v1/billing/accounts/${encodeURIComponent(accountId)}/twitch-link`;

/** One `ensure` per org ever means one key per org. */
export function ensureIdempotencyKey(accountId: string): string {
  return `ensure:${accountId}`;
}

/**
 * Requests for the same org and terms inside one window share a key, so the
 * plane answers a double click or a retry with the one checkout the first
 * opened; other terms or a later window get a new key.
 */
export async function checkoutIdempotencyKey(
  request: Pick<CheckoutRequest, "accountId" | "tier" | "interval" | "promotionCode">,
  nowMs: number
): Promise<string> {
  const windowStart = Math.floor(nowMs / BILLING_CLIENT.checkoutKeyWindowMs) * BILLING_CLIENT.checkoutKeyWindowMs;
  const code = request.promotionCode ?? "";
  // Hashed past a few characters so a long code cannot push the key over the plane's 255-character limit.
  const codePart = code.length <= MAX_INLINE_CODE_LENGTH ? encodeURIComponent(code) : `sha256-${await sha256Hex(code)}`;
  return `checkout:${request.accountId}:${request.tier}:${request.interval}:${codePart}:${windowStart}`;
}

/**
 * One key per org, purchase intent and window, as for plans: a retry or a double click gets the one checkout, and a
 * later window a new one, since the plane replays a stored answer for as long as it keeps the key.
 */
export async function marketplaceCheckoutIdempotencyKey(
  request: Pick<MarketplaceCheckoutRequest, "accountId" | "intentId">,
  nowMs: number
): Promise<string> {
  const windowStart = Math.floor(nowMs / BILLING_CLIENT.checkoutKeyWindowMs) * BILLING_CLIENT.checkoutKeyWindowMs;
  const intentPart =
    request.intentId.length <= MAX_INLINE_CODE_LENGTH
      ? encodeURIComponent(request.intentId)
      : `sha256-${await sha256Hex(request.intentId)}`;
  return `marketplace-checkout:${request.accountId}:${intentPart}:${windowStart}`;
}

/** One key per person, terms and window, as for plans: a double click or a retry gets the one checkout. */
export function sponsorshipCheckoutIdempotencyKey(
  request: Pick<SponsorshipCheckoutRequest, "userId" | "amountCents" | "interval">,
  nowMs: number
): string {
  const windowStart = Math.floor(nowMs / BILLING_CLIENT.checkoutKeyWindowMs) * BILLING_CLIENT.checkoutKeyWindowMs;
  return `sponsorship-checkout:${request.userId}:${request.interval}:${request.amountCents}:${windowStart}`;
}

function userPath(userId: string): string {
  return `/v1/billing/users/${encodeURIComponent(userId)}`;
}

function sponsorshipPath(userId: string, sponsorshipId: string): string {
  return `${userPath(userId)}/sponsorships/${encodeURIComponent(sponsorshipId)}`;
}

/** Longest promotion code or intent id kept readable in a checkout key. */
const MAX_INLINE_CODE_LENGTH = 40;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Whose billing a call acts for; the plane refuses a key bound to the other owner, so each owner has its own key. */
export type RouteOwner = "org" | "user" | "public";

export interface BillingClientConfig {
  baseUrl: string;
  orgKey: string;
  userKey: string;
}

/** Set once the unbound-key fallback has been announced, so a busy deployment logs it a single time per isolate. */
let legacyKeyAnnounced = false;

/**
 * The deployment's plane credentials, or null on a deployment without the service. Throws when the URL is set and
 * exactly one of the two owner keys is, since half a configuration would fail on the other owner's first call.
 * While neither owner key is set, MAINTENANCE_API_KEY serves both owners.
 */
export function billingConfigFromEnv(env: Record<string, string | undefined>): BillingClientConfig | null {
  const baseUrl = env.MAINTENANCE_API_URL;
  if (!baseUrl) {
    return null;
  }
  const orgKey = env.MAINTENANCE_BILLING_ORG_KEY || undefined;
  const userKey = env.MAINTENANCE_BILLING_USER_KEY || undefined;
  const cleanBase = baseUrl.replace(/\/+$/, "");
  if (orgKey !== undefined && userKey !== undefined) {
    return { baseUrl: cleanBase, orgKey, userKey };
  }
  if (orgKey !== undefined || userKey !== undefined) {
    const missing = orgKey === undefined ? "MAINTENANCE_BILLING_ORG_KEY" : "MAINTENANCE_BILLING_USER_KEY";
    throw new Error(`Billing is half configured: ${missing} is not set. Set both owner keys or neither.`);
  }
  const legacyKey = env.MAINTENANCE_API_KEY || undefined;
  if (legacyKey === undefined) {
    return null;
  }
  if (!legacyKeyAnnounced) {
    legacyKeyAnnounced = true;
    console.warn(
      "billing uses MAINTENANCE_API_KEY for both owners; set MAINTENANCE_BILLING_ORG_KEY and MAINTENANCE_BILLING_USER_KEY instead"
    );
  }
  return { baseUrl: cleanBase, orgKey: legacyKey, userKey: legacyKey };
}

function errorFrom(text: string, status: number): BillingError {
  try {
    const parsed = JSON.parse(text) as { error?: { code?: unknown; message?: unknown } };
    const { code, message } = parsed.error ?? {};
    if (typeof code === "string" && typeof message === "string" && KNOWN_CODES.has(code)) {
      return { code: code as BillingErrorCode, message };
    }
  } catch {
    // A proxy's HTML or an empty body: the status alone decides below.
  }
  if (status === 401 || status === 403) {
    return { code: "unauthorized", message: "The billing service refused this deployment's credential." };
  }
  if (status === 400) {
    return { code: "bad_request", message: "The billing service rejected the request." };
  }
  if (status === 502 || status === 503) {
    return { code: "payment_unavailable", message: "Billing is unavailable; retry later." };
  }
  return { code: "unexpected_response", message: `The billing service answered ${status}.` };
}

interface Call {
  owner: RouteOwner;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  body?: unknown;
  idempotencyKey?: string;
}

type CheckoutSurface = Schemas["BillingCheckoutBody"]["surface"];

/** `hosted` is the plane's default and is left out, because a plane too old for the choice refuses a field it does not know. */
type WithDefaultSurface<Body extends { surface: CheckoutSurface }> = Omit<Body, "surface"> &
  Partial<Pick<Body, "surface">>;

function checkoutCall(purchase: CheckoutPurchase, surface: CheckoutSurface): Call {
  const post = { method: "POST", idempotencyKey: purchase.idempotencyKey } as const;
  const choice = surface === "hosted" ? {} : { surface };
  switch (purchase.kind) {
    case "plan":
      return {
        ...post,
        owner: "org",
        path: `/v1/billing/accounts/${encodeURIComponent(purchase.accountId)}/checkouts`,
        body: {
          plan: purchase.tier,
          interval: purchase.interval,
          promotionCode: purchase.promotionCode ?? null,
          ...choice,
        } satisfies WithDefaultSurface<Schemas["BillingCheckoutBody"]>,
      };
    case "pack":
      return {
        ...post,
        owner: "org",
        path: `/v1/billing/accounts/${encodeURIComponent(purchase.accountId)}/awake-pack-checkouts`,
        body: { packs: 1, ...choice } satisfies WithDefaultSurface<Schemas["BillingAwakePackCheckoutBody"]>,
      };
    case "module":
      return {
        ...post,
        owner: "org",
        path: `/v1/billing/accounts/${encodeURIComponent(purchase.accountId)}/marketplace-checkouts`,
        body: { intentId: purchase.intentId, ...choice } satisfies WithDefaultSurface<
          Schemas["BillingMarketplaceCheckoutBody"]
        >,
      };
    case "sponsorship":
      return {
        ...post,
        owner: "user",
        path: `${userPath(purchase.userId)}/sponsorship-checkouts`,
        body: {
          amountCents: purchase.amountCents,
          interval: purchase.interval,
          returnUrl: purchase.returnUrl,
          ...choice,
        } satisfies WithDefaultSurface<Schemas["BillingSponsorshipCheckoutBody"]>,
      };
  }
}

/** The facade over HTTP. Built per action call; it holds no state beyond its credential. */
export class HttpBillingClient implements BillingClient {
  constructor(private readonly config: BillingClientConfig) {}

  ensure(accountId: string) {
    return this.send(
      {
        owner: "org",
        method: "POST",
        path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/ensure`,
        idempotencyKey: ensureIdempotencyKey(accountId),
      },
      ensureSchema
    );
  }

  reportEnsureMiss(accountId: string, reason: string) {
    return this.send(
      {
        owner: "org",
        method: "POST",
        path: `/v1/billing/accounts/org/${encodeURIComponent(accountId)}/ensure-miss`,
        body: { reason } satisfies Schemas["BillingEnsureMissBody"],
      },
      ensureMissSchema
    );
  }

  startCheckout(request: CheckoutRequest) {
    return this.sendForUrl(checkoutCall({ ...request, kind: "plan" }, "hosted"), checkoutOpenedSchema);
  }

  startEmbeddedCheckout(purchase: CheckoutPurchase) {
    return this.send(checkoutCall(purchase, "embedded"), embeddedCheckoutSchema);
  }

  acceptCheckoutTerms(checkoutId: string, owner: CheckoutOwner) {
    return this.send(
      {
        owner: "userId" in owner ? "user" : "org",
        method: "POST",
        path: `/v1/billing/checkouts/${encodeURIComponent(checkoutId)}/terms-acceptance?${new URLSearchParams(owner)}`,
      },
      noContentSchema
    );
  }

  startMarketplaceCheckout(request: MarketplaceCheckoutRequest) {
    return this.sendForUrl(checkoutCall({ ...request, kind: "module" }, "hosted"), checkoutOpenedSchema);
  }

  startAwakePackCheckout(request: AwakePackCheckoutRequest) {
    return this.sendForUrl(checkoutCall({ ...request, kind: "pack" }, "hosted"), checkoutOpenedSchema);
  }

  openPortal(accountId: string) {
    return this.sendForUrl(
      { owner: "org", method: "POST", path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/portal-sessions` },
      urlSchema
    );
  }

  async listInvoices(accountId: string) {
    const result = await this.send(
      { owner: "org", method: "GET", path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/invoices` },
      invoicesSchema
    );
    if (!result.ok) {
      return result;
    }
    return billingOk(
      result.value.invoices.map((invoice) => ({
        ...invoice,
        periodStart: Date.parse(invoice.periodStart),
        pdfUrl: invoice.pdfUrl ?? null,
      }))
    );
  }

  async listPurchases(accountId: string) {
    const result = await this.send(
      { owner: "org", method: "GET", path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/purchases` },
      purchasesSchema
    );
    if (!result.ok) {
      return result;
    }
    return billingOk(result.value.purchases.map((purchase) => ({ ...purchase, paidAt: Date.parse(purchase.paidAt) })));
  }

  async billingSettings(accountId: string) {
    const result = await this.send(
      { owner: "org", method: "GET", path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/settings` },
      billingSettingsWireSchema
    );
    return result.ok ? billingOk({ ...result.value, cancelAt: epochOrNull(result.value.cancelAt) }) : result;
  }

  updateBillingEmail(accountId: string, email: string) {
    return this.send(
      {
        owner: "org",
        method: "PUT",
        path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/email`,
        body: { email } satisfies Schemas["BillingEmailBody"],
      },
      noContentSchema
    );
  }

  async setPlanCancellation(accountId: string, cancel: boolean) {
    const result = await this.send(
      {
        owner: "org",
        method: "POST",
        path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/${cancel ? "cancel" : "resume"}`,
      },
      planCancellationWireSchema
    );
    return result.ok ? billingOk({ cancelAt: epochOrNull(result.value.cancelAt) }) : result;
  }

  planPaymentMethodSession(accountId: string, returnUrl: string) {
    return this.sendForUrl(
      {
        owner: "org",
        method: "POST",
        path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/payment-method-sessions`,
        body: { returnUrl } satisfies WithDefaultSurface<Schemas["BillingPaymentMethodSessionBody"]>,
      },
      urlSchema
    );
  }

  embeddedPlanPaymentMethodSession(accountId: string, returnUrl: string) {
    return this.send(
      {
        owner: "org",
        method: "POST",
        path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/payment-method-sessions`,
        body: { returnUrl, surface: "embedded" } satisfies Schemas["BillingPaymentMethodSessionBody"],
      },
      embeddedSessionSchema
    );
  }

  async previewPlanChange(accountId: string, target: { plan: BillingTier; interval: BillingInterval }) {
    const result = await this.send(
      {
        owner: "org",
        method: "POST",
        path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/plan-change/preview`,
        body: target satisfies Schemas["BillingPlanTarget"],
      },
      planChangePreviewWireSchema
    );
    if (!result.ok) {
      return result;
    }
    const { effectiveAt, next, ...rest } = result.value;
    return billingOk({ ...rest, effectiveAt: Date.parse(effectiveAt), next: { ...next, at: Date.parse(next.at) } });
  }

  async changePlan(accountId: string, target: { plan: BillingTier; interval: BillingInterval }) {
    const result = await this.send(
      {
        owner: "org",
        method: "POST",
        path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/plan-change`,
        body: target satisfies Schemas["BillingPlanTarget"],
      },
      planChangeOutcomeWireSchema
    );
    if (!result.ok) {
      return result;
    }
    const { kind, scheduled } = result.value;
    if (kind === "scheduled" && scheduled !== null) {
      return billingOk<PlanChangeOutcome>({ kind, change: { ...scheduled, at: Date.parse(scheduled.at) } });
    }
    if (kind === "scheduled") {
      return billingErr<PlanChangeOutcome>(
        "unexpected_response",
        "The billing service booked a plan change without saying when."
      );
    }
    return billingOk<PlanChangeOutcome>({ kind });
  }

  async scheduledPlanChange(accountId: string) {
    const result = await this.send(
      { owner: "org", method: "GET", path: `/v1/billing/accounts/${encodeURIComponent(accountId)}/plan-change` },
      planChangeStateWireSchema
    );
    if (!result.ok) {
      return result;
    }
    const { scheduled } = result.value;
    return billingOk(scheduled === null ? null : { ...scheduled, at: Date.parse(scheduled.at) });
  }

  twitchWaiver(accountId: string) {
    return this.sendTwitchWaiver({ owner: "org", method: "GET", path: twitchWaiverPath(accountId) });
  }

  linkTwitch(accountId: string, twitchUserId: string) {
    return this.sendTwitchWaiver({
      owner: "org",
      method: "PUT",
      path: twitchLinkPath(accountId),
      body: { twitchUserId } satisfies Schemas["BillingTwitchLinkBody"],
    });
  }

  unlinkTwitch(accountId: string) {
    return this.sendTwitchWaiver({ owner: "org", method: "DELETE", path: twitchLinkPath(accountId) });
  }

  private async sendTwitchWaiver(call: Call): Promise<BillingResult<TwitchWaiver>> {
    const result = await this.send(call, twitchWaiverWireSchema);
    if (!result.ok) {
      return result;
    }
    const { enabled, planWaivable, link, lastDecision } = result.value;
    return billingOk({
      enabled,
      planWaivable,
      link: link === null ? null : { grantState: link.grantState, linkedAt: Date.parse(link.linkedAt) },
      lastDecision:
        lastDecision === null
          ? null
          : {
              outcome: lastDecision.outcome,
              periodStart: Date.parse(lastDecision.periodStart),
              decidedAt: Date.parse(lastDecision.decidedAt),
            },
    });
  }

  async lookupPromotionCode(code: string) {
    const result = await this.send(
      { owner: "org", method: "GET", path: `/v1/billing/promotion-codes/${encodeURIComponent(code.trim())}` },
      appliedDiscountSchema
    );
    if (!result.ok && result.error.code === "promotion_code_not_found") {
      return billingOk(null);
    }
    return result;
  }

  checkoutState(checkoutId: string, accountId: string) {
    return this.send(
      {
        owner: "org",
        method: "GET",
        path: `/v1/billing/checkouts/${encodeURIComponent(checkoutId)}?accountId=${encodeURIComponent(accountId)}`,
      },
      checkoutViewSchema
    );
  }

  async planPrices() {
    const result = await this.send({ owner: "public", method: "GET", path: "/v1/billing/prices" }, planPricesSchema);
    return result.ok ? billingOk(result.value.prices) : result;
  }

  sponsorshipTerms() {
    return this.send({ owner: "user", method: "GET", path: "/v1/billing/sponsorship-terms" }, sponsorshipTermsSchema);
  }

  startSponsorshipCheckout(request: SponsorshipCheckoutRequest) {
    return this.sendForUrl(checkoutCall({ ...request, kind: "sponsorship" }, "hosted"), checkoutOpenedSchema);
  }

  async listSponsorships(userId: string) {
    const result = await this.send(
      { owner: "user", method: "GET", path: `${userPath(userId)}/sponsorships` },
      sponsorshipsSchema
    );
    if (!result.ok) {
      return result;
    }
    return billingOk(
      result.value.sponsorships.map((sponsorship) => ({
        ...sponsorship,
        currentPeriodEnd: sponsorship.currentPeriodEnd === null ? null : Date.parse(sponsorship.currentPeriodEnd),
        createdAt: Date.parse(sponsorship.createdAt),
        payments: sponsorship.payments.map((payment) => ({ ...payment, paidAt: Date.parse(payment.paidAt) })),
      }))
    );
  }

  async changeSponsorshipAmount(userId: string, sponsorshipId: string, amountCents: number) {
    const result = await this.send(
      {
        owner: "user",
        method: "PATCH",
        path: sponsorshipPath(userId, sponsorshipId),
        body: { amountCents } satisfies Schemas["BillingSponsorshipAmountBody"],
      },
      changedSchema
    );
    return result.ok ? billingOk(null) : result;
  }

  async cancelSponsorship(userId: string, sponsorshipId: string, atPeriodEnd: boolean) {
    const result = await this.send(
      {
        owner: "user",
        method: "POST",
        path: `${sponsorshipPath(userId, sponsorshipId)}/cancel`,
        body: { atPeriodEnd } satisfies Schemas["BillingSponsorshipCancelBody"],
      },
      changedSchema
    );
    return result.ok ? billingOk(null) : result;
  }

  sponsorshipPaymentMethodSession(userId: string, sponsorshipId: string, returnUrl: string) {
    return this.sendForUrl(
      {
        owner: "user",
        method: "POST",
        path: `${sponsorshipPath(userId, sponsorshipId)}/payment-method-sessions`,
        body: { returnUrl } satisfies WithDefaultSurface<Schemas["BillingPaymentMethodSessionBody"]>,
      },
      urlSchema
    );
  }

  embeddedSponsorshipPaymentMethodSession(userId: string, sponsorshipId: string, returnUrl: string) {
    return this.send(
      {
        owner: "user",
        method: "POST",
        path: `${sponsorshipPath(userId, sponsorshipId)}/payment-method-sessions`,
        body: { returnUrl, surface: "embedded" } satisfies Schemas["BillingPaymentMethodSessionBody"],
      },
      embeddedSessionSchema
    );
  }

  sponsorshipCheckoutState(checkoutId: string, userId: string) {
    return this.send(
      {
        owner: "user",
        method: "GET",
        path: `/v1/billing/checkouts/${encodeURIComponent(checkoutId)}?userId=${encodeURIComponent(userId)}`,
      },
      sponsorshipCheckoutViewSchema
    );
  }

  /** Hands a caller a provider URL only if it is one the browser may be sent to. */
  private async sendForUrl<S extends z.ZodType<{ url: string }>>(
    call: Call,
    schema: S
  ): Promise<BillingResult<z.infer<S>>> {
    const result = await this.send(call, schema);
    if (!result.ok) {
      return result;
    }
    const checked = parseHttpsUrl(result.value.url);
    if (!checked.ok) {
      console.error("billing plane returned an unusable URL", { path: call.path, reason: checked.reason });
      return billingErr("unexpected_response", "The billing service answered with a link that cannot be opened.");
    }
    return result;
  }

  private async send<S extends z.ZodType>(call: Call, schema: S): Promise<BillingResult<z.infer<S>>> {
    const headers: Record<string, string> = {};
    if (call.owner !== "public") {
      headers.Authorization = `Bearer ${call.owner === "org" ? this.config.orgKey : this.config.userKey}`;
    }
    if (call.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (call.idempotencyKey !== undefined) {
      headers["Idempotency-Key"] = call.idempotencyKey;
    }
    let response: Response;
    let text: string;
    try {
      response = await fetch(`${this.config.baseUrl}${call.path}`, {
        method: call.method,
        headers,
        body: call.body === undefined ? undefined : JSON.stringify(call.body),
        signal: AbortSignal.timeout(BILLING_CLIENT.requestTimeoutMs),
      });
      text = await response.text();
    } catch {
      return billingErr("unreachable", "The billing service did not answer.");
    }
    if (!response.ok) {
      return { ok: false, error: errorFrom(text, response.status) };
    }
    let body: unknown;
    try {
      body = response.status === 204 ? null : JSON.parse(text);
    } catch {
      return billingErr("unexpected_response", "The billing service answered with something that is not JSON.");
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return billingErr(
        "unexpected_response",
        `The billing service answered an unexpected shape: ${parsed.error.message}`
      );
    }
    return billingOk(parsed.data);
  }
}

/**
 * The deployment's client, or null when the plane is not configured. Called
 * from an action handler, which is the composition root: no process outlives
 * one call to hold a shared client.
 */
export function billingClientFromEnv(): BillingClient | null {
  const config = billingConfigFromEnv(process.env);
  return config === null ? null : new HttpBillingClient(config);
}
