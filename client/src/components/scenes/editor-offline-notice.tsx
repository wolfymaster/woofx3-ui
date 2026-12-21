import type { ConnState } from "@woofx3/api/scene-editor/client";
import { WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EDITOR_OFFLINE_NOTICE_DELAY_MS, isEditorUnreachable } from "@/lib/editor-connection";

interface EditorOfflineNoticeProps {
  conn: ConnState | null;
  /** What is being edited, "scene" or "alert". */
  noun: string;
}

/**
 * A banner for an editor whose socket to the woofx3 is not connected. The
 * session keeps retrying by itself; "Try again" reloads the page for a fresh
 * start. It appears only after the editor has stayed unconnected for a moment.
 */
export function EditorOfflineNotice({ conn, noun }: EditorOfflineNoticeProps) {
  const unreachable = isEditorUnreachable(conn);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!unreachable) {
      setWaited(false);
      return;
    }
    const timer = setTimeout(() => setWaited(true), EDITOR_OFFLINE_NOTICE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [unreachable]);
  if (!unreachable || !waited) {
    return null;
  }
  return (
    <Alert
      variant="destructive"
      className="shrink-0 rounded-none border-x-0 border-t-0"
      data-testid="notice-editor-offline"
    >
      <WifiOff className="h-4 w-4" />
      <AlertTitle>Can't reach your woofx3</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-3">
        <span>Changes to this {noun} can't be made or saved until it reconnects. We keep trying.</span>
        <Button variant="outline" size="sm" onClick={() => window.location.reload()} data-testid="button-editor-retry">
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  );
}
