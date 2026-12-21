import type { ConnState } from "@woofx3/api/scene-editor/client";

/** How long an editor must stay unconnected before it says so, so a normal connect never flashes a warning. */
export const EDITOR_OFFLINE_NOTICE_DELAY_MS = 2500;

/**
 * Whether the editor is trying to reach the engine and has not. A session
 * that ended (`gone`, `closed`) is explained elsewhere, and `null` is no
 * client yet.
 */
export function isEditorUnreachable(conn: ConnState | null): boolean {
  return conn === "connecting" || conn === "offline" || conn === "unavailable";
}

/** What a tap on a locked editor says: why nothing happened. `noun` is "scene" or "alert". */
export function blockedEditMessage(conn: ConnState | null, noun: string): string {
  if (isEditorUnreachable(conn)) {
    return `Can't reach your woofx3, so edits can't be made or saved. Reconnecting.`;
  }
  if (conn === "gone") {
    return `This ${noun} was deleted.`;
  }
  if (conn === "closed") {
    return `This ${noun} was closed. Open it again to edit.`;
  }
  return "Still loading. Try again in a moment.";
}
