import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction } from "convex/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";

/** Picks a failed setup up where it stopped. Its progress then shows on the page through the engine's status. */
export function RetrySetupButton({ instanceId }: { instanceId: Id<"instances"> }) {
  const retry = useAction(api.provisioning.retry);
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    try {
      await retry({ instanceId });
    } catch (error) {
      toast({ title: "Couldn't retry setup", description: actionErrorMessage(error), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="outline" disabled={busy} onClick={start} data-testid="button-retry-setup">
      Retry setup
    </Button>
  );
}
