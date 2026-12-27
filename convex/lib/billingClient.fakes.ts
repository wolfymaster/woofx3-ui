import {
  type AppliedDiscount,
  type AwakePackCheckoutRequest,
  type BillingClient,
  type BillingInterval,
  type BillingPurchase,
  type BillingResult,
  type BillingSettings,
  type BillingTier,
  billingOk,
  type CheckoutOwner,
  type CheckoutPurchase,
  type CheckoutRequest,
  type CheckoutView,
  type Invoice,
  type MarketplaceCheckoutRequest,
  type PlanChangeOutcome,
  type PlanChangePreview,
  type PlanPrice,
  type ScheduledPlanChange,
  type Sponsorship,
  type SponsorshipCheckoutRequest,
  type SponsorshipCheckoutView,
  type SponsorshipTerms,
} from "./billingClient";
import type { TwitchWaiver } from "./twitchWaiver";

// A scripted BillingClient for tests. The second dot in the file name keeps
// Convex from deploying it, as it does for *.test.ts.

export interface BillingCall {
  command:
    | "ensure"
    | "reportEnsureMiss"
    | "startCheckout"
    | "startEmbeddedCheckout"
    | "acceptCheckoutTerms"
    | "embeddedSponsorshipPaymentMethodSession"
    | "startMarketplaceCheckout"
    | "startAwakePackCheckout"
    | "openPortal"
    | "listInvoices"
    | "listPurchases"
    | "billingSettings"
    | "updateBillingEmail"
    | "setPlanCancellation"
    | "planPaymentMethodSession"
    | "embeddedPlanPaymentMethodSession"
    | "previewPlanChange"
    | "changePlan"
    | "scheduledPlanChange"
    | "twitchWaiver"
    | "linkTwitch"
    | "unlinkTwitch"
    | "lookupPromotionCode"
    | "checkoutState"
    | "planPrices"
    | "sponsorshipTerms"
    | "startSponsorshipCheckout"
    | "listSponsorships"
    | "changeSponsorshipAmount"
    | "cancelSponsorship"
    | "sponsorshipPaymentMethodSession"
    | "sponsorshipCheckoutState";
  args: unknown[];
}

/** Answers every command with a plausible success unless a field is set; records each call. */
export class FakeBillingClient implements BillingClient {
  readonly calls: BillingCall[] = [];
  ensureAnswer: BillingResult<{ accountId: string; version: number }> | null = null;
  checkoutAnswer: BillingResult<{ url: string; checkoutId: string }> = billingOk({
    url: "https://pay.example/c/1",
    checkoutId: "11111111-1111-4111-8111-111111111111",
  });
  portalAnswer: BillingResult<{ url: string }> = billingOk({ url: "https://pay.example/portal" });
  invoicesAnswer: BillingResult<Invoice[]> = billingOk([]);
  purchasesAnswer: BillingResult<BillingPurchase[]> = billingOk([]);
  settingsAnswer: BillingResult<BillingSettings> = billingOk({ email: null, paymentMethod: null, cancelAt: null });
  previewAnswer: BillingResult<PlanChangePreview> = billingOk({
    timing: "now",
    effectiveAt: 0,
    currency: "usd",
    lines: [],
    dueNowCents: 0,
    next: { amountCents: 2_000, at: 0 },
  });
  changeAnswer: BillingResult<PlanChangeOutcome> = billingOk({ kind: "applied" });
  scheduledAnswer: BillingResult<ScheduledPlanChange | null> = billingOk(null);
  waiverAnswer: BillingResult<TwitchWaiver> = billingOk({
    enabled: true,
    planWaivable: true,
    link: null,
    lastDecision: null,
  });
  promotionAnswer: BillingResult<AppliedDiscount | null> = billingOk(null);
  checkoutStateAnswer: BillingResult<CheckoutView> | null = null;
  pricesAnswer: BillingResult<PlanPrice[]> = billingOk([
    { plan: "basic", interval: "month", amountCents: 500, currency: "usd" },
    { plan: "starter", interval: "month", amountCents: 1_000, currency: "usd" },
    { plan: "starter", interval: "year", amountCents: 10_000, currency: "usd" },
    { plan: "pro", interval: "month", amountCents: 2_000, currency: "usd" },
    { plan: "pro", interval: "year", amountCents: 20_000, currency: "usd" },
  ]);
  termsAnswer: BillingResult<SponsorshipTerms> = billingOk({
    minCents: 10_000,
    maxCents: 100_000_000,
    currency: "usd",
  });
  sponsorshipsAnswer: BillingResult<Sponsorship[]> = billingOk([]);
  sponsorshipChangeAnswer: BillingResult<null> = billingOk(null);
  sponsorshipCheckoutStateAnswer: BillingResult<SponsorshipCheckoutView> | null = null;

  async ensure(accountId: string) {
    this.calls.push({ command: "ensure", args: [accountId] });
    return this.ensureAnswer ?? billingOk({ accountId, version: 1 });
  }

  async reportEnsureMiss(accountId: string, reason: string) {
    this.calls.push({ command: "reportEnsureMiss", args: [accountId, reason] });
    return billingOk({ attempts: 1 });
  }

  async startCheckout(request: CheckoutRequest) {
    this.calls.push({ command: "startCheckout", args: [request] });
    return this.checkoutAnswer;
  }

  async startEmbeddedCheckout(purchase: CheckoutPurchase) {
    this.calls.push({ command: "startEmbeddedCheckout", args: [purchase] });
    return billingOk({
      clientSecret: "cs_fake_secret",
      publishableKey: "pk_test_fake",
      checkoutId: "11111111-1111-4111-8111-111111111111",
      returnUrl: "https://app.test/account?checkout=done",
      cancelUrl: "https://app.test/account?checkout=cancelled",
    });
  }

