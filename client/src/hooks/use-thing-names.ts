import { useMemo } from "react";
import { useResourceInstances } from "@/engine/hooks/use-module-resources";
import { useScenes } from "@/engine/hooks/use-scenes";
import type { ThingNames } from "@/lib/builder/sentence";

/** The names of the streamer's own things, for sentences about them. `loaded` are the ones a service lists. */
export function useThingNames(loaded?: ThingNames["loaded"]): ThingNames {
  const instances = useResourceInstances();
  const scenes = useScenes();
  return useMemo(
    () => ({
      ...(instances
        ? { resourceLabels: new Map(instances.map((instance) => [instance.canonicalId, instance.displayName])) }
        : {}),
      ...(scenes ? { scenes } : {}),
      ...(loaded ? { loaded } : {}),
    }),
    [instances, scenes, loaded]
  );
}
