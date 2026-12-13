import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { AwakeHoursMeter } from "@convex/lib/awakeHours";
import { useStore } from "@nanostores/react";
import { useAction } from "convex/react";
import { Clock, OctagonAlert, TriangleAlert, X } from "lucide-react";
import { Link } from "wouter";
import { ProviderRedirectButton } from "@/billing/provider-redirect";
import { Button } from "@/components/ui/button";
import { useAwakeHoursOf } from "@/hooks/use-awake-hours";
import { useInstance } from "@/hooks/use-instance";
import { formatTimeLeft, PACK_HOURS } from "@/lib/awake-hours-view";
import { useBillingUi } from "@/lib/feature-source";
import { $usageBannerDismissals } from "@/lib/stores";
import { bannerLevel, closestToLimit, dismissLevel, type UsageLevel, usedPercent } from "@/lib/usage-banner";
import { cn } from "@/lib/utils";

/** Where "Change plan" goes; must match PLANS_PATH in account-portal/portal-pages.ts, which the shell may not import. */
export const USAGE_BANNER_PLANS_PATH = "/account/organization/plans";

const LEVEL_STYLE: Record<UsageLevel, { strip: string; icon: string; Icon: typeof Clock }> = {
  80: {
    strip: "border-amber-500/30 bg-amber-500/10",
    icon: "text-amber-600 dark:text-amber-400",
    Icon: Clock,
  },
  90: {
    strip: "border-orange-500/40 bg-orange-500/10",
    icon: "text-orange-600 dark:text-orange-400",
    Icon: TriangleAlert,
  },
  100: {
    strip: "border-destructive/40 bg-destructive/10",
    icon: "text-destructive",
    Icon: OctagonAlert,
  },
};

interface UsageBannerViewProps {
  level: UsageLevel;
  meter: AwakeHoursMeter;
  instanceId: Id<"instances">;
  /** Named when an account has several engines, so the banner says which one is running low. */
  engineName?: string;
  onDismiss: () => void;
}

function resetDay(periodEnd: string): string {
  return new Date(periodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric" });
}

export function UsageBannerView({ level, meter, instanceId, engineName, onDismiss }: UsageBannerViewProps) {
  const startPackCheckout = useAction(api.billingCommands.startAwakePackCheckout);
  const { strip, icon, Icon } = LEVEL_STYLE[level];
  const subject = engineName === undefined ? "Your woofx3" : `${engineName} (woofx3)`;
  const percent = usedPercent(meter);
  const message =
    level === 100
      ? `${subject} is out of awake hours, so it sleeps until your hours reset on ${resetDay(meter.periodEnd)}.`
      : `${subject} has used ${percent}% of its awake hours, ${formatTimeLeft(meter.remainingSeconds ?? 0)} left. It sleeps when they run out.`;
  return (
    <output
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2 text-sm shrink-0", strip)}
      data-testid={`banner-usage-${level}`}
    >
      <Icon className={cn("h-4 w-4 shrink-0", icon)} aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-60" data-testid="text-usage-banner">
        {message}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <ProviderRedirectButton
          label={`Buy ${PACK_HOURS} hours`}
          // A new key per click: the plane replays the answer for a key it has seen.
          open={() => startPackCheckout({ instanceId, idempotencyKey: crypto.randomUUID() })}
          testId="button-usage-buy-hours"
        />
        <Button asChild size="sm" variant="outline" data-testid="button-usage-change-plan">
          <Link href={USAGE_BANNER_PLANS_PATH}>Change plan</Link>
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7"
          onClick={onDismiss}
          aria-label={`Dismiss the ${level}% notice`}
          data-testid="button-usage-dismiss"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </output>
  );
}

/**
 * The usage banner for the engines given: the one closest to its limit, at the highest level it has reached,
 * unless the person dismissed that level for the billing period. Reads the same shared poll as the meter card.
 */
export function UsageBanner({ engines }: { engines: { instanceId: Id<"instances">; name: string }[] }) {
  const snapshots = useAwakeHoursOf(engines.map((engine) => engine.instanceId));
  const dismissals = useStore($usageBannerDismissals);
  const closest = closestToLimit(
    engines.flatMap((engine, i) => {
      const meter = snapshots[i]?.reading.meter;
      return meter === undefined ? [] : [{ instanceId: engine.instanceId, name: engine.name, meter }];
    })
  );
  if (closest === null) {
    return null;
  }
  const level = bannerLevel(closest.meter, closest.instanceId, dismissals);
  if (level === null) {
    return null;
  }
  return (
    <UsageBannerView
      level={level}
      meter={closest.meter}
      instanceId={closest.instanceId as Id<"instances">}
      engineName={engines.length > 1 ? closest.name : undefined}
      onDismiss={() =>
        $usageBannerDismissals.set(dismissLevel(dismissals, closest.instanceId, closest.meter.periodEnd, level))
      }
    />
  );
}

/** At the top of the engine's dashboard, for the engine being used. Not in the desktop app. */
export function EngineUsageBanner() {
  const { visible } = useBillingUi();
  const { instance } = useInstance();
  if (!visible || !instance) {
    return null;
  }
  return <UsageBanner engines={[{ instanceId: instance._id, name: instance.name }]} />;
}
