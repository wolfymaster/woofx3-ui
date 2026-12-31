import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { AppliedDiscount, ScheduledPlanChange } from "@convex/lib/billingClient";
import { type BillingInterval, PLAN_TIERS, type PlanTier } from "@convex/lib/organization";
import type { OrgSubscription } from "@convex/organizations";
import { useAction } from "convex/react";
import { Check } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useSearch } from "wouter";
import { BillingSummary, type BillingSummaryItem } from "@/billing/billing-summary";
import { describeDiscount, formatDay, formatPrice, planName } from "@/billing/format";
import { billedInterval, isSoldYearly, PLAN_DETAILS, planMove } from "@/billing/plan-details";
import { ProviderRedirectButton, useProviderRedirect } from "@/billing/provider-redirect";
import { StatusBanner } from "@/billing/status-banner";
import { useOwnBillingSettings, useOwnCheckout } from "@/billing/use-own-checkout";
import { type PlanPrices, usePlanPrices } from "@/billing/use-plan-prices";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";
import { AnalyticsEvent } from "@/lib/analytics";
import { useAnalytics, useTrackCheckoutCompleted } from "@/lib/analytics-context";
import {
  CHECKOUT_CANCELLED_TEXT,
  CHECKOUT_POLL_TEXT,
  HOURS_POLL_TEXT,
  parseCheckoutReturn,
} from "@/lib/checkout-return";
import { useLogger } from "@/lib/logger-context";
import { useCheckoutPoll } from "@/lib/use-checkout-poll";
import { cn } from "@/lib/utils";
import { type BillingView, billingView, checkoutRefusalAction } from "../billing-view";
import { useOrganization } from "../organization-context";
import { PlanChangeDialog, type PlanChangeTarget } from "../plan-change-dialog";
import { PlanEnding } from "../plan-ending";
import { billingSubject, exemptionText, planLabel, stateLabel, subscriptionNotice } from "../subscription-text";
import { TwitchWaiverCard } from "../twitch-waiver-card";
import { useSelfHostedFallback } from "../use-self-hosted-fallback";

const INTERVALS: Array<{ interval: BillingInterval; label: string; note?: string }> = [
  { interval: "month", label: "Monthly" },
  { interval: "year", label: "Yearly", note: "2 months free" },
];

/** "Starter, monthly - $60/mo" while a provider subscription sets the interval; the plan name alone otherwise. */
function planSummary(subscription: OrgSubscription, { prices, names }: PlanPrices): string {
  if (subscription.plan === null || subscription.interval === null) {
    return planLabel(subscription, names);
  }
  return `${planLabel(subscription, names)} - ${formatPrice(prices, subscription.plan, subscription.interval)}`;
}

/** Whether the plans are only shown: a self-hosted organization has nothing to buy. A complimentary one may still buy. */
function isReadOnly(view: BillingView): boolean {
  return view.kind === "no_subscription_needed";
}

/** The plan and interval an organization pays for through the provider; null before it has bought one. */
function currentTarget(view: BillingView): PlanChangeTarget | null {
  if (view.kind !== "provider_managed" || view.subscription.plan === null) {
    return null;
  }
  return { plan: view.subscription.plan, interval: view.subscription.interval ?? "month" };
}

