import type { Id } from "@convex/_generated/dataModel";
import type { MaintenancePowerState } from "@convex/lib/maintenanceClient";
import { Loader2, Moon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "wouter";
import { USAGE_BANNER_PLANS_PATH } from "@/components/layout/usage-banner";
import { Button } from "@/components/ui/button";
import { useEnginePower } from "@/hooks/use-engine-power";

const HEADLINE: Record<Exclude<MaintenancePowerState, "awake">, string> = {
  asleep: "Your woofx3 is asleep",
  waking: "Your woofx3 is waking up",
  sleeping: "Your woofx3 is going to sleep",
};

interface AsleepEngineProps {
  powerState: Exclude<MaintenancePowerState, "awake">;
  changing: boolean;
  subscriptionRequired: boolean;
  onWake: () => void;
}

/** Shown in place of an engine's pages while it is asleep, so nobody stares at a dashboard that can never load. */
export function AsleepEngine({ powerState, changing, subscriptionRequired, onWake }: AsleepEngineProps) {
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
                : powerState === "asleep"
                  ? "It sleeps when you're offline to save your hours. Wake it to use your dashboard."
                  : "It will be asleep in a moment."}
            </p>
          </div>
        </div>
        {powerState === "asleep" ? (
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
  const { snapshot, changing, subscriptionRequired, requestPower } = useEnginePower(instanceId);
  const powerState = snapshot?.reading.powerState;
  if (powerState === undefined || powerState === "awake") {
    return <>{children}</>;
  }
  return (
    <AsleepEngine
      powerState={powerState}
      changing={changing}
      subscriptionRequired={subscriptionRequired}
      onWake={() => requestPower("awake")}
    />
  );
}
