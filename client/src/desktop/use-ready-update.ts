import { useEffect, useState } from "react";
import { useLogger } from "@/lib/logger-context";
import {
  appState,
  installUpdate,
  onAppStateChange,
  type ReadyUpdate,
  type UpdateActivity,
  type WindowState,
} from "./host";

/** Follows one part of the host's app state, from the first read through every change after it. */
function useAppStateSlice<T>(select: (state: WindowState) => T, initial: T): T {
  const logger = useLogger();
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    let disposed = false;
    let eventSeen = false;
    // Subscribe before reading, so a change between the two is not lost.
    const unlisten = onAppStateChange((state) => {
      eventSeen = true;
      setValue(select(state));
    });
    appState().then(
      (state) => {
        if (!disposed && !eventSeen) {
          setValue(select(state));
        }
      },
      (err: unknown) => {
        logger.error("Couldn't read the app's update state from the host", { error: err });
      }
    );
    return () => {
      disposed = true;
      void unlisten.then((stop) => stop());
    };
  }, [logger, select]);
  return value;
}

const selectUpdate = (state: WindowState): ReadyUpdate | null => state.update;
const selectActivity = (state: WindowState): UpdateActivity => state.activity;
const IDLE: UpdateActivity = { kind: "idle" };

/** Follows the update the host has downloaded and verified, if any. */
export function useReadyUpdate(): ReadyUpdate | null {
  return useAppStateSlice(selectUpdate, null);
}

/** Follows what the updater is doing: downloading a release in the background, or handing over to the installer. */
export function useUpdateActivity(): UpdateActivity {
  return useAppStateSlice(selectActivity, IDLE);
}

/** Installs the ready update; a failed install leaves it ready and keeps the reason in `failure`. */
export function useInstallUpdate() {
  const logger = useLogger();
  const [installing, setInstalling] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const install = async () => {
    setInstalling(true);
    setFailure(null);
    try {
      await installUpdate();
    } catch (err) {
      logger.error("Couldn't install the update", { error: err });
      setFailure(typeof err === "string" ? err : "The update couldn't be installed. Try again.");
    } finally {
      setInstalling(false);
    }
  };

  return { install, installing, failure };
}
