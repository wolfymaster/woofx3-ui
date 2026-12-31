import { api } from "@convex/_generated/api";
import type { OrgEngine } from "@convex/organizations";
import { useAction } from "convex/react";
import { useState } from "react";
import { ConfirmDialog } from "@/billing/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";
import { billingErrorCode } from "./billing-view";
import { useOrganization } from "./organization-context";
import { PlanEnding } from "./plan-ending";

/**
 * Deletes an engine from its account page, which opens whatever state the engine is in: the dashboard's own delete
 * controls need one that connected. When the plan has to be canceled first, the delete is refused and the card
 * offers the cancellation.
 */
export function RemoveEngineCard({ engine }: { engine: Pick<OrgEngine, "instanceId" | "name" | "hosting"> }) {
  const { organization } = useOrganization();
  const deleteInstance = useAction(api.instances.deleteInstance);
  const [busy, setBusy] = useState(false);
  const [planActive, setPlanActive] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      // The page leaves by itself once the engine is gone from the account.
      await deleteInstance({ instanceId: engine.instanceId });
      toast({ title: `${engine.name} was deleted.` });
    } catch (error) {
      if (billingErrorCode(error) === "plan_active") {
        setPlanActive(true);
      } else {
        toast({ title: "Couldn't delete. Try again.", description: actionErrorMessage(error), variant: "destructive" });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-destructive/50" data-testid="card-remove-engine">
      <CardHeader>
        <CardTitle className="text-destructive">Delete this woofx3</CardTitle>
        <CardDescription>
          Removes it and everything in it, including your workflows, scenes and uploads. This can&apos;t be undone.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {planActive ? (
          <div className="space-y-3" data-testid="section-cancel-plan-first">
            <p className="text-sm">
              Your plan is still active and this is the only hosted woofx3 it pays for. Cancel your plan first, then
              delete this woofx3.
            </p>
            <PlanEnding paidUntil={organization.subscription?.nextBillingAt ?? null} onCanceled={() => undefined} />
          </div>
        ) : null}
        <ConfirmDialog
          trigger={
            <Button variant="destructive" disabled={busy} data-testid="button-delete-engine">
              {busy ? "Deleting..." : "Delete woofx3"}
            </Button>
          }
          title={`Delete ${engine.name}?`}
          description={
            engine.hosting === "managed"
              ? "It is shut down, everything in it is deleted, and its address becomes free for others to take. This can't be undone."
              : "Everything saved for it here is deleted. The woofx3 on your own machine is not uninstalled. This can't be undone."
          }
          confirmLabel="Delete woofx3"
          destructive
          onConfirm={remove}
          testId="button-confirm-delete-engine"
        />
      </CardContent>
    </Card>
  );
}
