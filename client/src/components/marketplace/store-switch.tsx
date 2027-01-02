import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { useMarketplaceMode } from "@/lib/marketplace-mode";

/** What this viewer gets at an address: `today`'s store, or `next` when they have the new one. */
export function StoreSwitch({ today, next }: { today: ReactNode; next: ReactNode }) {
  const isNew = useMarketplaceMode().useNewStore();
  if (isNew === undefined) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  // stylegate:ignore ANY-VRB-004 reason="both stores exist only while the feature flag rolls out"
  return isNew ? next : today;
}
