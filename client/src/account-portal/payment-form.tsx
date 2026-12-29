import { api } from "@convex/_generated/api";
import type { PaymentPage } from "@convex/embeddedCheckout";
import { isCharged, type Purchase } from "@convex/lib/purchase";
import {
  BillingAddressElement,
  PaymentElement,
  type StripeCheckoutValue,
  TaxIdElement,
  useCheckoutElements,
} from "@stripe/react-stripe-js/checkout";
import { useAction } from "convex/react";
import { Loader2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { StatusBanner } from "@/billing/status-banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useConvexUser } from "@/hooks/use-convex-auth";
import { actionErrorMessage, isCheckoutEnded } from "@/lib/action-error";
import { marketingUrl } from "@/lib/marketing-url";

const INTERVAL_TEXT = { day: "day", week: "week", month: "month", year: "year" } as const;

function SummaryRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-between gap-4 font-semibold" : "flex justify-between gap-4 text-sm"}>
      <dt className={strong ? undefined : "text-muted-foreground"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

/** A code typed here, or the one already on the order with a way to take it off. */
function PromotionCode({ checkout }: { checkout: StripeCheckoutValue }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const applied = checkout.discountAmounts?.find((discount) => discount.promotionCode !== null);

  async function change(run: () => ReturnType<StripeCheckoutValue["applyPromotionCode"]>) {
    setBusy(true);
    const result = await run();
    setBusy(false);
    setProblem(result.type === "error" ? result.error.message : null);
    if (result.type === "success") {
      setCode("");
    }
  }

  if (applied) {
    return (
      <div className="flex items-center justify-between gap-2 text-sm" data-testid="text-promotion-applied">
        <span>Code {applied.promotionCode} applied</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => change(checkout.removePromotionCode)}
        >
          Remove
        </Button>
      </div>
    );
  }
  const canApply = !busy && code.trim() !== "";
  const apply = () => change(() => checkout.applyPromotionCode(code.trim()));
  return (
    <div className="space-y-2">
      <Label htmlFor="promotion-code">Promotion code</Label>
      <div className="flex gap-2">
        <Input
          id="promotion-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") {
              return;
            }
            // The field sits inside the payment form, where Enter would pay before the code is applied.
            event.preventDefault();
            if (canApply) {
              apply();
            }
          }}
          data-testid="input-promotion-code"
        />
        <Button
          type="button"
          variant="outline"
          disabled={!canApply}
          onClick={apply}
          data-testid="button-apply-promotion-code"
        >
          Apply
        </Button>
      </div>
      {problem === null ? null : (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

function OrderSummary({ checkout, takesCode }: { checkout: StripeCheckoutValue; takesCode: boolean }) {
  const { total, recurring, lineItems, tax } = checkout;
  const taxDue = total.taxExclusive.minorUnitsAmount > 0;
  return (
    <Card data-testid="card-order-summary">
      <CardHeader>
        <CardTitle>Your order</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="space-y-2">
          {lineItems.map((item) => (
            <SummaryRow
              key={item.id}
              label={item.quantity > 1 ? `${item.name} x ${item.quantity}` : item.name}
              value={item.subtotal.amount}
            />
          ))}
          {total.discount.minorUnitsAmount > 0 ? (
            <SummaryRow label="Discount" value={`-${total.discount.amount}`} />
          ) : null}
          {tax.status !== "ready" ? (
            <SummaryRow label="Tax" value="Enter your address" />
          ) : taxDue ? (
            <SummaryRow label="Tax" value={total.taxExclusive.amount} />
          ) : null}
          {total.appliedBalance.minorUnitsAmount !== 0 ? (
            <SummaryRow label="Account credit" value={total.appliedBalance.amount} />
          ) : null}
          <div className="border-t border-border pt-3">
            <SummaryRow label="Due today" value={total.total.amount} strong />
          </div>
        </dl>
        {recurring === null ? null : (
          <p className="text-sm text-muted-foreground" data-testid="text-renewal">
            Then {recurring.dueNext.total.amount} every {INTERVAL_TEXT[recurring.interval]} until you cancel.
          </p>
        )}
        {takesCode ? <PromotionCode checkout={checkout} /> : null}
      </CardContent>
    </Card>
  );
}

/** The payment page's form, inside the provider's elements context. It leaves the page only once the payment went through. */
export function PaymentForm({ purchase, page }: { purchase: Purchase; page: PaymentPage }) {
  const result = useCheckoutElements();
  if (result.type === "loading") {
    return (
      <output className="flex justify-center py-12" aria-label="Loading checkout">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </output>
    );
  }
  if (result.type === "error") {
    return (
      <StatusBanner tone="danger" action={<StartAgain />}>
        <span data-testid="text-checkout-failed">We couldn&apos;t load the payment form. {result.error.message}</span>
      </StatusBanner>
    );
  }
  if (result.checkout.status.type === "expired") {
    return (
      <StatusBanner tone="warning" action={<StartAgain />}>
        This checkout expired. Nothing was charged.
      </StatusBanner>
    );
  }
  return <OpenForm checkout={result.checkout} purchase={purchase} page={page} />;
}

function StartAgain() {
  return (
    <Button variant="outline" size="sm" onClick={() => window.location.reload()} data-testid="button-start-again">
      Start again
    </Button>
  );
}

// For a customer whose email the provider has, its offer to save their details (Link) starts ticked, and then nothing
// can be paid or saved without a phone number.
const KNOWN_CUSTOMER_FIELDS = { wallets: { link: "never" } } as const;

function OpenForm({
  checkout,
  purchase,
  page,
}: {
  checkout: StripeCheckoutValue;
  purchase: Purchase;
  page: PaymentPage;
}) {
  const acceptTerms = useAction(api.embeddedCheckout.acceptTerms);
  const { user } = useConvexUser();
  // A returning customer's email is on the session already and cannot be changed here.
  const [asksEmail] = useState(() => checkout.email === null && isCharged(purchase));
  const [email, setEmail] = useState(user?.email ?? "");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const charges = isCharged(purchase);

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (charges && !accepted) {
      setProblem("Accept the terms of service to continue.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      if (page.checkoutId !== null) {
        await acceptTerms({ purchase, checkoutId: page.checkoutId });
      }
      const result = await checkout.confirm({
        redirect: "if_required",
        ...(asksEmail ? { email: email.trim() } : {}),
      });
      if (result.type === "success") {
        // A full load, as a return from a bank's page is: the pages it leads to read the outcome from their address.
        window.location.assign(page.returnUrl);
        return;
      }
      setProblem(result.error.message);
    } catch (error) {
      if (isCheckoutEnded(error)) {
        setEnded(true);
        return;
      }
      setProblem(actionErrorMessage(error));
    }
    setBusy(false);
  }

  if (ended) {
    return (
      <StatusBanner tone="warning" action={<StartAgain />}>
        <span data-testid="text-checkout-ended">
          This checkout has ended. It expired, or you already paid in another tab.
        </span>
      </StatusBanner>
    );
  }
  return (
    <form
      onSubmit={pay}
      className={charges ? "grid items-start gap-6 lg:grid-cols-[1fr_340px]" : "max-w-xl"}
      data-testid="form-checkout"
    >
      <Card className={charges ? "order-2 lg:order-1" : undefined}>
        <CardContent className="space-y-6 pt-6">
          {asksEmail ? (
            <div className="space-y-2">
              <Label htmlFor="checkout-email">Email for your receipt</Label>
              <Input
                id="checkout-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                data-testid="input-checkout-email"
              />
            </div>
          ) : null}
          {charges ? (
            <section className="space-y-2">
              <h2 className="text-sm font-medium">Billing address</h2>
              <BillingAddressElement />
            </section>
          ) : null}
          {charges && purchase.kind !== "sponsorship" ? <TaxIdElement options={{ visibility: "auto" }} /> : null}
          <section className="space-y-2">
            <h2 className="text-sm font-medium">{charges ? "Payment method" : "New payment method"}</h2>
            <PaymentElement options={asksEmail ? undefined : KNOWN_CUSTOMER_FIELDS} />
          </section>
          {charges ? (
            <div className="flex items-start gap-2">
              <Checkbox
                id="accept-terms"
                checked={accepted}
                onCheckedChange={(checked) => setAccepted(checked === true)}
                data-testid="checkbox-accept-terms"
              />
              <Label htmlFor="accept-terms" className="font-normal leading-snug">
                I agree to the{" "}
                <a
                  href={`${marketingUrl()}/terms`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  terms of service
                </a>
                .
              </Label>
            </div>
          ) : null}
          {problem === null ? null : (
            <p role="alert" className="text-sm text-destructive" data-testid="text-payment-problem">
              {problem}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy} data-testid="button-pay">
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {charges ? `Pay ${checkout.total.total.amount}` : "Save"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => window.location.assign(page.cancelUrl)}
              data-testid="button-cancel-checkout"
            >
              Go back
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Payments are handled by Stripe. woofx3 never sees your card number.
          </p>
        </CardContent>
      </Card>
      {charges ? (
        <div className="order-1 lg:order-2">
          <OrderSummary checkout={checkout} takesCode={purchase.kind === "plan" && !purchase.promotionCode} />
        </div>
      ) : null}
    </form>
  );
}
