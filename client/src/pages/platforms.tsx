import { useStore } from "@nanostores/react";
import { Loader2, Plus } from "lucide-react";
import { lazy, Suspense, useMemo } from "react";
import { Link } from "wouter";
import { PageHeader } from "@/components/layout/page-header";
import { useConnections } from "@/components/layout/use-connections";
import { ModuleOAuthResultBanner } from "@/components/modules/module-oauth-result";
import { PlatformCard } from "@/components/platforms/platform-card";
import { TwitchIntegrationCard } from "@/components/settings/twitch-integration-card";
import { TwitchScopeStatus } from "@/components/settings/twitch-scope-status";
import { Button } from "@/components/ui/button";
import { useInstalledModules } from "@/engine/hooks/use-modules";
import { useTwitchIntegration } from "@/hooks/use-twitch-integration";
import { twitchConnection } from "@/lib/connection-status";
import { IS_DESKTOP } from "@/lib/desktop";
import { useMarketplaceMode } from "@/lib/marketplace-mode";
import { TWITCH_MODULE_ID } from "@/lib/module-key";
import { STORE_INTEGRATIONS_PATH } from "@/lib/new-store-route";
import { platformCards } from "@/lib/platform-cards";
import { $relayLimitation } from "@/lib/relay-limitation";

// IS_DESKTOP is a build constant, so the web build carries none of the host's code.
const ThisComputerConnections = IS_DESKTOP
  ? lazy(() => import("@/desktop/LocalConnections").then((module) => ({ default: module.ThisComputerConnections })))
  : null;

/** Every platform this woofx3 is connected to, with each one's connection and settings in one place. */
export default function Platforms() {
  const modules = useInstalledModules();
  const { isConnected, twitchLink, isLoading: twitchLoading, health } = useTwitchIntegration();
  const reported = useConnections(useStore($relayLimitation) !== null);
  const [oauthResult, dismissOauthResult] = useMarketplaceMode().useOAuthReturn();

  const cards = useMemo(() => {
    const connections = new Map(reported.map((connection) => [connection.id, connection]));
    if (!twitchLoading) {
      connections.set(TWITCH_MODULE_ID, twitchConnection(health, twitchLink?.platformUsername));
    }
    return modules && platformCards(modules, connections);
  }, [modules, reported, twitchLoading, health, twitchLink]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-8 pt-6 sm:px-6">
      <PageHeader title="Platforms" description="The services your woofx3 is connected to." />
      {oauthResult && <ModuleOAuthResultBanner result={oauthResult} onDismiss={dismissOauthResult} className="mb-4" />}
      {cards ? (
        <div className="space-y-4">
          {cards.map((card) => (
            <PlatformCard key={card.moduleId} card={card}>
              {card.moduleId === TWITCH_MODULE_ID && (
                <>
                  <TwitchIntegrationCard isConnected={isConnected} twitchLink={twitchLink} isLoading={twitchLoading} />
                  {twitchLink && (
                    <TwitchScopeStatus
                      health={health}
                      platformUsername={twitchLink.platformUsername}
                      canRelink={twitchLink.viewerCanRelink}
                    />
                  )}
                </>
              )}
            </PlatformCard>
          ))}
          <Button asChild variant="outline" className="w-full border-dashed">
            <Link href={STORE_INTEGRATIONS_PATH} data-testid="link-add-platform">
              <Plus className="mr-2 h-4 w-4" />
              Add another platform
            </Link>
          </Button>
        </div>
      ) : (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}
      {ThisComputerConnections && (
        <Suspense fallback={null}>
          <ThisComputerConnections />
        </Suspense>
      )}
    </div>
  );
}
