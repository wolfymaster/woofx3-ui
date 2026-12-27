import { describe, expect, test } from "bun:test";
import type { BillingPurchase, Invoice, Sponsorship } from "@convex/lib/billingClient";
import { paymentRows, sponsorshipRows } from "./payment-rows";

const invoice: Invoice = {
  id: "in1",
  periodStart: 2_000,
  amountCents: 6_000,
  status: "paid",
  hostedUrl: "https://i",
  pdfUrl: "https://i/pdf",
};
const sponsorship: Sponsorship = {
  id: "sp1",
  interval: "month",
  amountCents: 25_000,
  currency: "usd",
  state: "active",
  cancelAtPeriodEnd: false,
  currentPeriodEnd: null,
  createdAt: 1_000,
  payments: [
    { id: "p1", amountCents: 25_000, status: "paid", paidAt: 1_000, receiptUrl: null },
    { id: "p2", amountCents: 25_000, status: "paid", paidAt: 3_000, receiptUrl: "https://r" },
  ],
};

describe("sponsorshipRows", () => {
  test("lists every sponsor payment, newest first, with distinct ids", () => {
    const rows = sponsorshipRows([sponsorship]);
    expect(rows.map((row) => row.dateMs)).toEqual([3_000, 1_000]);
    expect(new Set(rows.map((row) => row.id)).size).toBe(2);
  });
});

describe("paymentRows", () => {
  test("dates an invoice by its period start", () => {
    expect(paymentRows([invoice], []).map((row) => [row.dateMs, row.url])).toEqual([[2_000, "https://i"]]);
  });

  test("only an unpaid invoice offers to be paid", () => {
    const rows = paymentRows([invoice, { ...invoice, id: "in2", status: "open" }], []);
    expect(rows.map((row) => row.urlLabel)).toEqual([undefined, "Pay"]);
  });

  test("hours packs and modules sit among the invoices by date, each named", () => {
    const pack: BillingPurchase = {
      id: "p1",
      kind: "awake_pack",
      hours: 50,
      listingName: null,
      amountCents: 500,
      status: "paid",
      paidAt: 3_000,
      receiptUrl: "https://r",
    };
    const module: BillingPurchase = { ...pack, id: "p2", kind: "marketplace", hours: null, paidAt: 1_000 };
    const rows = paymentRows([invoice], [{ ...module, listingName: "Dad Jokes" }, pack, { ...module, id: "p3" }]);
    expect(rows.map((row) => row.description)).toEqual(["50 extra hours", "Plan", "Dad Jokes", "Module"]);
    expect(rows[0]).toMatchObject({ amountCents: 500, url: "https://r" });
  });
});
