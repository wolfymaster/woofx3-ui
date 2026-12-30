import { api } from "@convex/_generated/api";
import { useStore } from "@nanostores/react";
import { useQuery } from "convex/react";
import { useEffect } from "react";
import { useInstance } from "@/hooks/use-instance";
import { $stageLayout, rememberedStageLayout, rememberStageLayout } from "@/lib/stage-layout";
import { $currentInstanceId } from "@/lib/stores";

/** The one flag for the layout arranged by stage of streaming. */
const STAGE_LAYOUT_FLAG = "layout.stages";

/**
 * Whether this page load shows the stage layout: undefined until known. The
 * first answer holds until a reload. An engine opened before answers at once
 * with what its last page load learned, and a flag changed since then shows on
 * the load after this one.
 */
export function useStageLayout(): boolean | undefined {
  const { instance, isLoading } = useInstance();
  const selectedId = useStore($currentInstanceId);
  const decided = useStore($stageLayout);
  const instanceId = instance?._id ?? null;

  // Waits for the confirmed engine rather than using the id cached from the last session: that one can be malformed
  // for this deployment, and the error would take the whole app down with it.
  const flags = useQuery(api.featureFlags.forViewer, isLoading ? "skip" : instanceId ? { instanceId } : {});
  const current = flags === undefined ? undefined : (flags[STAGE_LAYOUT_FLAG] ?? false);
  const layout = decided ?? rememberedStageLayout(selectedId) ?? current;

  useEffect(() => {
    if (layout !== undefined && $stageLayout.get() === null) {
      $stageLayout.set(layout);
    }
  }, [layout]);

  useEffect(() => {
    if (current !== undefined) {
      rememberStageLayout(instanceId, current);
    }
  }, [current, instanceId]);

  return layout;
}
