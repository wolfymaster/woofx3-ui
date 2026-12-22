import { useEffect } from "react";
import { useConvexUser } from "@/hooks/use-convex-auth";
import { AnalyticsEvent } from "@/lib/analytics";
import { useAnalytics, useConsent } from "@/lib/analytics-context";

/** How old an account may be and still count as a sign-up that just happened. */
const NEW_ACCOUNT_MS = 10 * 60 * 1000;

/**
 * Records a completed sign-up from the new account itself, because a Twitch sign-in does not say whether it created
 * one. Someone who answers the banner after signing up still counts while the account is new.
 */
export function SignUpTracker() {
  const analytics = useAnalytics();
  const consent = useConsent();
  const { user } = useConvexUser();
  const userId = user?._id;
  const createdAt = user?._creationTime;

  useEffect(() => {
    if (consent === "granted" && createdAt !== undefined && Date.now() - createdAt < NEW_ACCOUNT_MS) {
      analytics.trackOnce(`sign-up.${userId}`, AnalyticsEvent.SignUpCompleted, {});
    }
  }, [analytics, consent, userId, createdAt]);

  return null;
}
