import { Button } from "@/components/ui/button";
import { useAnalytics, useConsent } from "@/lib/analytics-context";
import { marketingUrl } from "@/lib/marketing-url";

/** Asks once, and only when analytics is configured and the browser has not already said no. */
export function ConsentBanner() {
  const analytics = useAnalytics();
  if (useConsent() !== null) {
    return null;
  }
  return (
    <section
      aria-label="Analytics consent"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl rounded-lg border bg-card p-4 text-card-foreground shadow-lg"
      data-testid="banner-analytics-consent"
    >
      <p className="text-sm text-muted-foreground">
        Can we count your sign-up? We'd like to see where people get stuck signing up and paying, using PostHog. No ads,
        no cookies, and nothing that names you.{" "}
        <a href={`${marketingUrl()}/privacy`} target="_blank" rel="noreferrer" className="underline">
          Privacy policy
        </a>
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={() => analytics.setConsent("denied")}>
          No thanks
        </Button>
        <Button size="sm" variant="outline" onClick={() => analytics.setConsent("granted")}>
          Allow
        </Button>
      </div>
    </section>
  );
}
