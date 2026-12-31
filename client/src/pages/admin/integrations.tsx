import { lazy, type ReactNode, Suspense } from "react";
import { ApiKeysPlaceholder } from "@/components/api-keys/api-keys-placeholder";
import { PageHeader } from "@/components/layout/page-header";
import { TwitchIntegrationCard } from "@/components/settings/twitch-integration-card";
import { TwitchScopeStatus } from "@/components/settings/twitch-scope-status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useTwitchIntegration } from "@/hooks/use-twitch-integration";
import { IS_DESKTOP } from "@/lib/desktop";
import { cn } from "@/lib/utils";

// IS_DESKTOP is a build constant, so the web build carries none of the host's code.
const ThisComputerConnections = IS_DESKTOP
  ? lazy(() => import("@/desktop/LocalConnections").then((module) => ({ default: module.ThisComputerConnections })))
  : null;

/** Platforms woofx3 plans to support, listed so streamers can see they are on the way. */
const COMING_SOON_PLATFORMS = [
  { name: "YouTube", tileClass: "bg-red-600" },
  { name: "Discord", tileClass: "bg-blue-500" },
] as const;

interface AdminIntegrationsProps {
  /** The Advanced section. The hosted app passes the flagged one; this page is also served without Convex. */
  advanced?: ReactNode;
}

export default function AdminIntegrations({ advanced = <ApiKeysPlaceholder /> }: AdminIntegrationsProps) {
  const { isConnected, twitchLink, isLoading: twitchLoading, health } = useTwitchIntegration();

  return (
    <div className="container mx-auto p-6">
      <PageHeader title="Integrations" description="Connect your streaming accounts." />
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Connected services</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <TwitchIntegrationCard isConnected={isConnected} twitchLink={twitchLink} isLoading={twitchLoading} />
          {twitchLink && (
            <TwitchScopeStatus
              health={health}
              platformUsername={twitchLink.platformUsername}
              canRelink={twitchLink.viewerCanRelink}
            />
          )}
          {COMING_SOON_PLATFORMS.map((platform) => (
            <div
              key={platform.name}
              className="flex items-center justify-between p-4 rounded-lg border border-dashed"
              data-testid={`platform-coming-soon-${platform.name.toLowerCase()}`}
            >
              <div className="flex items-center gap-3 opacity-60">
                <div
                  className={cn(
                    "h-10 w-10 rounded flex items-center justify-center text-white font-bold",
                    platform.tileClass
                  )}
                >
                  {platform.name[0]}
                </div>
                <p className="font-medium">{platform.name}</p>
              </div>
              <Badge variant="outline" className="text-muted-foreground">
                Coming soon
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
      {ThisComputerConnections && (
        <Suspense fallback={null}>
          <ThisComputerConnections />
        </Suspense>
      )}
      {advanced}
    </div>
  );
}
