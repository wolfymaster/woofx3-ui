import { useEffect } from "react";
import { useLiveConnection } from "@/engine/hooks/use-live-connection";
import { useDefaultEngineOnSignIn } from "@/hooks/use-default-engine";
import { useReconnectAfterUpgrade } from "@/hooks/use-engine-upgrading";
import { useWorkflowHealthResyncOnReconnect } from "@/hooks/use-workflow-health";
import { $commandPaletteOpen } from "@/lib/stores";

/** What the hosted app keeps running for as long as its frame is mounted, and the shortcut that opens quick actions. */
export function useShellSession(): void {
  useDefaultEngineOnSignIn();
  useLiveConnection();
  useReconnectAfterUpgrade();
  useWorkflowHealthResyncOnReconnect();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        $commandPaletteOpen.set(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
