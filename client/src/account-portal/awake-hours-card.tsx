import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction } from "convex/react";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { ProviderRedirectButton } from "@/billing/provider-redirect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useLogger } from "@/lib/logger-context";
import { cn } from "@/lib/utils";
import { formatHours, PACK_HOURS, percentUsed, WARNING_TEXT } from "./awake-hours-view";
import { PLANS_PATH } from "./portal-pages";

/**
 * The hours a sleeping engine may be awake this month. Renders nothing for an
 * engine that has no hours meter, so other plans see no change.
 */
export function AwakeHoursCard({ instanceId }: { instanceId: Id<"instances"> }) {
  const readHours = useAction(api.awakeHours.read);
  const startPackCheckout = useAction(api.billingCommands.startAwakePackCheckout);
  const logger = useLogger();
  const [meter, setMeter] = useState<Awaited<ReturnType<typeof readHours>>>(null);
  useEffect(() => {
    let current = true;
    readHours({ instanceId }).then(
      (reading) => current && setMeter(reading),
      (error: unknown) => logger.warn("Could not read the engine's awake hours", { error, instanceId })
    );
    return () => {
      current = false;
    };
  }, [readHours, instanceId, logger]);

  if (meter === null) {
    return null;
  }
  const resets = new Date(meter.periodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric" });
  return (
    <Card data-testid="card-awake-hours">
      <CardHeader>
        <CardTitle>Awake hours</CardTitle>
        <CardDescription>Your engine sleeps when you're offline, and only awake time counts.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex justify-between text-sm" data-testid="meter-awake-hours">
          <span>{formatHours(meter.usedSeconds)} used</span>
          <span className="text-muted-foreground">
            {meter.remainingSeconds === null ? "Unlimited" : `${formatHours(meter.remainingSeconds)} left`}
          </span>
        </div>
        {meter.totalSeconds === null ? null : (
          <Progress
            value={percentUsed(meter)}
            aria-label="Awake hours used"
            className={cn(meter.warning === "out" && "[&>div]:bg-destructive")}
          />
        )}
        {meter.packSeconds > 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="text-awake-packs">
            Includes {formatHours(meter.packSeconds)} from extra hours you added.
          </p>
        ) : null}
        <p className="text-sm text-muted-foreground">Your hours reset on {resets}.</p>
        {meter.warning === "none" ? null : (
          <div className="space-y-2" data-testid={`alert-awake-hours-${meter.warning}`}>
            <p className={cn("text-sm", meter.warning === "out" && "text-destructive")}>
              {WARNING_TEXT[meter.warning]}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" data-testid="button-upgrade-starter">
                <Link href={PLANS_PATH}>Upgrade to Starter for unlimited hours</Link>
              </Button>
              <ProviderRedirectButton
                label={`Buy ${PACK_HOURS} more hours`}
                // A new key per click: the plane replays the answer for a key it has seen, which would
                // send a second purchase to the first, already paid, checkout.
                open={() => startPackCheckout({ instanceId, idempotencyKey: crypto.randomUUID() })}
                testId="button-buy-awake-pack"
              />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
