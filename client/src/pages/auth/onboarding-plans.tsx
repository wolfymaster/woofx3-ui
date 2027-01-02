import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { isUsable } from "@convex/lib/entitlements";
import type { BillingInterval, PlanTier } from "@convex/lib/organization";
import type { MyOrganization } from "@convex/organizations";
import { useAction, useMutation } from "convex/react";
import { Check, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { formatPrice, planName } from "@/billing/format";
import { ONBOARDING_OFFER, PLAN_DETAILS, TRIAL_DAYS, TRIAL_PLAN } from "@/billing/plan-details";
import { useProviderRedirect } from "@/billing/provider-redirect";
import { useOwnCheckout } from "@/billing/use-own-checkout";
import { usePlanPrices } from "@/billing/use-plan-prices";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { AnalyticsEvent } from "@/lib/analytics";
import { useAnalytics, useTrackCheckoutCompleted } from "@/lib/analytics-context";
import { CHECKOUT_POLL_TEXT } from "@/lib/checkout-return";
import { useLogger } from "@/lib/logger-context";
import { ACCOUNT_PLANS_PATH, SELF_HOSTED_ONBOARDING_PATH } from "@/lib/onboarding-route";
import { useCheckoutPoll } from "@/lib/use-checkout-poll";
import { cn } from "@/lib/utils";
import { RegisterSelfHostedLink } from "./onboarding-self-hosted";

const INTERVALS: Array<{ interval: BillingInterval; label: string; note?: string }> = [
  { interval: "month", label: "Monthly" },
  { interval: "year", label: "Yearly", note: "2 months free" },
];

interface OnboardingPlansProps {
  /** Starts the Basic trial and the engine build; nothing is made until it is called. */
  onStartTrial: () => void;
}

/**
 * The first question of onboarding: which plan. Basic begins its free trial
 * with no card; Starter and Pro go to checkout first and come back to engine
 * setup once paid. An organization is only made when a button is pressed.
 */
export function OnboardingPlans({ onStartTrial }: OnboardingPlansProps) {
  const logger = useLogger();
  const analytics = useAnalytics();
  const ensureMyAccount = useMutation(api.accounts.ensureMyAccount);
  const startCheckout = useAction(api.billingCommands.startCheckout);
  const { prices, names } = usePlanPrices();
  const [interval, setInterval] = useState<BillingInterval>("month");
  const { busy, go } = useProviderRedirect();
  const ownCheckout = useOwnCheckout();

  function buy(plan: "starter" | "pro") {
    return go(async () => {
      try {
        const accountId = await ensureMyAccount({});
        const terms = { accountId, plan, interval };
        if (ownCheckout) {
          analytics.track(AnalyticsEvent.CheckoutStarted, { plan, interval });
          return ownCheckout({ kind: "plan", ...terms });
        }
        const target = await startCheckout(terms);
        analytics.track(AnalyticsEvent.CheckoutStarted, { plan, interval });
        return target;
      } catch (error) {
        logger.error("Could not start checkout", { error });
        toast({ title: "Couldn't start checkout. Try again.", variant: "destructive" });
        return null;
      }
    });
  }

  return (
    <div className="space-y-6" data-testid="screen-onboarding-plans">
      <div className="space-y-1 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Choose your plan</h1>
        <p className="text-sm text-muted-foreground">
          Pick a plan to get your alerts, overlays and chat commands running.
        </p>
      </div>
      <fieldset className="flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] p-1 w-fit mx-auto backdrop-blur-xl">
        <legend className="sr-only">Billing period for Starter and Pro</legend>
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
      <div className="grid gap-4 lg:grid-cols-3">
        <PlanCard
          plan={TRIAL_PLAN}
          title={planName(names, TRIAL_PLAN)}
          price={formatPrice(prices, TRIAL_PLAN, "month")}
          highlight={`${TRIAL_DAYS}-day free trial, no card needed`}
        >
          <Button className="w-full" onClick={onStartTrial} data-testid="button-start-basic-trial">
            Start your {TRIAL_DAYS}-day free trial
          </Button>
          <p className="text-xs text-muted-foreground" data-testid="text-twitch-offer">
            {ONBOARDING_OFFER}
          </p>
        </PlanCard>
        {(["starter", "pro"] as const).map((plan) => (
          <PlanCard
            key={plan}
            plan={plan}
            title={planName(names, plan)}
            price={formatPrice(prices, plan, interval)}
            highlight="Billed up front, no trial"
            emphasised={plan === "pro"}
          >
            <Button className="w-full" disabled={busy} onClick={() => buy(plan)} data-testid={`button-buy-${plan}`}>
              Buy now
            </Button>
          </PlanCard>
        ))}
      </div>
    </div>
  );
}

interface PlanCardProps {
  plan: PlanTier;
  title: string;
  price: string;
  highlight: string;
  emphasised?: boolean;
  children: React.ReactNode;
}

function PlanCard({ plan, title, price, highlight, emphasised = false, children }: PlanCardProps) {
  const details = PLAN_DETAILS[plan];
  return (
    <Card
      className={cn("flex flex-col", emphasised && "border-primary ring-1 ring-primary")}
      data-testid={`card-plan-${plan}`}
    >
      <CardHeader>
        <CardTitle className="flex items-baseline justify-between">
          <span>{title}</span>
          <span className="text-lg font-normal">{price}</span>
        </CardTitle>
        <CardDescription>{details.tagline}</CardDescription>
        <p className="text-sm font-medium text-primary">{highlight}</p>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between gap-4">
        <ul className="space-y-2 text-sm">
          {details.highlights.map((item) => (
            <li key={item} className="flex gap-2">
              <Check className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
        <div className="space-y-2">{children}</div>
      </CardContent>
    </Card>
  );
}

/**
 * In place of the plans for an organization that already has one. It still takes a press to get a hosted engine:
 * someone who deleted theirs, or runs their own, comes through here too.
 */
function PlanAlreadyChosen({ usable, onHosted }: { usable: boolean; onHosted: () => void }) {
  return (
    <Card className="mx-auto max-w-md" data-testid="screen-has-plan">
      <CardHeader>
        <CardTitle>{usable ? "Set up your woofx3" : "Your plan has ended"}</CardTitle>
        <CardDescription>
          {usable
            ? "Your plan includes a woofx3 we run for you."
            : "Choose a plan in your account to get a woofx3 we run for you."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {usable ? (
          <Button className="w-full" onClick={onHosted} data-testid="button-set-up-hosted">
            Set it up
          </Button>
        ) : (
          <Button asChild className="w-full">
            <Link href={ACCOUNT_PLANS_PATH} data-testid="link-choose-plan">
              Choose a plan
            </Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

interface PaymentConfirmingProps {
  accountId: Id<"accounts">;
  checkoutId: string;
  /** Whether the organization's own billing already shows the paid subscription. */
  reflected: boolean;
  onConfirmed: () => void;
  onGiveUp: () => void;
}

/** Waits for the payment provider's word on a checkout, then hands on to the engine build. */
export function PaymentConfirming({ accountId, checkoutId, reflected, onConfirmed, onGiveUp }: PaymentConfirmingProps) {
  const checkoutState = useAction(api.billingCommands.checkoutState);
  const ask = useCallback(
    async (id: string) => (await checkoutState({ accountId, checkoutId: id })).state,
    [checkoutState, accountId]
  );
  const poll = useCheckoutPoll(ask, checkoutId, reflected);
  const phase = poll?.phase ?? "polling";
  useTrackCheckoutCompleted(poll, checkoutId);
  useEffect(() => {
    if (phase === "complete") {
      onConfirmed();
    }
  }, [phase, onConfirmed]);

  if (phase === "polling" || phase === "complete") {
    return (
      <output className="flex flex-col items-center gap-3 py-6" data-testid="screen-confirming-payment">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        <span className="text-sm text-muted-foreground">Confirming your payment…</span>
      </output>
    );
  }
  return (
    <div className="space-y-4 text-center" data-testid="screen-payment-not-confirmed">
      <p className="text-sm text-muted-foreground">{CHECKOUT_POLL_TEXT[phase]}</p>
      <Button variant="outline" onClick={onGiveUp}>
        Back to plans
      </Button>
    </div>
  );
}

interface WebPlanStepProps {
  /** Set when the customer just came back from paying; that checkout is confirmed before the engine is built. */
  confirmingCheckoutId: string | null;
  /** Undefined while loading. */
  organizations: MyOrganization[] | undefined;
  /** Asks for a hosted engine, which starts the trial of an organization without a plan. */
  onHosted: () => void;
  onPaid: () => void;
  onGiveUp: () => void;
  hasPreviewEngine: boolean;
  onUsePreviewEngine: () => void;
}

/** What the web shows in place of the desktop's "how do you run your engine" question. */
export function WebPlanStep({
  confirmingCheckoutId,
  organizations,
  onHosted,
  onPaid,
  onGiveUp,
  hasPreviewEngine,
  onUsePreviewEngine,
}: WebPlanStepProps) {
  const organization = organizations?.find((org) => org.can.manageBilling);
  if (confirmingCheckoutId !== null) {
    if (organization === undefined) {
      return <PaymentConfirmingSpinner />;
    }
    return (
      <PaymentConfirming
        accountId={organization.accountId}
        checkoutId={confirmingCheckoutId}
        reflected={organization.subscription?.hasProviderSubscription ?? false}
        onConfirmed={onPaid}
        onGiveUp={onGiveUp}
      />
    );
  }
  const subscription = organization?.subscription ?? null;
  return (
    <div className="space-y-4">
      {subscription === null ? (
        <OnboardingPlans onStartTrial={onHosted} />
      ) : (
        <PlanAlreadyChosen usable={isUsable(subscription)} onHosted={onHosted} />
      )}
      {hasPreviewEngine ? (
        <Button
          className="w-full"
          variant="outline"
          onClick={onUsePreviewEngine}
          data-testid="button-connect-preview-engine"
        >
          Use this preview&apos;s woofx3
        </Button>
      ) : null}
      <RegisterSelfHostedLink href={SELF_HOSTED_ONBOARDING_PATH} />
    </div>
  );
}

function PaymentConfirmingSpinner() {
  return (
    <output className="flex justify-center py-6" aria-label="Confirming your payment">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </output>
  );
}
