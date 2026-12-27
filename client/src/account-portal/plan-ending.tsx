import { api } from "@convex/_generated/api";
import { useAction } from "convex/react";
import { useState } from "react";
import { Link } from "wouter";
import { ConfirmDialog } from "@/billing/confirm-dialog";
import { formatDay } from "@/billing/format";
import { StatusBanner } from "@/billing/status-banner";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";
import { useOrganization } from "./organization-context";
import { useBillingSettings } from "./use-billing-settings";

interface PlanEndingProps {
  /** When the paid period ends, when known. */
  paidUntil: number | null;
  /** Called once a cancellation is booked, which drops a booked move to another plan. */
  onCanceled: () => void;
}

/** Cancels the plan at the end of its paid period, or, once that is booked, says when it ends and offers to keep it. */
export function PlanEnding({ paidUntil, onCanceled }: PlanEndingProps) {
  const { organization } = useOrganization();
  const { accountId } = organization;
  const { current, reload } = useBillingSettings(accountId, true);
  const setPlanCancellation = useAction(api.billingCommands.setPlanCancellation);
  const [busy, setBusy] = useState(false);
  const cancelAt = current.state === "ready" ? current.settings.cancelAt : null;

  async function change(cancel: boolean) {
    setBusy(true);
    try {
      await setPlanCancellation({ accountId, cancel });
      reload();
      if (cancel) {
        onCanceled();
      } else {
        toast({ title: "You're staying on your plan." });
      }
    } catch (error) {
      toast({
        title: cancel ? "Couldn't cancel your plan. Try again." : "Couldn't keep your plan. Try again.",
        description: actionErrorMessage(error),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  if (cancelAt !== null) {
    return (
      <StatusBanner
        tone="warning"
        action={
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => change(false)}
            data-testid="button-resume-plan"
          >
            Keep my plan
          </Button>
        }
      >
        <span data-testid="text-plan-ending">
          Your plan ends on {formatDay(cancelAt)} and you won&apos;t be charged again. Everything keeps working until
          then.
        </span>
      </StatusBanner>
    );
  }
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <Button asChild variant="outline">
        <Link href="/account/payments" data-testid="link-payment-details">
          Payment details
        </Link>
      </Button>
      <ConfirmDialog
        trigger={
          <Button variant="outline" disabled={busy || current.state === "loading"} data-testid="button-cancel-plan">
            Cancel plan
          </Button>
        }
        title="Cancel your plan?"
        description={
          paidUntil === null
            ? "Your plan runs to the end of the period you've paid for, then stops. You can change your mind until then."
            : `Your plan runs until ${formatDay(paidUntil)}, then stops. You can change your mind until then.`
        }
        confirmLabel="Cancel plan"
        dismissLabel="Keep my plan"
        destructive
        onConfirm={() => change(true)}
        testId="button-confirm-cancel-plan"
      />
    </div>
  );
}
