import type { WorkflowTree } from "@/lib/workflow-tree";
import type { BuilderCatalog } from "./catalog";
import { askedOf, type Cursor, type Session } from "./session";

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

/**
 * `alertId` is null for an alert that was never saved. One of those is kept apart by what it was
 * `openedFrom` and what it began with, so that neither another page nor another choice there brings it up.
 */
export function draftKey(instanceId: string, alertId: string | null, openedFrom?: string, ref?: string): string {
  const unsaved = ["new", openedFrom, ref].filter((part) => part !== undefined).join(".");
  return `${PREFIX}.${instanceId}.${alertId ?? unsaved}`;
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

/** Picks a draft up where it was left, or at its next open question when that place is gone with an app. */
export function resumeSession({ tree, cursor }: Draft, catalog: BuilderCatalog): Session {
  const session: Session = { tree, cursor, past: [] };
  return canAsk(session, catalog) ? session : { ...session, cursor: { at: "next" } };
}

function canAsk(session: Session, catalog: BuilderCatalog): boolean {
  try {
    askedOf(session, catalog);
    return true;
  } catch {
    // It throws for a place that isn't there, which only a cursor kept from an older catalog can name.
    return false;
  }
}
