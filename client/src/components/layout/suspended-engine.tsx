import type { Id } from "@convex/_generated/dataModel";
import type { DashboardEntry } from "@convex/access";
import { PauseCircle } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { IS_DESKTOP } from "@/lib/desktop";

const BILLING_PATH = "/account";

type SuspendedEntry = Extract<DashboardEntry, { kind: "suspended" }>;

const REASON_TEXT: Record<SuspendedEntry["reason"], string> = {
  no_payment_method: "The trial ended without a payment method.",
  payment_failed: "A payment didn't go through.",
  subscription_canceled: "The subscription was canceled.",
  provider_ended: "The subscription ended.",
  operator: "woofx3 support paused it.",
};

const SUBSCRIPTION_NEEDED_TEXT = "Your woofx3 needs a subscription to wake.";

/** The line under the lock: an organization whose complimentary plan ended is asked to subscribe, whatever the stored reason. */
export function suspensionText(entry: Pick<SuspendedEntry, "reason" | "exempt">): string {
  return entry.exempt ? SUBSCRIPTION_NEEDED_TEXT : REASON_TEXT[entry.reason];
}

/**
 * The whole content area while a hosted engine's organization is suspended.
 * The owner can reactivate from Billing; everyone else is told who can. The
 * desktop app never shows billing, so there it only explains. Someone with
 * another engine that works, such as a self-hosted one, can go on to it.
 */
export function SuspendedEngine({
  entry,
  onOpen,
}: {
  entry: SuspendedEntry;
  onOpen: (instanceId: Id<"instances">) => void;
}) {
  const { openInstead } = entry;
  const owner = entry.ownerName ?? "the account owner";
  return (
    <div className="max-w-lg mx-auto p-6">
      <div className="rounded-md border p-6 space-y-4" data-testid="screen-engine-suspended">
        <div className="flex gap-3">
          <PauseCircle className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm">
            <p className="font-medium">Your subscription isn't active</p>
            <p className="text-muted-foreground">{suspensionText(entry)}</p>
            {!entry.canManageBilling && (
              <p className="text-muted-foreground">Ask the owner, {owner}, to reactivate it.</p>
            )}
          </div>
        </div>
        {entry.canManageBilling && !IS_DESKTOP && (
          <Button asChild className="w-full" data-testid="button-reactivate">
            <Link href={BILLING_PATH}>{entry.exempt ? "Subscribe" : "Reactivate"}</Link>
          </Button>
        )}
        {openInstead !== null && (
          <Button
            variant="outline"
            className="w-full"
            onClick={() => onOpen(openInstead.instanceId)}
            data-testid="button-open-instead"
          >
            Open {openInstead.name}
          </Button>
        )}
      </div>
    </div>
  );
}
