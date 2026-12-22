import { parseHttpsUrl } from "@convex/lib/httpsUrl";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";

/**
 * Sends the browser to a provider page: checkout, the customer portal, or a
 * payment-method setup session. `open` answers null when there is nothing to
 * open, and the button stays put.
 */
export function useProviderRedirect() {
  const [busy, setBusy] = useState(false);
  async function go(open: () => Promise<{ url: string } | null>) {
    setBusy(true);
    try {
      const target = await open();
      if (target === null) {
        setBusy(false);
        return;
      }
      const checked = parseHttpsUrl(target.url);
      if (!checked.ok) {
        toast({
          title: "Billing is unavailable",
          description: "We couldn't open the payment page. Try again, or contact support.",
          variant: "destructive",
        });
        setBusy(false);
        return;
      }
      window.location.assign(checked.url);
    } catch (error) {
      toast({ title: "Billing is unavailable", description: actionErrorMessage(error), variant: "destructive" });
      setBusy(false);
    }
  }
  return { busy, go };
}

interface ProviderRedirectButtonProps {
  label: string;
  open: () => Promise<{ url: string } | null>;
  testId?: string;
  /** False when `open` goes to a page of ours. */
  external?: boolean;
}

/** A button that hands the browser to the payment provider, or to our own payment page. */
export function ProviderRedirectButton({ label, open, testId, external = true }: ProviderRedirectButtonProps) {
  const { busy, go } = useProviderRedirect();
  return (
    <Button variant="outline" disabled={busy} onClick={() => go(open)} data-testid={testId}>
      {label}
      {external ? <ExternalLink className="h-4 w-4 ml-2" /> : null}
    </Button>
  );
}
