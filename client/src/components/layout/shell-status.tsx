import { useStore } from "@nanostores/react";
import { Activity } from "lucide-react";
import { lazy, Suspense } from "react";
import { Uptime } from "@/components/common/uptime";
import { useEngineHealth } from "@/engine/hooks/use-engine-health";
import { useEngineVersion } from "@/engine/hooks/use-engine-version";
import { useLiveState } from "@/engine/hooks/use-live-state";
import { useEngineStarting } from "@/hooks/use-engine-starting";
import { useEngineUpgrading } from "@/hooks/use-engine-upgrading";
import { IS_DESKTOP } from "@/lib/desktop";
import { ENGINE_CONNECTION, engineConnection } from "@/lib/engine-connection";
import { formatEngineVersion } from "@/lib/engine-version";
import { $relayLimitation } from "@/lib/relay-limitation";
import { cn } from "@/lib/utils";
import { ConnectionStatusBar } from "./connection-status";
import { useConnections } from "./use-connections";

// IS_DESKTOP is a build constant, so the web build carries none of it.
const DesktopAppVersion = IS_DESKTOP ? lazy(() => import("@/desktop/AppVersion")) : null;
const DesktopDisconnectEngine = IS_DESKTOP ? lazy(() => import("@/desktop/DisconnectEngine")) : null;

/** The left of the hosted app's status bar: the engine and every connected app. */
export function ShellConnections() {
  const { connected } = useEngineHealth();
  const engineVersion = useEngineVersion(connected);
  const relayLimitation = useStore($relayLimitation);
  const starting = useEngineStarting();
  const connectionState = engineConnection(
    connected,
    useEngineUpgrading(),
    relayLimitation !== null,
    starting !== null
  );
  const connection = ENGINE_CONNECTION[connectionState];
  const connections = useConnections(relayLimitation !== null);

  return (
    <>
      <ConnectionStatusBar
        connections={connections}
        engineActions={
          DesktopDisconnectEngine && (
            <Suspense fallback={null}>
              <DesktopDisconnectEngine kind="hosted" />
            </Suspense>
          )
        }
        engine={{
          ...connection,
          state: connectionState,
          version: starting ? starting.phase : formatEngineVersion(engineVersion),
        }}
      />
      {DesktopAppVersion && (
        <Suspense fallback={null}>
          <DesktopAppVersion />
        </Suspense>
      )}
    </>
  );
}

/** Whether the stream is on. */
export function LiveLabel() {
  const isLive = useLiveState()?.isLive ?? false;

  return (
    <div className="flex items-center gap-1.5">
      <span className={cn("h-1.5 w-1.5 rounded-full", isLive ? "bg-red-500" : "bg-muted-foreground")} />
      <span className={cn("font-semibold uppercase tracking-wider", isLive ? "text-red-500" : "text-muted-foreground")}>
        {isLive ? "Live" : "Offline"}
      </span>
    </div>
  );
}

/** How long the stream has been on. */
export function LiveUptime() {
  const liveState = useLiveState();
  const startedAt = liveState?.isLive ? liveState.startedAt : undefined;

  return (
    <div className="flex items-center gap-1.5 text-muted-foreground font-system-mono">
      <Activity className="h-3 w-3" />
      {startedAt ? <Uptime startedAt={startedAt} /> : <span>00:00:00</span>}
    </div>
  );
}
