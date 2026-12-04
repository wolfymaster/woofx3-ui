import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction } from "convex/react";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { ProviderRedirectButton } from "@/billing/provider-redirect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";
import { useLogger } from "@/lib/logger-context";
import { cn } from "@/lib/utils";
import {
  formatHours,
  isPowerChanging,
  PACK_HOURS,
  POWER_IDLE_POLL_MS,
  POWER_POLL_MS,
  POWER_TEXT,
  percentUsed,
  powerRequest,
  WARNING_TEXT,
} from "./awake-hours-view";
import { PLANS_PATH } from "./portal-pages";

/**
 * The hours a sleeping engine may be awake this month. Renders nothing for an
 * engine that has no hours meter, so other plans see no change.
 */
export function AwakeHoursCard({ instanceId }: { instanceId: Id<"instances"> }) {
  const readHours = useAction(api.awakeHours.read);
  const setPower = useAction(api.awakeHours.setPower);
  const startPackCheckout = useAction(api.billingCommands.startAwakePackCheckout);
  const logger = useLogger();
  const [reading, setReading] = useState<Awaited<ReturnType<typeof readHours>>>(null);
  const [changing, setChanging] = useState(false);
  const inTransit = reading !== null && isPowerChanging(reading.powerState);
  useEffect(() => {
    let current = true;
    const load = () =>
      readHours({ instanceId }).then(
        (next) => current && setReading(next),
        (error: unknown) => logger.warn("Could not read the engine's awake hours", { error, instanceId })
      );
    load();
    const timer = setInterval(load, inTransit ? POWER_POLL_MS : POWER_IDLE_POLL_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [readHours, instanceId, logger, inTransit]);

  async function requestPower(power: "awake" | "asleep") {
    setChanging(true);
    try {
      const { powerState: next } = await setPower({ instanceId, power });
      setReading((prior) => (prior === null ? prior : { ...prior, powerState: next }));
    } catch (error) {
      toast({ title: "Couldn't change your engine", description: actionErrorMessage(error), variant: "destructive" });
    } finally {
      setChanging(false);
    }
  }

  if (reading === null) {
    return null;
  }
  const { meter } = reading;
  const request = powerRequest(reading.powerState);
  const resets = new Date(meter.periodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric" });
  return (
    <Card data-testid="card-awake-hours">
      <CardHeader>
        <CardTitle>Awake hours</CardTitle>
        <CardDescription>Your engine sleeps when you're offline, and only awake time counts.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-2 text-sm" data-testid="power-awake-hours">
          <span>
            Your engine is{" "}
            <strong data-testid="text-power-state">{POWER_TEXT[reading.powerState].toLowerCase()}</strong>
          </span>
          {request === null ? null : (
            <Button
              size="sm"
              variant="outline"
              disabled={changing}
              onClick={() => requestPower(request)}
              data-testid={request === "awake" ? "button-wake-engine" : "button-sleep-engine"}
            >
              {request === "awake" ? "Wake it up" : "Put it to sleep"}
            </Button>
          )}
        </div>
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
