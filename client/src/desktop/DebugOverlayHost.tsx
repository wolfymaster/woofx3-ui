import { useCallback, useEffect, useState } from "react";
import { useLogger } from "@/lib/logger-context";
import { DebugOverlay } from "./DebugOverlay";
import { onDebugOverlayRequested } from "./host";
import { useEscapeSequence } from "./use-escape-sequence";

/**
 * Opens the developer overlay when Escape is pressed seven times in a row, wherever the app is, or when the host
 * asks for it (the person asked a boot screen for diagnostics).
 */
export function DebugOverlayHost() {
  const logger = useLogger();
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  useEscapeSequence(show);
  useEffect(() => {
    const unlisten = onDebugOverlayRequested(show);
    unlisten.catch((err: unknown) => {
      logger.error("Couldn't listen for the host's requests to open diagnostics", { error: err });
    });
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, [show, logger]);
  return open ? <DebugOverlay onClose={hide} /> : null;
}
