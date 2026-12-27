import type { BillingPurchase, Invoice, Sponsorship } from "@convex/lib/billingClient";
import type { PaymentRow } from "@/billing/payments-table";
import { paymentDescription } from "@/sponsorship/sponsorship-text";

/** An organization's plan invoices and one-time purchases as payment rows, newest first. */
export function paymentRows(invoices: Invoice[], purchases: BillingPurchase[]): PaymentRow[] {
  const invoiced = invoices.map(
    (invoice): PaymentRow => ({
      id: `invoice:${invoice.id}`,
      dateMs: invoice.periodStart,
      description: "Plan",
      amountCents: invoice.amountCents,
      status: invoice.status,
      url: invoice.hostedUrl,
      urlLabel: invoice.status === "open" ? "Pay" : undefined,
      pdfUrl: invoice.pdfUrl,
    })
  );
  const bought = purchases.map(
    (purchase): PaymentRow => ({
      id: `purchase:${purchase.id}`,
      dateMs: purchase.paidAt,
      description:
        purchase.kind === "awake_pack" ? `${purchase.hours} extra hours` : (purchase.listingName ?? "Module"),
      amountCents: purchase.amountCents,
      status: purchase.status,
      url: purchase.receiptUrl,
    })
  );
  return [...invoiced, ...bought].sort((a, b) => b.dateMs - a.dateMs);
}

/** Sponsor payments as payment rows, newest first. */
export function sponsorshipRows(sponsorships: Sponsorship[]): PaymentRow[] {
  return sponsorships
    .flatMap((sponsorship) =>
      sponsorship.payments.map(
        (payment): PaymentRow => ({
          id: `sponsorship:${sponsorship.id}:${payment.id}`,
          dateMs: payment.paidAt,
          description: paymentDescription(sponsorship),
          amountCents: payment.amountCents,
          status: payment.status,
          url: payment.receiptUrl,
        })
      )
    )
    .sort((a, b) => b.dateMs - a.dateMs);
}
