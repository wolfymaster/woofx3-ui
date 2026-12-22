import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction } from "convex/react";
import { ProviderRedirectButton } from "./provider-redirect";
import { useOwnCheckout } from "./use-own-checkout";

/** Buys one pack of awake hours for an engine. */
export function BuyHoursButton({
  instanceId,
  label,
  testId,
}: {
  instanceId: Id<"instances">;
  label: string;
  testId: string;
}) {
  const startPackCheckout = useAction(api.billingCommands.startAwakePackCheckout);
  const ownCheckout = useOwnCheckout();
  return (
    <ProviderRedirectButton
      label={label}
      testId={testId}
      external={ownCheckout === null}
      open={async () =>
        ownCheckout
          ? ownCheckout({ kind: "pack", instanceId })
          : // A new key per click: the plane replays the answer for a key it has seen, which would send a second
            // purchase to the first, already paid, checkout.
            startPackCheckout({ instanceId, idempotencyKey: crypto.randomUUID() })
      }
    />
  );
}
