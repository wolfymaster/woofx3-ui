import { useCallback, useEffect, useState } from "react";
import { systemClock } from "@/lib/engine-session/system";

/** How long "Copied" stays on a copy button. */
const COPIED_NOTICE_MS = 2000;

export interface Copy {
  /** The last copy succeeded, for a moment. */
  copied: boolean;
  /** Why the last copy failed, until one succeeds. */
  failure: string | null;
  copy: (text: string) => void;
}

/** Copies `text`, and says so for a moment. */
export function useCopy(): Copy {
  const [copied, setCopied] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) {
      return;
    }
    return systemClock.schedule(COPIED_NOTICE_MS, () => setCopied(false));
  }, [copied]);
  const copy = useCallback((text: string) => {
    navigator.clipboard.writeText(text).then(
      () => {
        setFailure(null);
        setCopied(true);
      },
      (reason: unknown) => setFailure(reason instanceof Error ? reason.message : String(reason))
    );
  }, []);
  return { copied, failure, copy };
}
