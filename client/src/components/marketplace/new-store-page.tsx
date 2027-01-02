import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { StoreTopBar } from "@/components/marketplace/store-top-bar";
import { ModuleOAuthResultBanner } from "@/components/modules/module-oauth-result";
import { useMarketplaceMode } from "@/lib/marketplace-mode";

interface NewStorePageProps {
  title: string;
  icon: LucideIcon;
  emptyTitle: string;
  emptyDescription: string;
}

/**
 * What every page of the new store has around it. Each finishes an account
 * connect that comes back to it, since one can start in today's store and
 * return after the viewer was moved to the new one.
 */
export function StoreFrame({ children }: { children: ReactNode }) {
  const [oauthResult, dismissOauthResult] = useMarketplaceMode().useOAuthReturn();
  return (
    <>
      <StoreTopBar />
      <div className="mx-auto w-full max-w-[1328px] px-4 pb-8 pt-6 sm:px-6">
        {oauthResult && <ModuleOAuthResultBanner result={oauthResult} onDismiss={dismissOauthResult} />}
        {children}
      </div>
    </>
  );
}

export function NewStorePage({ title, icon, emptyTitle, emptyDescription }: NewStorePageProps) {
  return (
    <StoreFrame>
      <PageHeader title={title} description="You're trying out the new Marketplace." />
      <EmptyState icon={icon} title={emptyTitle} description={emptyDescription} />
    </StoreFrame>
  );
}
