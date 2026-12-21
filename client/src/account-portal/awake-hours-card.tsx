import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction } from "convex/react";
import { Link } from "wouter";
import { ProviderRedirectButton } from "@/billing/provider-redirect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useEnginePower } from "@/hooks/use-engine-power";
import {
  EXTEND_HOURS,
  formatHours,
  formatIdleSleepAt,
  formatTimeLeft,
  formatTimeUsed,
  PACK_HOURS,
  POWER_TEXT,
  pendingIdleSleep,
  percentUsed,
  powerRequest,
  WARNING_TEXT,
} from "@/lib/awake-hours-view";
import { cn } from "@/lib/utils";
import { PLANS_PATH } from "./portal-pages";

/**
 * The hours a sleeping engine may be awake this month. Renders nothing for an
 * engine that has no hours meter, so other plans see no change.
 */
export function AwakeHoursCard({ instanceId, settingUp }: { instanceId: Id<"instances">; settingUp: boolean }) {
  const startPackCheckout = useAction(api.billingCommands.startAwakePackCheckout);
  const { snapshot, changing, subscriptionRequired, requestPower, requestExtend } = useEnginePower(instanceId);
  const reading = snapshot?.reading ?? null;

  if (reading === null) {
    return null;
  }
  if (settingUp) {
    return (
      <Card data-testid="card-awake-hours">
        <CardHeader>
          <CardTitle>Awake hours</CardTitle>
          <CardDescription>Your woofx3 sleeps when you're offline, and only awake time counts.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground" data-testid="text-awake-hours-setting-up">
            Setting up. Your hours start counting once your woofx3 is running.
          </p>
        </CardContent>
      </Card>
    );
  }
  const { meter } = reading;
  // Out of hours a wake is refused, so the button would only fail; the buy and upgrade buttons below are the way forward.
  const request = meter.warning === "out" && reading.powerState === "asleep" ? null : powerRequest(reading.powerState);
  const idleSleepAt = pendingIdleSleep(reading);
  const resets = new Date(meter.periodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric" });
  return (
    <Card data-testid="card-awake-hours">
      <CardHeader>
        <CardTitle>Awake hours</CardTitle>
        <CardDescription>Your woofx3 sleeps when you're offline, and only awake time counts.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-2 text-sm" data-testid="power-awake-hours">
          <span>
            Your woofx3 is{" "}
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
        {idleSleepAt === null ? null : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm" data-testid="idle-sleep">
            <span data-testid="text-idle-sleep-at">Sleeps automatically at {formatIdleSleepAt(idleSleepAt)}</span>
            <div className="flex items-center gap-1">
              <span className="text-muted-foreground">Extend</span>
              {EXTEND_HOURS.map((hours) => (
                <Button
                  key={hours}
                  size="sm"
                  variant="outline"
                  disabled={changing}
                  onClick={() => requestExtend(hours)}
                  data-testid={`button-extend-idle-sleep-${hours}`}
                >
                  +{hours}h
                </Button>
              ))}
            </div>
          </div>
        )}
        <div className="flex justify-between text-sm" data-testid="meter-awake-hours">
          <span>{formatTimeUsed(meter.usedSeconds)}</span>
          <span className="text-muted-foreground">
            {meter.remainingSeconds === null ? "Unlimited" : `${formatTimeLeft(meter.remainingSeconds)} left`}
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
        {subscriptionRequired ? (
          <div className="space-y-2" data-testid="alert-subscription-required">
            <p className="text-sm">Your woofx3 needs a subscription to wake.</p>
            <Button asChild size="sm" data-testid="button-subscribe-to-wake">
              <Link href={PLANS_PATH}>Subscribe</Link>
            </Button>
          </div>
        ) : null}
        <p className="text-sm text-muted-foreground">Your hours reset on {resets}.</p>
        {meter.warning === "none" ? null : (
          <div className="space-y-2" data-testid={`alert-awake-hours-${meter.warning}`}>
            <p className={cn("text-sm", meter.warning === "out" && "text-destructive")}>
              {WARNING_TEXT[meter.warning]}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" data-testid="button-upgrade-plan">
                <Link href={PLANS_PATH}>Upgrade for unlimited hours</Link>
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
