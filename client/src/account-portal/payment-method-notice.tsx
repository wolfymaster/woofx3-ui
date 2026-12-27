import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import {
  PAYMENT_METHOD_RETURN_KEY,
  PAYMENT_METHOD_UPDATED_TEXT,
  paymentMethodReturned,
  withoutPaymentMethodReturn,
} from "@/sponsorship/sponsorship-return";

/** Marks a return from giving the plan a new card; must match `PLAN_CARD_RETURN` in convex/billingCommands.ts. */
export const PLAN_CARD_RETURN_KEY = "planPaymentMethod";

/** Confirms a return from the card-update page once, then drops the marker from the address. */
export function PaymentMethodNotice({ returnKey = PAYMENT_METHOD_RETURN_KEY }: { returnKey?: string }) {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const [returned] = useState(() => paymentMethodReturned(search, returnKey));
  useEffect(() => {
    if (paymentMethodReturned(search, returnKey)) {
      navigate(`${location}${withoutPaymentMethodReturn(search, returnKey)}`, { replace: true });
    }
  }, [search, location, navigate, returnKey]);
  return returned ? (
    <p className="text-sm text-muted-foreground" data-testid="text-payment-method-updated">
      {PAYMENT_METHOD_UPDATED_TEXT}
    </p>
  ) : null;
}
