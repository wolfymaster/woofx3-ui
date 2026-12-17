import { useInstalledModules } from "@/engine/hooks/use-modules";
import { useObsStatus } from "@/engine/hooks/use-obs-status";
import {
  type Connection,
  localModules,
  obsConnection,
  sortConnections,
  unreportedConnection,
} from "@/lib/connection-status";
import { OBS_MODULE_ID } from "@/lib/obs-status";

/**
 * The connections list of use-connections.ts for an engine reached with no account (so nothing here may import Convex): the apps its installed
 * modules use on this computer. There is no platform link to report without
 * Convex, and no relay, since the engine runs here.
 */
export function useLocalConnections(): Connection[] {
  const modules = localModules(useInstalledModules() ?? []);
  const { status: obsStatus } = useObsStatus(modules.some(({ id }) => id === OBS_MODULE_ID));
  return sortConnections(
    modules.map((module) =>
      module.id === OBS_MODULE_ID ? obsConnection(module, obsStatus, false) : unreportedConnection(module)
    )
  );
}
