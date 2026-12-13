import type { AccessFacts } from "@woofx3/api/action-access";
import { ENGINE_CAPABILITIES } from "@woofx3/api/capabilities";
import { useEffect } from "react";
import type { SessionGateway } from "@/engine/gateway";
import type { OrganizationAccess } from "@/engine/types";
import { directKeys as k } from "./keys";
import { type EngineRead, useConnected, useEngineQuery } from "./query";
import type { DirectRuntime } from "./runtime";

/**
 * Cached like every direct read: asked once per session, and asked again when
 * a resync invalidates the cache (a new session, or a new engine).
 */
function capabilitiesRead(runtime: DirectRuntime): EngineRead<readonly string[]> {
  return {
    queryKey: k.session.capabilities(),
    queryFn: async () =>
      (await runtime.call("getEngineCapabilities", (api) => api.getEngineCapabilities())).capabilities,
  };
}

/**
 * No event reports a platform going up or down, so the facts are also read
 * on this cadence while a control is mounted; reconnects and link changes
 * refresh them sooner.
 */
const ACCESS_FACTS_REFETCH_MS = 60_000;

/**
 * Null when the engine predates the read or cannot answer it right now (the
 * gateway has no platforms, say): controls then stay hidden rather than the
 * page failing, and the next refresh asks again. Whoever runs a direct
 * engine owns it, so the role is not asked of anyone.
 */
function accessFactsRead(runtime: DirectRuntime): EngineRead<AccessFacts | null> {
  return {
    queryKey: k.session.platformAccess(),
    queryFn: async () => {
      const capabilities = await runtime.queryClient.fetchQuery(capabilitiesRead(runtime));
      if (!capabilities.includes(ENGINE_CAPABILITIES.platformsAccess)) {
        return null;
      }
      try {
        const access = await runtime.call("getPlatformAccess", (api) => api.getPlatformAccess());
        return { ...access, role: "owner" };
      } catch (error) {
        runtime.logger.warn("session: the engine could not report platform access", { error });
        return null;
      }
    },
  };
}

/** A direct engine has no organization behind it; whoever runs it holds everything it has. */
const OWN_ENGINE_ACCESS: OrganizationAccess = { viewLicenseKeys: true, manageBilling: true };

/**
 * The live connection is the runtime's own engine session. Its engine and
 * credentials come from the runtime's target source, not from the scope:
 * the direct gateway is built for one engine.
 */
export function directSessionGateway(runtime: DirectRuntime): SessionGateway {
  const reconnectNow = (): void => {
    runtime.connection.session.reconnectNow();
  };

  return {
    useLiveConnection: () => {
      useEffect(() => {
        runtime.start();
        return () => {
          void runtime.stop();
        };
      }, [runtime.start, runtime.stop]);
    },
    useReconnectRequest: () => reconnectNow,
    useConnected: () => useConnected(runtime),
    useCapabilities: () => useEngineQuery(runtime, capabilitiesRead(runtime)),
    useOrganizationAccess: () => OWN_ENGINE_ACCESS,
    useAccessFacts: () =>
      useEngineQuery(runtime, accessFactsRead(runtime), { refetchIntervalMs: ACCESS_FACTS_REFETCH_MS }),
  };
}