  async acceptCheckoutTerms(checkoutId: string, owner: CheckoutOwner) {
    this.calls.push({ command: "acceptCheckoutTerms", args: [checkoutId, owner] });
    return billingOk(null);
  }

  async embeddedSponsorshipPaymentMethodSession(userId: string, sponsorshipId: string, returnUrl: string) {
    this.calls.push({ command: "embeddedSponsorshipPaymentMethodSession", args: [userId, sponsorshipId, returnUrl] });
    return billingOk({ clientSecret: "cs_fake_secret", publishableKey: "pk_test_fake" });
  }

  async startMarketplaceCheckout(request: MarketplaceCheckoutRequest) {
    this.calls.push({ command: "startMarketplaceCheckout", args: [request] });
    return this.checkoutAnswer;
  }

  async startAwakePackCheckout(request: AwakePackCheckoutRequest) {
    this.calls.push({ command: "startAwakePackCheckout", args: [request] });
    return this.checkoutAnswer;
  }

  async openPortal(accountId: string) {
    this.calls.push({ command: "openPortal", args: [accountId] });
    return this.portalAnswer;
  }

  async listInvoices(accountId: string) {
    this.calls.push({ command: "listInvoices", args: [accountId] });
    return this.invoicesAnswer;
  }

  async listPurchases(accountId: string) {
    this.calls.push({ command: "listPurchases", args: [accountId] });
    return this.purchasesAnswer;
  }

  async billingSettings(accountId: string) {
    this.calls.push({ command: "billingSettings", args: [accountId] });
    return this.settingsAnswer;
  }

  async updateBillingEmail(accountId: string, email: string) {
    this.calls.push({ command: "updateBillingEmail", args: [accountId, email] });
    return billingOk(null);
  }

  async setPlanCancellation(accountId: string, cancel: boolean) {
    this.calls.push({ command: "setPlanCancellation", args: [accountId, cancel] });
    return billingOk({ cancelAt: cancel ? 0 : null });
  }

  async planPaymentMethodSession(accountId: string, returnUrl: string) {
    this.calls.push({ command: "planPaymentMethodSession", args: [accountId, returnUrl] });
    return billingOk({ url: "https://pay.example/card" });
  }

  async embeddedPlanPaymentMethodSession(accountId: string, returnUrl: string) {
    this.calls.push({ command: "embeddedPlanPaymentMethodSession", args: [accountId, returnUrl] });
    return billingOk({ clientSecret: "cs_fake_secret", publishableKey: "pk_test_fake" });
  }

  async previewPlanChange(accountId: string, target: { plan: BillingTier; interval: BillingInterval }) {
    this.calls.push({ command: "previewPlanChange", args: [accountId, target] });
    return this.previewAnswer;
  }

  async changePlan(accountId: string, target: { plan: BillingTier; interval: BillingInterval }) {
    this.calls.push({ command: "changePlan", args: [accountId, target] });
    return this.changeAnswer;
  }

  async scheduledPlanChange(accountId: string) {
    this.calls.push({ command: "scheduledPlanChange", args: [accountId] });
    return this.scheduledAnswer;
  }

  async twitchWaiver(accountId: string) {
    this.calls.push({ command: "twitchWaiver", args: [accountId] });
    return this.waiverAnswer;
  }

  async linkTwitch(accountId: string, twitchUserId: string) {
    this.calls.push({ command: "linkTwitch", args: [accountId, twitchUserId] });
    return this.waiverAnswer;
  }

  async unlinkTwitch(accountId: string) {
    this.calls.push({ command: "unlinkTwitch", args: [accountId] });
    return this.waiverAnswer;
  }

  async lookupPromotionCode(code: string) {
    this.calls.push({ command: "lookupPromotionCode", args: [code] });
    return this.promotionAnswer;
  }

  async checkoutState(checkoutId: string, accountId: string) {
    this.calls.push({ command: "checkoutState", args: [checkoutId, accountId] });
    return this.checkoutStateAnswer ?? billingOk({ id: checkoutId, accountId, state: "open" as const });
  }

  async planPrices() {
    this.calls.push({ command: "planPrices", args: [] });
    return this.pricesAnswer;
  }

  async sponsorshipTerms() {
    this.calls.push({ command: "sponsorshipTerms", args: [] });
    return this.termsAnswer;
  }

  async startSponsorshipCheckout(request: SponsorshipCheckoutRequest) {
    this.calls.push({ command: "startSponsorshipCheckout", args: [request] });
    return this.checkoutAnswer;
  }

  async listSponsorships(userId: string) {
    this.calls.push({ command: "listSponsorships", args: [userId] });
    return this.sponsorshipsAnswer;
  }

  async changeSponsorshipAmount(userId: string, sponsorshipId: string, amountCents: number) {
    this.calls.push({ command: "changeSponsorshipAmount", args: [userId, sponsorshipId, amountCents] });
    return this.sponsorshipChangeAnswer;
  }

  async cancelSponsorship(userId: string, sponsorshipId: string, atPeriodEnd: boolean) {
    this.calls.push({ command: "cancelSponsorship", args: [userId, sponsorshipId, atPeriodEnd] });
    return this.sponsorshipChangeAnswer;
  }

  async sponsorshipPaymentMethodSession(userId: string, sponsorshipId: string, returnUrl: string) {
    this.calls.push({ command: "sponsorshipPaymentMethodSession", args: [userId, sponsorshipId, returnUrl] });
    return this.portalAnswer;
  }

  async sponsorshipCheckoutState(checkoutId: string, userId: string) {
    this.calls.push({ command: "sponsorshipCheckoutState", args: [checkoutId, userId] });
    return this.sponsorshipCheckoutStateAnswer ?? billingOk({ id: checkoutId, state: "open" as const });
  }
}