function UpgradeOptions({
  prices,
  names,
  view,
  onChange,
}: PlanPrices & { view: BillingView; onChange: (target: PlanChangeTarget) => void }) {
  const { organization } = useOrganization();
  const startCheckout = useAction(api.billingCommands.startCheckout);
  const openPortal = useAction(api.billingCommands.openPortal);
  const previewPromotionCode = useAction(api.billingCommands.previewPromotionCode);
  const current = currentTarget(view);
  const [interval, setInterval] = useState<BillingInterval>(current?.interval ?? "month");
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<{ code: string; discount: AppliedDiscount | null } | null>(null);
  const { busy, go } = useProviderRedirect();
  const analytics = useAnalytics();
  const ownCheckout = useOwnCheckout();
  const readOnly = isReadOnly(view);
  const changesExisting = view.kind === "provider_managed";

  async function applyCode() {
    try {
      const discount = await previewPromotionCode({ accountId: organization.accountId, code });
      setPreview({ code: code.trim(), discount });
    } catch (error) {
      toast({
        title: "Couldn't check the code. Try again.",
        description: actionErrorMessage(error),
        variant: "destructive",
      });
    }
  }

  const promotionCode = preview?.discount ? preview.code : undefined;
  function choiceLabel(plan: PlanTier): string {
    if (isCurrent(plan)) {
      return "Your plan";
    }
    if (isTrialPlan(plan)) {
      return `Start paying: ${formatPrice(prices, plan, billedInterval(plan, interval))} now, your trial ends`;
    }
    if (!changesExisting) {
      return `Choose ${planName(names, plan)}`;
    }
    if (current === null) {
      return `Choose ${planName(names, plan)}`;
    }
    switch (planMove(current.plan, plan)) {
      case "same":
        return `Switch to ${interval === "year" ? "yearly" : "monthly"} billing`;
      case "up":
        return `Upgrade to ${planName(names, plan)}`;
      case "down":
        return `Downgrade to ${planName(names, plan)}`;
    }
  }
  const isTrialPlan = (plan: PlanTier) =>
    view.kind === "choose_plan" && view.subscription.state === "trialing" && view.subscription.plan === plan;
  const isCurrent = (plan: PlanTier) =>
    current !== null && plan === current.plan && billedInterval(plan, interval) === current.interval;

  function choose(plan: PlanTier) {
    const billed = billedInterval(plan, interval);
    if (changesExisting) {
      onChange({ plan, interval: billed });
      return;
    }
    const terms = { accountId: organization.accountId, plan, interval: billed, promotionCode };
    if (ownCheckout) {
      analytics.track(AnalyticsEvent.CheckoutStarted, { plan, interval: billed });
      return ownCheckout({ kind: "plan", ...terms });
    }
    return go(async () => {
      try {
        const target = await startCheckout(terms);
        analytics.track(AnalyticsEvent.CheckoutStarted, { plan, interval: billed });
        return target;
      } catch (error) {
        const action = checkoutRefusalAction(error);
        if (action === "open_portal") {
          toast({ title: "Update your payment method", description: actionErrorMessage(error) });
          return openPortal({ accountId: organization.accountId });
        }
        if (action === "contact_support") {
          toast({ title: "Account paused", description: actionErrorMessage(error), variant: "destructive" });
          return null;
        }
        throw error;
      }
    });
  }

  return (
    <section className="space-y-6" data-testid="section-upgrade-options">
      <div className="space-y-1 text-center">
        <h2 className="text-lg font-semibold">
          {readOnly ? "Hosted plans" : changesExisting ? "All plans" : "Choose a plan"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {readOnly
            ? "What woofx3 runs on when we host it."
            : changesExisting
              ? "Compare plans and change yours any time."
              : view.kind === "exempt"
                ? "Choosing a plan ends your free period and starts billing right away."
                : "Pick a plan to get started."}
        </p>
      </div>
      <fieldset className="mx-auto flex w-fit items-center gap-1 rounded-lg bg-muted p-1">
        <legend className="sr-only">Billing period</legend>
        {INTERVALS.map(({ interval: option, label, note }) => (
          <Button
            key={option}
            type="button"
            size="sm"
            variant={interval === option ? "secondary" : "ghost"}
            aria-pressed={interval === option}
            onClick={() => setInterval(option)}
            data-testid={`toggle-interval-${option}`}
          >
            {label}
            {note ? <span className="ml-1.5 text-xs text-muted-foreground">{note}</span> : null}
          </Button>
        ))}
      </fieldset>
      <div className="grid gap-4 xl:grid-cols-3">
        {PLAN_TIERS.map((plan) => {
          const details = PLAN_DETAILS[plan];
          return (
            <Card
              key={plan}
              className={cn("flex flex-col", isCurrent(plan) && "border-primary ring-1 ring-primary")}
              data-testid={`card-plan-${plan}`}
            >
              <CardHeader>
                <CardTitle className="flex items-baseline justify-between">
                  <span className="flex items-center gap-2">
                    {planName(names, plan)}
                    {isCurrent(plan) ? <Badge data-testid={`badge-current-${plan}`}>Current plan</Badge> : null}
                  </span>
                  <span className="text-lg font-normal">
                    {formatPrice(prices, plan, billedInterval(plan, interval))}
                  </span>
                </CardTitle>
                {isSoldYearly(plan) ? null : (
                  <p className="text-xs text-muted-foreground" data-testid={`text-monthly-only-${plan}`}>
                    Billed monthly only
                  </p>
                )}
                <CardDescription>{details.tagline}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between gap-4">
                <PlanHighlights items={details.highlights} />
                {readOnly ? null : (
                  <Button
                    disabled={busy || isCurrent(plan)}
                    variant={isCurrent(plan) ? "outline" : "default"}
                    onClick={() => choose(plan)}
                    data-testid={`button-choose-${plan}`}
                  >
                    {choiceLabel(plan)}
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      {changesExisting || readOnly ? null : (
        <Collapsible>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" className="h-auto px-0 text-sm font-normal underline underline-offset-2">
              Have a promotion code?
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-2 pt-2">
            <div className="flex max-w-sm gap-2">
              <Input
                aria-label="Promotion code"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setPreview(null);
                }}
                data-testid="input-promotion-code"
              />
              <Button variant="outline" onClick={applyCode} disabled={code.trim() === ""}>
                Apply
              </Button>
            </div>
            {preview ? (
              <p className="text-sm text-muted-foreground" data-testid="text-promotion-preview">
                {preview.discount ? describeDiscount(preview.discount) : "That code isn't valid."}
              </p>
            ) : null}
          </CollapsibleContent>
        </Collapsible>
      )}
    </section>
  );
}

function PlanHighlights({ items }: { items: string[] }) {
  return (
    <ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-1">
      {items.map((item) => (
        <li key={item} className="flex gap-2">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** What the organization is on now: its plan, where that stands, and what it includes. */
function ActivePlan({
  view,
  planPrices,
  checkoutNotice,
  onCanceled,
}: {
  view: BillingView;
  planPrices: PlanPrices;
  checkoutNotice: React.ReactNode;
  onCanceled: () => void;
}) {
  const ownSettings = useOwnBillingSettings();
  const { organization } = useOrganization();
  const openPortal = useAction(api.billingCommands.openPortal);
  const subscription =
    view.kind === "exempt" || view.kind === "provider_managed" || view.kind === "choose_plan"
      ? view.subscription
      : null;
  const { subscription: spokenOf, engines } = billingSubject(organization, useSelfHostedFallback());
  const warns = subscription !== null && spokenOf !== null;
  const notice = warns ? subscriptionNotice(subscription, engines) : null;
  const exemption = subscription === null ? null : exemptionText(subscription, planPrices.names, engines);
  const discount = organization.subscription?.discount ?? null;
  const plan = subscription?.plan ?? null;

  const items: BillingSummaryItem[] = [];
  if (subscription !== null) {
    items.push({ label: "Current plan", value: planSummary(subscription, planPrices), testId: "text-billing-plan" });
    items.push({ label: "State", value: stateLabel(subscription), testId: "text-billing-state" });
  }
  if (discount !== null) {
    items.push({ label: "Discount", value: discount.label, testId: "text-active-discount" });
  }

  return (
    <Card data-testid="card-active-plan">
      <CardHeader className="items-center text-center">
        <CardTitle className="text-2xl">
          {plan === null ? "Your plan" : `You're on the ${planName(planPrices.names, plan)} plan`}
        </CardTitle>
        {plan !== null ? <CardDescription>{PLAN_DETAILS[plan].tagline}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-6">
        {checkoutNotice}
        {view.kind === "no_subscription_needed" ? (
          <p className="text-center" data-testid="text-no-subscription-needed">
            No subscription needed for self-hosted woofx3.
          </p>
        ) : null}
        {view.kind === "no_plan" ? <p className="text-center">Pick a plan below to get started.</p> : null}
        {exemption ? (
          <p className="text-center text-sm" data-testid="text-exemption">
            {exemption}
          </p>
        ) : null}
        {items.length > 0 ? <BillingSummary items={items} /> : null}
        {notice ? <StatusBanner tone="warning">{notice}</StatusBanner> : null}
        {plan !== null ? <PlanHighlights items={PLAN_DETAILS[plan].highlights} /> : null}
        {view.kind === "provider_managed" && ownSettings ? (
          <PlanEnding onCanceled={onCanceled} paidUntil={view.subscription.nextBillingAt} />
        ) : null}
        {view.kind === "provider_managed" && !ownSettings ? (
          <div className="flex justify-center">
            <ProviderRedirectButton
              label="Manage billing"
              testId="button-manage-billing"
              open={() => openPortal({ accountId: organization.accountId })}
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** The move down booked for the end of the paid period, asked of the plane; null when none is or none is asked for. */
function useScheduledChange(accountId: Id<"accounts">, enabled: boolean) {
  const scheduledPlanChange = useAction(api.billingCommands.scheduledPlanChange);
  const logger = useLogger();
  const [change, setChange] = useState<ScheduledPlanChange | null>(null);
  const [round, setRound] = useState(0);
  // `round` restarts the ask; the answer itself does not depend on it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: round is the reload trigger
  useEffect(() => {
    if (!enabled) {
      setChange(null);
      return;
    }
    let current = true;
    scheduledPlanChange({ accountId }).then(
      (answer) => current && setChange(answer),
      (error: unknown) => logger.warn("Could not read the scheduled plan change", { error, accountId })
    );
    return () => {
      current = false;
    };
  }, [scheduledPlanChange, accountId, enabled, logger, round]);
  return { change, reload: () => setRound((value) => value + 1) };
}

/** A booked move down, with a way to cancel it by asking for the plan the organization is on. */
function ScheduledChangeBanner({
  change,
  current,
  names,
  onKept,
}: {
  change: ScheduledPlanChange;
  current: PlanChangeTarget;
  names: Readonly<Record<string, string>>;
  onKept: () => void;
}) {
  const { organization } = useOrganization();
  const changePlan = useAction(api.billingCommands.changePlan);
  const [busy, setBusy] = useState(false);

  async function keep() {
    setBusy(true);
    try {
      await changePlan({ accountId: organization.accountId, ...current });
      toast({ title: "You're staying on your plan." });
      onKept();
    } catch (error) {
      toast({
        title: "Couldn't cancel the change. Try again.",
        description: actionErrorMessage(error),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <StatusBanner
      tone="info"
      action={
        <Button variant="outline" size="sm" disabled={busy} onClick={keep} data-testid="button-keep-plan">
          Keep my plan
        </Button>
      }
    >
      <span data-testid="text-scheduled-change">
        You'll move to {planName(names, change.plan)} ({change.interval === "year" ? "yearly" : "monthly"}) on{" "}
        {formatDay(change.at)}. You keep your current plan until then.
      </span>
    </StatusBanner>
  );
}

/** The organization's plan and the ones it can move to. Checkout comes back here. */
export default function PlansPage() {
  const { organization } = useOrganization();
  const checkoutState = useAction(api.billingCommands.checkoutState);
  const { accountId } = organization;
  const planPrices = usePlanPrices();
  const askCheckoutState = useCallback(
    async (checkoutId: string) => (await checkoutState({ accountId, checkoutId })).state,
    [checkoutState, accountId]
  );
  const checkoutReturn = parseCheckoutReturn(useSearch());
  const view = billingView(organization);
  const poll = useCheckoutPoll(
    askCheckoutState,
    checkoutReturn.kind === "done" ? checkoutReturn.checkoutId : null,
    view.kind === "provider_managed"
  );

  useTrackCheckoutCompleted(poll, checkoutReturn.kind === "done" ? checkoutReturn.checkoutId : null);

  const current = currentTarget(view);
  const scheduled = useScheduledChange(accountId, view.kind === "provider_managed");
  const [pending, setPending] = useState<PlanChangeTarget | null>(null);
  const [applied, setApplied] = useState<PlanChangeTarget | null>(null);
  // A move up reaches the organization's subscription a moment after the plane makes it.
  const updating = applied !== null && (current?.plan !== applied.plan || current?.interval !== applied.interval);

  const checkoutNotice =
    checkoutReturn.kind === "cancelled" ? (
      <p className="text-center text-sm text-muted-foreground" data-testid="text-checkout-cancelled">
        {CHECKOUT_CANCELLED_TEXT}
      </p>
    ) : checkoutReturn.kind === "done" && view.kind !== "no_subscription_needed" ? (
      <p className="text-center text-sm text-muted-foreground" data-testid="text-checkout-done">
        {poll === null
          ? "Thanks! Your payment is being confirmed, and your plan updates here in a moment."
          : (checkoutReturn.bought === "hours" ? HOURS_POLL_TEXT : CHECKOUT_POLL_TEXT)[poll.phase]}
      </p>
    ) : null;

  return (
    <>
      <PageHeader title="Plans" description="Your plan and what it includes." />
      <div className="space-y-10">
        {scheduled.change !== null && current !== null ? (
          <ScheduledChangeBanner
            change={scheduled.change}
            current={current}
            names={planPrices.names}
            onKept={scheduled.reload}
          />
        ) : null}
        {updating ? (
          <p className="text-center text-sm text-muted-foreground" data-testid="text-plan-updating">
            Your plan is updating. This page refreshes in a moment.
          </p>
        ) : null}
        <ActivePlan view={view} planPrices={planPrices} checkoutNotice={checkoutNotice} onCanceled={scheduled.reload} />
        {view.kind === "provider_managed" || view.kind === "choose_plan" || view.kind === "no_plan" ? (
          <TwitchWaiverCard />
        ) : null}
        <UpgradeOptions {...planPrices} view={view} onChange={setPending} />
      </div>
      {pending === null ? null : (
        <PlanChangeDialog
          accountId={accountId}
          target={pending}
          names={planPrices.names}
          onClose={() => setPending(null)}
          onChanged={(outcome) => {
            setPending(null);
            setApplied(outcome.kind === "applied" ? pending : null);
            scheduled.reload();
          }}
        />
      )}
    </>
  );
}
