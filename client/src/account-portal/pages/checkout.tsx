import { api } from "@convex/_generated/api";
import type { PaymentPage } from "@convex/embeddedCheckout";
import { isCharged, type Purchase } from "@convex/lib/purchase";
import { CheckoutElementsProvider } from "@stripe/react-stripe-js/checkout";
import { loadStripe } from "@stripe/stripe-js/pure";
import { useAction } from "convex/react";
import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { parsePurchase } from "@/billing/purchase";
import { StatusBanner } from "@/billing/status-banner";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import { actionErrorMessage } from "@/lib/action-error";
import { useLogger } from "@/lib/logger-context";
import { browserPurchaseEngineStorage, rememberPurchaseEngine } from "@/lib/purchase-engines";
import { PaymentForm } from "../payment-form";
import { ACCOUNT_PORTAL_PATH } from "../portal-pages";

type Opened = { state: "loading" } | { state: "failed"; message: string } | { state: "ready"; page: PaymentPage };

/** Opens the purchase's session once per visit; `visitKey` makes a repeated effect ask for the same one. */
function usePaymentPage(purchase: Purchase | null): Opened {
  const open = useAction(api.embeddedCheckout.open);
  const logger = useLogger();
  const [visitKey] = useState(() => crypto.randomUUID());
  const [opened, setOpened] = useState<Opened>({ state: "loading" });
  useEffect(() => {
    if (purchase === null) {
      return;
    }
    let current = true;
    open({ purchase, visitKey }).then(
      (page) => {
        if (purchase.kind === "module" && page.checkoutId !== null) {
          // The listing the buyer returns to selects this engine again.
          rememberPurchaseEngine(browserPurchaseEngineStorage(), page.checkoutId, purchase.instanceId, Date.now());
        }
        if (current) {
          setOpened({ state: "ready", page });
        }
      },
      (error: unknown) => {
        logger.warn("Could not open the payment page", { error, kind: purchase.kind });
        if (current) {
          setOpened({ state: "failed", message: actionErrorMessage(error) });
        }
      }
    );
    return () => {
      current = false;
    };
  }, [open, purchase, visitKey, logger]);
  return opened;
}

// The provider's frames load the font themselves, so the address is absolute and deploy/Caddyfile lets them read it.
// Must match the Inter @font-face in client/src/index.css.
const FIELD_FONTS = [
  { family: "Inter", src: `url(${window.location.origin}/fonts/inter-latin-wght.woff2)`, weight: "100 900" },
];

/** The provider's fields in the portal's colors. They render in the provider's own frames, which our styles cannot reach. */
function useFieldAppearance() {
  const { mode, colors } = useTheme();
  return useMemo(
    () => ({
      theme: mode === "dark" ? ("night" as const) : ("stripe" as const),
      variables: {
        colorPrimary: colors.primary,
        colorBackground: colors.card,
        colorText: colors.foreground,
        colorTextSecondary: colors.mutedForeground,
        colorDanger: colors.destructive,
        borderRadius: "8px",
        fontFamily: "Inter, system-ui, sans-serif",
      },
    }),
    [mode, colors]
  );
}

function PaymentFields({ purchase, page }: { purchase: Purchase; page: PaymentPage }) {
  const appearance = useFieldAppearance();
  const stripe = useMemo(() => loadStripe(page.publishableKey), [page.publishableKey]);
  const options = useMemo(
    () => ({ clientSecret: page.clientSecret, elementsOptions: { appearance, fonts: FIELD_FONTS } }),
    [page.clientSecret, appearance]
  );
  return (
    <CheckoutElementsProvider stripe={stripe} options={options}>
      <PaymentForm purchase={purchase} page={page} />
    </CheckoutElementsProvider>
  );
}

/** Our own payment page: the card fields are the payment provider's, everything around them is the portal's. */
export default function CheckoutPage() {
  const search = useSearch();
  const purchase = useMemo(() => parsePurchase(search), [search]);
  const opened = usePaymentPage(purchase);
  const failure =
    purchase === null
      ? "This link doesn't say what to buy. Go back and choose again."
      : opened.state === "failed"
        ? opened.message
        : null;
  const newCard = purchase !== null && !isCharged(purchase);
  return (
    <>
      <PageHeader
        title={newCard ? "Update your payment method" : "Checkout"}
        description={newCard ? "Your next payment uses the new one." : "Check your order, then pay."}
      />
      {failure !== null ? (
        <StatusBanner
          tone="danger"
          action={
            <Button asChild variant="outline" size="sm">
              <Link href={ACCOUNT_PORTAL_PATH}>Back to your account</Link>
            </Button>
          }
        >
          <span data-testid="text-checkout-failed">{failure}</span>
        </StatusBanner>
      ) : purchase !== null && opened.state === "ready" ? (
        <PaymentFields purchase={purchase} page={opened.page} />
      ) : (
        <output className="flex justify-center py-12" aria-label="Loading checkout">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </output>
      )}
    </>
  );
}
