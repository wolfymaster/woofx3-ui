import { useCallback, useState } from "react";
import { DebugOverlay } from "./DebugOverlay";
import { useEscapeSequence } from "./use-escape-sequence";

/** Opens the developer overlay when Escape is pressed seven times in a row, wherever the app is. */
export function DebugOverlayHost() {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  useEscapeSequence(show);
  return open ? <DebugOverlay onClose={hide} /> : null;
}
