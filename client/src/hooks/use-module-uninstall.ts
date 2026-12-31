import { useCallback, useEffect, useState } from "react";
import { useTransientEvent } from "@/engine/hooks/use-correlated-request";
import { useReconcileModuleUninstallRequest, useUninstallModuleRequest } from "@/engine/hooks/use-modules";
import type { ModuleId, ModuleRemovalAnswers } from "@/engine/types";
import type { ConflictResource } from "@/lib/uninstall-conflicts";

const ENGINE_RESPONSE_TIMEOUT_MS = 60_000;

const SLOW_UNINSTALL_MESSAGE = "This is taking longer than expected. It may still finish; check back in a minute.";

export type ModuleUninstall =
  | { phase: "idle" | "running" }
  /** `conflicts` is what still uses the module, when that is why. `message` is for the streamer, `detail` is the engine's. */
  | { phase: "failed"; message: string | null; detail: string | null; conflicts: ConflictResource[] };

/** Uninstalls a module and follows it to its outcome, which the engine reports on its own time. */
export function useModuleUninstall(moduleId: ModuleId | null, onRemoved: () => void) {
  const requestUninstall = useUninstallModuleRequest();
  const reconcileUninstall = useReconcileModuleUninstallRequest();
  const [uninstall, setUninstall] = useState<ModuleUninstall>({ phase: "idle" });
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const event = useTransientEvent(pendingKey);

  const reset = useCallback(() => {
    setPendingKey(null);
    setUninstall({ phase: "idle" });
  }, []);

  useEffect(() => {
    if (!pendingKey || !event) {
      return;
    }
    if (event.status === "success") {
      setPendingKey(null);
      onRemoved();
      return;
    }
    if (event.status === "error") {
      const conflicts = (event.data as { conflicts?: ConflictResource[] } | undefined)?.conflicts;
      setPendingKey(null);
      setUninstall({
        phase: "failed",
        message: null,
        detail: event.message ?? null,
        conflicts: Array.isArray(conflicts) ? conflicts : [],
      });
    }
  }, [pendingKey, event, onRemoved]);

  useEffect(() => {
    if (!pendingKey || !moduleId) {
      return;
    }
    // The outcome can be lost on its way here, so after a while the engine is asked whether it is still installed
    // rather than leaving the window, and the stored module, waiting for it.
    const timer = setTimeout(async () => {
      const stillInstalled = await reconcileUninstall(moduleId, pendingKey).then(
        (result) => result.stillInstalled,
        () => true
      );
      setPendingKey(null);
      if (stillInstalled) {
        setUninstall({ phase: "failed", message: SLOW_UNINSTALL_MESSAGE, detail: null, conflicts: [] });
      } else {
        onRemoved();
      }
    }, ENGINE_RESPONSE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [pendingKey, moduleId, reconcileUninstall, onRemoved]);

  const start = useCallback(
    async (answers?: ModuleRemovalAnswers) => {
      if (!moduleId) {
        return;
      }
      setUninstall({ phase: "running" });
      try {
        setPendingKey((await requestUninstall(moduleId, answers)).moduleKey);
      } catch (err) {
        setUninstall({
          phase: "failed",
          message: null,
          detail: err instanceof Error ? err.message : null,
          conflicts: [],
        });
      }
    },
    [moduleId, requestUninstall]
  );

  return { uninstall, start, reset };
}
