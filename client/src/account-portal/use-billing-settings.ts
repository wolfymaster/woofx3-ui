import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { BillingSettings } from "@convex/lib/billingClient";
import { useAction } from "convex/react";
import { useCallback, useEffect, useState } from "react";
import { actionErrorMessage } from "@/lib/action-error";
import { billingErrorCode } from "./billing-view";

export type BillingSettingsState =
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "ready"; settings: BillingSettings };

const NOTHING_SAVED: BillingSettings = { email: null, paymentMethod: null, cancelAt: null };

/** How the organization pays, asked of the plane. A reload keeps the last answer on screen until the next arrives. */
export function useBillingSettings(accountId: Id<"accounts">, enabled: boolean) {
  const read = useAction(api.billingCommands.settings);
  const [current, setCurrent] = useState<BillingSettingsState>({ state: "loading" });
  const [round, setRound] = useState(0);
  // Another organization's settings must not stay on screen while this one's load.
  // biome-ignore lint/correctness/useExhaustiveDependencies: accountId is the reset trigger
  useEffect(() => setCurrent({ state: "loading" }), [accountId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: round is the reload trigger
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let mounted = true;
    read({ accountId }).then(
      (settings) => mounted && setCurrent({ state: "ready", settings }),
      (error: unknown) => {
        if (!mounted) {
          return;
        }
        // An organization with no billing yet, such as one with only self-hosted engines, has nothing saved.
        setCurrent(
          billingErrorCode(error) === "subscription_not_found"
            ? { state: "ready", settings: NOTHING_SAVED }
            : { state: "failed", message: actionErrorMessage(error) }
        );
      }
    );
    return () => {
      mounted = false;
    };
  }, [read, accountId, enabled, round]);
  const reload = useCallback(() => setRound((value) => value + 1), []);
  return { current, reload };
}
