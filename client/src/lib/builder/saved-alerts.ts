import { unescapeDollarKeys } from "@shared/dollar-keys";
import type { WorkflowDefinition } from "@woofx3/api";
import type { WaitingModule, Workflow } from "@/engine/types";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { isInternal, type SavedAlert } from "./alert-list";
import type { BuilderCatalog } from "./catalog";
import { openSaved } from "./saved";

export interface ListedAlert extends SavedAlert {
  isEnabled: boolean;
  /** The removed apps it needs. Not empty: it is off and cannot be switched on. */
  waitingFor: readonly WaitingModule[];
  /** An installed app added it, so it stays apart from what the person made. */
  isFromApp: boolean;
  /** The alert groups it is in. */
  groupIds: readonly string[];
}

/** One the builder can't show in words, listed by its name so it can still be switched. */
export interface UnreadableAlert {
  id: string;
  name: string;
  reason: string;
  isEnabled: boolean;
}

export interface SavedAlerts {
  alerts: ListedAlert[];
  unreadable: UnreadableAlert[];
  /** What each alert does, for looking up the names it holds only the ids of. */
  trees: WorkflowTree[];
}

/** Everything the engine has saved for a person to see, read for the list. */
export function savedAlerts(rows: readonly Workflow[], catalog: BuilderCatalog): SavedAlerts {
  const alerts: ListedAlert[] = [];
  const unreadable: UnreadableAlert[] = [];
  for (const { engineWorkflowId: id, definition, isEnabled, projectionKey, groupIds, waitingFor } of rows) {
    const stored = unescapeDollarKeys(definition) as WorkflowDefinition;
    // The engine keeps an app's names as "<app id>/<name>", and an app's id is never shown.
    const saved =
      projectionKey === undefined || !stored?.name
        ? stored
        : { ...stored, name: stored.name.slice(stored.name.indexOf("/") + 1) };
    const { trigger } = saved ?? {};
    // One a person made is theirs to switch off, whatever starts it.
    if (projectionKey !== undefined && trigger?.type === "event" && isInternal(trigger, catalog)) {
      continue;
    }
    const opened = openSaved(saved);
    if (opened.editable) {
      alerts.push({ id, tree: opened.tree, isEnabled, isFromApp: projectionKey !== undefined, groupIds, waitingFor });
    } else {
      unreadable.push({ id, name: saved?.name || "Unnamed alert", reason: opened.reason, isEnabled });
    }
  }
  unreadable.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return { alerts, unreadable, trees: alerts.map(({ tree }) => tree) };
}
