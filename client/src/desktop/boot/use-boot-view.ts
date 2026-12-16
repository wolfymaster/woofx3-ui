import { useEffect, useState } from "react";
import { type BootView, bootView } from "@/desktop/host";
import { systemClock } from "@/lib/engine-session/system";
import { useLogger } from "@/lib/logger-context";
import { bootIsOver } from "./boot-screen";

/**
 * How often the host is asked where the boot stands. The host has no event for it, as for the engine session,
 * and asking is a local call, so a second is the most a change waits to show.
 */
const BOOT_POLL_MS = 1000;

/**
 * Where the local engine's boot stands, asked of the host until the boot is over. Undefined until the host has
 * answered once; a failed ask keeps the last answer and asks again.
 */
export function useBootView(): BootView | undefined {
  const logger = useLogger();
  const [view, setView] = useState<BootView | undefined>(undefined);
  useEffect(() => {
    let stopped = false;
    let cancelNext: () => void = () => {};
    const ask = () => {
      bootView().then(
        (answer) => {
          if (stopped) {
            return;
          }
          setView(answer);
          if (!bootIsOver(answer)) {
            cancelNext = systemClock.schedule(BOOT_POLL_MS, ask);
          }
        },
        (reason: unknown) => {
          logger.error("Couldn't read the engine's boot from the host", { error: reason });
          if (!stopped) {
            cancelNext = systemClock.schedule(BOOT_POLL_MS, ask);
          }
        }
      );
    };
    ask();
    return () => {
      stopped = true;
      cancelNext();
    };
  }, [logger]);
  return view;
}
