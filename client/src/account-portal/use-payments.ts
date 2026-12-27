import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction } from "convex/react";
import { useCallback, useEffect, useState } from "react";
import type { PaymentRow } from "@/billing/payments-table";
import { actionErrorMessage } from "@/lib/action-error";
import { billingErrorCode } from "./billing-view";
import { paymentRows } from "./payment-rows";

export type PaymentList =
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "ready"; rows: PaymentRow[] };

/**
 * What the organization paid for, its plan's invoices and its one-time purchases together, when the viewer manages its
 * billing; nobody else's. A reload keeps the last list on screen until the next arrives.
 */
export function usePayments(accountId: Id<"accounts"> | null): { list: PaymentList; reload: () => void } {
  const listInvoices = useAction(api.billingCommands.invoices);
  const listPurchases = useAction(api.billingCommands.purchases);
  const [list, setList] = useState<PaymentList>(
    accountId === null ? { state: "ready", rows: [] } : { state: "loading" }
  );
  const [round, setRound] = useState(0);
  // Another organization's list must not stay on screen while this one's loads.
  // biome-ignore lint/correctness/useExhaustiveDependencies: accountId is the reset trigger
  useEffect(() => setList({ state: "loading" }), [accountId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: round is the reload trigger
  useEffect(() => {
    if (accountId === null) {
      setList({ state: "ready", rows: [] });
      return;
    }
    let current = true;
    // An organization with no billing yet, such as one with only self-hosted engines, has no invoices to list.
    const invoices = listInvoices({ accountId }).catch((error: unknown) => {
      if (billingErrorCode(error) === "subscription_not_found") {
        return [];
      }
      throw error;
    });
    Promise.all([invoices, listPurchases({ accountId })]).then(
      ([invoices, purchases]) => {
        if (current) {
          setList({ state: "ready", rows: paymentRows(invoices ?? [], purchases ?? []) });
        }
      },
      (error: unknown) => {
        if (current) {
          setList({ state: "failed", message: actionErrorMessage(error) });
        }
      }
    );
    return () => {
      current = false;
    };
  }, [listInvoices, listPurchases, accountId, round]);
  const reload = useCallback(() => setRound((value) => value + 1), []);
  return { list, reload };
}
