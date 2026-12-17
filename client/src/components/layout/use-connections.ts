import { api } from "@convex/_generated/api";
import { useQuery } from "convex/react";
import { useInstalledModules } from "@/engine/hooks/use-modules";
import { useObsStatus } from "@/engine/hooks/use-obs-status";
import { useInstance } from "@/hooks/use-instance";
import { useTwitchIntegration } from "@/hooks/use-twitch-integration";
import {
  type Connection,
  localModules,
  obsConnection,
  sortConnections,
  twitchConnection,
  unreportedConnection,
} from "@/lib/connection-status";
import { OBS_MODULE_ID } from "@/lib/obs-status";

/** Every app and platform this instance uses, in status bar order. One still loading is left out until it is known. */
export function useConnections(relayLimited: boolean): Connection[] {
  const { instance } = useInstance();
  const twitchRequired = useQuery(api.setup.status, instance ? { instanceId: instance._id } : "skip")?.twitchRequired;
  const { health, twitchLink, isLoading: twitchLoading } = useTwitchIntegration();
  const modules = localModules(useInstalledModules() ?? []);
  const { status: obsStatus } = useObsStatus(modules.some(({ id }) => id === OBS_MODULE_ID));

  const connections: Connection[] = [];
  if (twitchRequired && !twitchLoading) {
    connections.push(twitchConnection(health, twitchLink?.platformUsername));
  }
  for (const module of modules) {
    connections.push(
      module.id === OBS_MODULE_ID ? obsConnection(module, obsStatus, relayLimited) : unreportedConnection(module)
    );
  }
  return sortConnections(connections);
}
