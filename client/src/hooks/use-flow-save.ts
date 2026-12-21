import { useCallback, useEffect, useMemo, useState } from "react";
import type { CatalogActionRow } from "@/hooks/use-workflow-catalog";
import type { FlowSavePhase } from "@/lib/flow-save";
import { missingSettingsProblem } from "@/lib/step-summary";
import { storedExpressionProblem } from "@/lib/variable-display";
import type { StepNode, WorkflowTree } from "@/lib/workflow-tree";

const NO_ACTIONS: CatalogActionRow[] = [];

/** The surface's save refused the edit and put what is stored in its place, so there is nothing left to save. */
export const FLOW_REPLACED = "replaced";

export interface FlowSave {
  changed: boolean;
  phase: FlowSavePhase;
  problem: string | null;
  notSavedYet: string | null;
  /** Why these steps can't be saved: an expression that can't work, or a required setting left empty. */
  check: (steps: StepNode[]) => string | null;
  /** Saves `next` with the surface's own save, refusing steps that fail `check`. */
  commit: (next: WorkflowTree) => Promise<boolean>;
  /** Records `tree` as what is stored, for a copy that came back from the engine. */
  markSaved: (tree: WorkflowTree) => void;
}

/**
 * Whether a flow that saves itself has changes, by comparing it with what was last saved.
 * The comparison rather than an edit flag means undoing an edit by hand reads as no change.
 */
export function useFlowSave(
  tree: WorkflowTree | null,
  save: (next: WorkflowTree) => Promise<boolean | typeof FLOW_REPLACED>,
  notSavedYet: string | null = null,
  catalogActions: CatalogActionRow[] = NO_ACTIONS
): FlowSave {
  const [savedJson, setSavedJson] = useState(() => (tree === null ? null : JSON.stringify(tree)));
  const [phase, setPhase] = useState<FlowSavePhase>("idle");

  const changed = tree !== null && savedJson !== null && JSON.stringify(tree) !== savedJson;
  const check = useCallback(
    (steps: StepNode[]) => storedExpressionProblem(steps) ?? missingSettingsProblem(steps, catalogActions),
    [catalogActions]
  );
  const problem = useMemo(() => (tree === null ? null : check(tree.steps)), [tree, check]);

  useEffect(() => {
    if (!changed) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const commit = useCallback(
    async (next: WorkflowTree): Promise<boolean> => {
      if (check(next.steps) !== null) {
        return false;
      }
      setPhase("saving");
      const outcome = await save(next);
      if (outcome === FLOW_REPLACED) {
        return false;
      }
      setPhase(outcome ? "idle" : "failed");
      if (outcome) {
        setSavedJson(JSON.stringify(next));
      }
      return outcome;
    },
    [save, check]
  );

  const markSaved = useCallback((stored: WorkflowTree) => {
    setSavedJson(JSON.stringify(stored));
    setPhase("idle");
  }, []);

  return { changed, phase, problem, notSavedYet, check, commit, markSaved };
}
