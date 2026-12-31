import type { WorkflowTree } from "@/lib/workflow-tree";
import type { Cursor, Session } from "./session";

/**
 * Changes that are not saved yet, kept in this browser tab. They survive a refresh, and a
 * visit to another page, without touching the alert that is running.
 */

export interface Draft {
  tree: WorkflowTree;
  cursor: Cursor;
  /** The revision of the saved alert it was made from. */
  revision?: number;
  /** Left on purpose, to come straight back, so returning to it is no surprise. */
  isAway?: true;
}

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const PREFIX = "alert-draft";

/** `alertId` is null for an alert that was never saved. */
export function draftKey(instanceId: string, alertId: string | null): string {
  return `${PREFIX}.${instanceId}.${alertId ?? "new"}`;
}

export function readDraft(storage: DraftStorage, key: string): Draft | null {
  const kept = storage.getItem(key);
  if (kept === null) {
    return null;
  }
  try {
    const draft: unknown = JSON.parse(kept);
    return isDraft(draft) ? draft : null;
  } catch {
    // Not something this page wrote whole, so there is nothing to pick up.
    return null;
  }
}

function isDraft(value: unknown): value is Draft {
  const { tree, cursor } = (value ?? {}) as Partial<Draft>;
  return Array.isArray(tree?.steps) && typeof tree?.trigger?.id === "string" && typeof cursor?.at === "string";
}

/** Throws when the browser has no room for it. */
export function keepDraft(storage: DraftStorage, key: string, draft: Draft): void {
  storage.setItem(key, JSON.stringify(draft));
}

export function resumeSession({ tree, cursor }: Draft): Session {
  return { tree, cursor, past: [] };
}
