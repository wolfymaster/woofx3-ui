import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useAnalytics, useConsent } from "@/lib/analytics-context";

/** Where the answer to the consent banner is changed. */
export function AnalyticsChoiceCard() {
  const analytics = useAnalytics();
  const consent = useConsent();
  if (!analytics.askable) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Analytics</CardTitle>
        <CardDescription>
          Let woofx3 count anonymously where people get stuck signing up and paying. Saved in this browser.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Switch
          aria-label="Allow analytics"
          checked={consent === "granted"}
          onCheckedChange={(allowed) => analytics.setConsent(allowed ? "granted" : "denied")}
          data-testid="switch-analytics"
        />
      </CardContent>
    </Card>
  );
}
