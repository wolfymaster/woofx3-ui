import { api } from "@convex/_generated/api";
import type { BillingPaymentMethod } from "@convex/lib/billingClient";
import { useAction } from "convex/react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { useSearch } from "wouter";
import { ProviderRedirectButton } from "@/billing/provider-redirect";
import { useOwnCheckout } from "@/billing/use-own-checkout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";
import { paymentMethodReturned } from "@/sponsorship/sponsorship-return";
import { billingView } from "./billing-view";
import { useOrganization } from "./organization-context";
import { PaymentMethodNotice, PLAN_CARD_RETURN_KEY } from "./payment-method-notice";
import { useBillingSettings } from "./use-billing-settings";

/** How long the provider's event usually takes to put a new card on the plan. */
const NEW_CARD_DELAY_MS = 4_000;

/** "Visa ending 4242, expires 04/2030". */
export function paymentMethodText({ card }: BillingPaymentMethod): string {
  if (card === null) {
    return "Saved payment method";
  }
  const brand = card.brand.charAt(0).toUpperCase() + card.brand.slice(1);
  return `${brand} ending ${card.last4}, expires ${String(card.expMonth).padStart(2, "0")}/${card.expYear}`;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h3 className="text-sm font-medium">{label}</h3>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">{children}</div>
    </div>
  );
}

function EmailRow({ email, onSaved }: { email: string | null; onSaved: () => void }) {
  const { organization } = useOrganization();
  const updateEmail = useAction(api.billingCommands.updateEmail);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (draft === null) {
      return;
    }
    setBusy(true);
    try {
      await updateEmail({ accountId: organization.accountId, email: draft });
      setDraft(null);
      onSaved();
    } catch (error) {
      toast({
        title: "Couldn't save the email. Try again.",
        description: actionErrorMessage(error),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Row label="Receipts go to">
      {draft === null ? (
        <>
          <span className="break-all" data-testid="text-billing-email">
            {email ?? "No email yet"}
          </span>
          <Button variant="outline" onClick={() => setDraft(email ?? "")} data-testid="button-change-billing-email">
            Change
          </Button>
        </>
      ) : (
        <form className="flex w-full flex-wrap gap-2" onSubmit={save} data-testid="form-billing-email">
          <Input
            type="email"
            required
            autoFocus
            autoComplete="email"
            maxLength={320}
            aria-label="Email for receipts"
            className="min-w-48 flex-1"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            data-testid="input-billing-email"
          />
          <Button type="submit" disabled={busy} data-testid="button-save-billing-email">
            Save
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </form>
      )}
    </Row>
  );
}

/** The plan's saved payment method and where its receipts go, each with a way to change it. */
export function PaymentDetailsCard() {
  const { organization } = useOrganization();
  const { accountId } = organization;
  const { current, reload } = useBillingSettings(accountId, true);
  const paymentMethodSession = useAction(api.billingCommands.paymentMethodSession);
  const ownCheckout = useOwnCheckout();
  const search = useSearch();
  const [returned] = useState(() => paymentMethodReturned(search, PLAN_CARD_RETURN_KEY));
  const hasPlan = billingView(organization).kind === "provider_managed";

  useEffect(() => {
    if (!returned) {
      return;
    }
    const timer = setTimeout(reload, NEW_CARD_DELAY_MS);
    return () => clearTimeout(timer);
  }, [returned, reload]);

  if (current.state === "ready" && !hasPlan && current.settings.email === null) {
    return null;
  }
  return (
    <Card data-testid="card-payment-details">
      <CardHeader>
        <CardTitle>Payment details</CardTitle>
        <CardDescription>What your plan is charged to, and where we send receipts.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <PaymentMethodNotice returnKey={PLAN_CARD_RETURN_KEY} />
        {current.state === "loading" ? <p className="text-sm text-muted-foreground">Loading...</p> : null}
        {current.state === "failed" ? (
          <p className="text-sm text-destructive" data-testid="text-payment-details-failed">
            {current.message}
          </p>
        ) : null}
        {current.state === "ready" ? (
          <>
            {hasPlan ? (
              <Row label="Payment method">
                <span data-testid="text-payment-method">
                  {current.settings.paymentMethod === null
                    ? "None saved"
                    : paymentMethodText(current.settings.paymentMethod)}
                </span>
                <ProviderRedirectButton
                  label="Update"
                  testId="button-update-plan-card"
                  external={ownCheckout === null}
                  open={async () =>
                    ownCheckout ? ownCheckout({ kind: "planCard", accountId }) : paymentMethodSession({ accountId })
                  }
                />
              </Row>
            ) : null}
            <EmailRow email={current.settings.email} onSaved={reload} />
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
