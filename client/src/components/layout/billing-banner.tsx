import { api } from "@convex/_generated/api";
import type { BannerKind } from "@convex/lib/billingBanner";
import { useQuery } from "convex/react";
import { CreditCard } from "lucide-react";
import { useRef } from "react";
import { Link } from "wouter";
import { useInstance } from "@/hooks/use-instance";
import { useMinuteClock } from "@/hooks/use-minute-clock";
import { useBillingUi } from "@/lib/feature-source";

const BILLING_PATH = "/account";

const BANNER_MESSAGES: Record<BannerKind, (date: string) => string> = {
  trial_ending: (date) => `Your trial ends ${date}.`,
  exemption_ending: (date) => `Your free plan ends ${date}.`,
  payment_processing: (date) =>
    `Your bank payment is processing. Nothing to do: your trial keeps going until it clears, up to ${date}.`,
  payment_needed: (date) => `Add a payment method by ${date} or your stream tools will pause.`,
  payment_lapsed: (date) =>
    `Your plan ended because payment could not be collected. Choose a plan by ${date} or your stream tools will pause.`,
};

const BANNER_LINKS: Record<BannerKind, string> = {
  trial_ending: "Add a payment method",
  exemption_ending: "Choose a plan",
  payment_processing: "Manage billing",
  payment_needed: "Manage billing",
  payment_lapsed: "Choose a plan",
};

function day(dateIso: string): string {
  return new Date(dateIso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * A strip under the shell header near the end of a trial or free plan and
 * while a payment is needed. Only the owner gets the link to Billing; everyone else sees the
 * date. Never on a self-hosted engine or in the desktop app.
 */
export function BillingBanner() {
  const { visible } = useBillingUi();
  const { optimisticInstanceId } = useInstance();
  const now = useMinuteClock();
  const fresh = useQuery(
    api.billingBanner.forViewer,
    visible && optimisticInstanceId ? { instanceId: optimisticInstanceId, now } : "skip"
  );
  // `now` ticks every minute, so the query re-subscribes with new args and reads
  // undefined until it answers. Keep the last answer meanwhile, or the banner flashes.
  const last = useRef(fresh);
  if (fresh !== undefined || !optimisticInstanceId) {
    last.current = fresh;
  }
  const banner = last.current;
  if (!visible || !banner) {
    return null;
  }
  const message = BANNER_MESSAGES[banner.kind](day(banner.dateIso));
  return (
    <div
      className="flex items-center gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm shrink-0"
      data-testid={`banner-billing-${banner.kind}`}
    >
      <CreditCard className="h-4 w-4 shrink-0 text-amber-500" />
      <p className="min-w-0 flex-1">
        {message}
        {banner.canManageBilling ? (
          <>
            {" "}
            <Link href={BILLING_PATH} className="underline underline-offset-2">
              {BANNER_LINKS[banner.kind]}
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
}
