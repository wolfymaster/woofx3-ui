import { PaymentsTable } from "@/billing/payments-table";
import { useOwnBillingSettings } from "@/billing/use-own-checkout";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useOrganization } from "../organization-context";
import { PaymentDetailsCard } from "../payment-details-card";
import { invoiceRows } from "../payment-rows";
import { useInvoices } from "../use-invoices";

/** The organization's plan invoices. */
export default function PaymentsPage() {
  const { organization } = useOrganization();
  const ownSettings = useOwnBillingSettings();
  const { list: invoices, reload } = useInvoices(organization.accountId);

  return (
    <>
      <PageHeader title="Payments" />
      <div className="space-y-6">
        {ownSettings ? <PaymentDetailsCard onNewCard={reload} /> : null}
        <Card data-testid="card-payments">
          <CardHeader>
            <CardTitle>Payment history</CardTitle>
            <CardDescription>Your plan&apos;s invoices and receipts.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {invoices.state === "failed" ? (
              <p className="text-sm text-destructive" data-testid="text-payments-failed">
                {invoices.message}
              </p>
            ) : null}
            {invoices.state === "loading" ? <p className="text-sm text-muted-foreground">Loading payments...</p> : null}
            {invoices.state === "ready" ? (
              <PaymentsTable rows={invoiceRows(invoices.invoices)} empty="No payments yet." linkColumn="Invoice" />
            ) : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
