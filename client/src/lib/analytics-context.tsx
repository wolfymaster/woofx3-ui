import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { Analytics, AnalyticsEvent, type Consent } from "@/lib/analytics";
import type { CheckoutPoll } from "@/lib/checkout-return";

export const AnalyticsContext = createContext<Analytics>(Analytics.disabled());

export function useAnalytics(): Analytics {
  return useContext(AnalyticsContext);
}

export function useConsent(): Consent | null {
  const analytics = useAnalytics();
  return useSyncExternalStore(analytics.subscribe, analytics.consent);
}

/** Records a plan checkout once the page that polls it has confirmed the payment. */
export function useTrackCheckoutCompleted(poll: CheckoutPoll | null, checkoutId: string | null): void {
  const analytics = useAnalytics();
  const completed = poll?.phase === "complete";
  useEffect(() => {
    if (completed && checkoutId !== null) {
      analytics.trackOnce(`checkout.${checkoutId}`, AnalyticsEvent.CheckoutCompleted, {});
    }
  }, [analytics, completed, checkoutId]);
}
