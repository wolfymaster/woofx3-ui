import type { Purchase } from "@convex/lib/purchase";
import { useMemo } from "react";
import { useLocation } from "wouter";
import { useFeatureFlag } from "@/hooks/use-feature-flag";
import { IS_DESKTOP } from "@/lib/desktop";
import { checkoutPath } from "./purchase";

/**
 * Whether this viewer manages how they pay on our own pages rather than in the provider's portal. The desktop app does
 * too, and only its card form is the provider's.
 */
export function useOwnBillingSettings(): boolean {
  return useFeatureFlag("custom-checkout") === true;
}

/**
 * Whether this visitor pays on our own page rather than the provider's. Never in the desktop app: its content policy
 * blocks the provider's script.
 */
export function useOwnCheckoutEnabled(): boolean {
  return useOwnBillingSettings() && !IS_DESKTOP;
}

/**
 * Opens our own payment page for a purchase, or null while this visitor pays on the provider's page. Answers null, so
 * it stands in for the action that would have answered a provider URL.
 */
export function useOwnCheckout(): ((purchase: Purchase) => null) | null {
  const enabled = useOwnCheckoutEnabled();
  const [, navigate] = useLocation();
  return useMemo(
    () =>
      enabled
        ? (purchase) => {
            navigate(checkoutPath(purchase));
            return null;
          }
        : null,
    [enabled, navigate]
  );
}
