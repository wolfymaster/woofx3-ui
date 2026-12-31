import { useMemo } from "react";
import { useResourceInstances } from "@/engine/hooks/use-module-resources";
import { useScenes } from "@/engine/hooks/use-scenes";
import type { ThingNames } from "@/lib/builder/sentence";

/** The names of the streamer's own things, for sentences about them. */
export function useThingNames(): ThingNames {
  const instances = useResourceInstances();
  const scenes = useScenes();
  return useMemo(
    () => ({
      ...(instances
        ? { resourceLabels: new Map(instances.map((instance) => [instance.canonicalId, instance.displayName])) }
        : {}),
      ...(scenes ? { scenes } : {}),
    }),
    [instances, scenes]
  );
}
