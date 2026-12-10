import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { MaintenancePowerState } from "@convex/lib/maintenanceClient";
import { useAction } from "convex/react";
import { Loader2, Moon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "wouter";
import { ProviderRedirectButton } from "@/billing/provider-redirect";
import { USAGE_BANNER_PLANS_PATH } from "@/components/layout/usage-banner";
import { Button } from "@/components/ui/button";
import { useEnginePower } from "@/hooks/use-engine-power";
import { PACK_HOURS } from "@/lib/awake-hours-view";

const HEADLINE: Record<Exclude<MaintenancePowerState, "awake">, string> = {
  asleep: "Your woofx3 is asleep",
  waking: "Your woofx3 is waking up",
  sleeping: "Your woofx3 is going to sleep",
};

interface AsleepEngineProps {
  powerState: Exclude<MaintenancePowerState, "awake">;
  changing: boolean;
  subscriptionRequired: boolean;
  /** Set when the month's hours are used up: waking cannot work, so the card offers more hours instead. */
  outOfHours?: { periodEnd: string; buyHours: () => Promise<{ url: string } | null> } | null;
  onWake: () => void;
}

/** Shown in place of an engine's pages while it is asleep, so nobody stares at a dashboard that can never load. */
export function AsleepEngine({
  powerState,
  changing,
  subscriptionRequired,
  outOfHours = null,
  onWake,
}: AsleepEngineProps) {
  const waking = powerState === "waking";
  return (
    <div className="max-w-lg mx-auto p-6">
      <div className="rounded-md border p-6 space-y-4" data-testid="screen-engine-asleep">
        <div className="flex gap-3">
          {waking ? (
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-muted-foreground mt-0.5" />
          ) : (
            <Moon className="h-5 w-5 shrink-0 text-muted-foreground mt-0.5" />
          )}
          <div className="space-y-1 text-sm">
            <p className="font-medium" data-testid="text-engine-asleep-title">
              {HEADLINE[powerState]}
            </p>
            <p className="text-muted-foreground">
              {waking
                ? "This takes up to a minute. Your dashboard opens by itself when it's ready."
                : outOfHours !== null
                  ? `You're out of awake hours this month. Your hours reset on ${new Date(outOfHours.periodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric" })}, or you can add more now.`
                  : powerState === "asleep"
                    ? "It sleeps when you're offline to save your hours. Wake it to use your dashboard."
                    : "It will be asleep in a moment."}
            </p>
          </div>
        </div>
        {outOfHours !== null && powerState === "asleep" ? (
          <div className="flex flex-wrap gap-2" data-testid="actions-asleep-out-of-hours">
            <ProviderRedirectButton
              label={`Buy ${PACK_HOURS} hours`}
              open={outOfHours.buyHours}
              testId="button-asleep-buy-hours"
            />
            <Button asChild size="sm" variant="outline" data-testid="button-asleep-see-plans">
              <Link href={USAGE_BANNER_PLANS_PATH}>See plans</Link>
            </Button>
          </div>
        ) : powerState === "asleep" ? (
          <Button className="w-full" disabled={changing} onClick={onWake} data-testid="button-wake-engine-screen">
            Wake it up
          </Button>
        ) : null}
        {subscriptionRequired ? (
          <div className="space-y-2" data-testid="alert-asleep-subscription-required">
            <p className="text-sm">Your woofx3 needs a subscription to wake.</p>
            <Button asChild size="sm" data-testid="button-subscribe-to-wake-screen">
              <Link href={USAGE_BANNER_PLANS_PATH}>Subscribe</Link>
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Shows the asleep screen while a sleeping-tier engine is not awake, and the page once it is. */
export function EngineSleepGate({ instanceId, children }: { instanceId: Id<"instances">; children: ReactNode }) {
  const startPackCheckout = useAction(api.billingCommands.startAwakePackCheckout);
  const { snapshot, changing, subscriptionRequired, hoursExhausted, requestPower } = useEnginePower(instanceId);
  if (!snapshot || snapshot.reading.powerState === "awake") {
    return <>{children}</>;
  }
  const { powerState, meter } = snapshot.reading;
  return (
    <AsleepEngine
      powerState={powerState}
      changing={changing}
      subscriptionRequired={subscriptionRequired}
      outOfHours={
        hoursExhausted || meter.warning === "out"
          ? {
              periodEnd: meter.periodEnd,
              // A new key per click: the plane replays the answer for a key it has seen.
              buyHours: () => startPackCheckout({ instanceId, idempotencyKey: crypto.randomUUID() }),
            }
          : null
      }
      onWake={() => requestPower("awake")}
    />
  );
}
