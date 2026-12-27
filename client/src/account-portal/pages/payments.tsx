import { PaymentsTable } from "@/billing/payments-table";
import { useOwnBillingSettings } from "@/billing/use-own-checkout";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useOrganization } from "../organization-context";
import { PaymentDetailsCard } from "../payment-details-card";
import { usePayments } from "../use-payments";

/** What the organization paid for: its plan, extra hours and modules. */
export default function PaymentsPage() {
  const { organization } = useOrganization();
  const ownSettings = useOwnBillingSettings();
  const { list: payments, reload } = usePayments(organization.accountId);

  return (
    <>
      <PageHeader title="Payments" />
      <div className="space-y-6">
        {ownSettings ? <PaymentDetailsCard onNewCard={reload} /> : null}
        <Card data-testid="card-payments">
          <CardHeader>
            <CardTitle>Payment history</CardTitle>
            <CardDescription>Your plan, extra hours and modules.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {payments.state === "failed" ? (
              <p className="text-sm text-destructive" data-testid="text-payments-failed">
                {payments.message}
              </p>
            ) : null}
            {payments.state === "loading" ? <p className="text-sm text-muted-foreground">Loading payments...</p> : null}
            {payments.state === "ready" ? (
              <PaymentsTable rows={payments.rows} empty="No payments yet." linkColumn="Receipt" />
            ) : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
