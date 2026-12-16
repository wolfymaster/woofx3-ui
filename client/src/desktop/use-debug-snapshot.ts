import { useEffect, useState } from "react";
import { systemClock } from "@/lib/engine-session/system";
import { useLogger } from "@/lib/logger-context";
import { type DebugSnapshot, debugSnapshot } from "./host";

/** How often the overlay asks the host again. The engine's `/ready` probe alone can take its timeout. */
export const DEBUG_POLL_MS = 2000;

export type DebugRead =
  | { status: "loading" }
  /** `snapshot` is the last good read; `error` says why the newest one failed, if it did. */
  | { status: "read"; snapshot: DebugSnapshot; error: string | null }
  | { status: "failed"; error: string };

/** Reads the host's debug snapshot while mounted, one read at a time, keeping the last good one on a failure. */
export function useDebugSnapshot(): DebugRead {
  const logger = useLogger();
  const [read, setRead] = useState<DebugRead>({ status: "loading" });
  useEffect(() => {
    let disposed = false;
    let cancelNext: () => void = () => {};
    const poll = () => {
      debugSnapshot()
        .then(
          (snapshot) => {
            if (!disposed) {
              setRead({ status: "read", snapshot, error: null });
            }
          },
          (reason: unknown) => {
            const error = reason instanceof Error ? reason.message : String(reason);
            logger.error("Couldn't read the debug snapshot from the host", { error: reason });
            if (!disposed) {
              setRead((current) => (current.status === "read" ? { ...current, error } : { status: "failed", error }));
            }
          }
        )
        .finally(() => {
          if (!disposed) {
            cancelNext = systemClock.schedule(DEBUG_POLL_MS, poll);
          }
        });
    };
    poll();
    return () => {
      disposed = true;
      cancelNext();
    };
  }, [logger]);
  return read;
}
