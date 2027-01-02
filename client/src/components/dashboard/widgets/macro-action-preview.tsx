import { useMemo } from "react";
import { GistLine } from "@/components/alerts/alert-row";
import { useLoadedNames } from "@/components/builder/loaded-names";
import { Button } from "@/components/ui/button";
import { useWorkflows } from "@/engine/hooks/use-workflows";
import { useBuilderCatalog } from "@/hooks/use-builder-catalog";
import { useThingNames } from "@/hooks/use-thing-names";
import { alertRow } from "@/lib/builder/alert-list";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { savedAlerts } from "@/lib/builder/saved-alerts";
import { macroActionTree, withButtonStart } from "@/lib/macro-action";
import type { MacroActionStep } from "@/lib/macro-pad";
import type { WorkflowTree } from "@/lib/workflow-tree";

/** What the button does, shown as the Alerts page shows an alert, and the way to the builder that makes it. */
export function MacroActionPreview({ step, onOpen }: { step: MacroActionStep | null; onOpen: () => void }) {
  const installed = useBuilderCatalog();
  const catalog = useMemo(() => installed && withButtonStart(installed), [installed]);
  const tree = useMemo(() => macroActionTree(step), [step]);
  if (step === null) {
    return (
      <Button variant="outline" className="w-full" onClick={onOpen} data-testid="button-make-action">
        Choose what it does
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-3 rounded-lg border px-3 py-3" data-testid="macro-action-preview">
      <div className="min-w-0 flex-1">{catalog && <Preview tree={tree} catalog={catalog} />}</div>
      <Button variant="outline" size="sm" onClick={onOpen} data-testid="button-change-action">
        Change
      </Button>
    </div>
  );
}

/** The alert a button plays. Nothing for one the builder can't show in words: its name is in the list above. */
export function MacroAlertPreview({ engineWorkflowId }: { engineWorkflowId: string }) {
  const catalog = useBuilderCatalog();
  const workflows = useWorkflows();
  const alert = useMemo(() => {
    const row = workflows?.find((workflow) => workflow.engineWorkflowId === engineWorkflowId);
    return catalog && row && savedAlerts([row], catalog).alerts[0];
  }, [workflows, catalog, engineWorkflowId]);
  return alert && catalog ? (
    <div className="rounded-lg border px-3 py-3" data-testid="macro-alert-preview">
      <Preview tree={alert.tree} catalog={catalog} />
    </div>
  ) : null;
}

function Preview({ tree, catalog }: { tree: WorkflowTree; catalog: BuilderCatalog }) {
  const trees = useMemo(() => [tree], [tree]);
  const { loadedFor, loaders } = useLoadedNames(trees, catalog);
  const names = useThingNames(loadedFor(tree));
  const { trigger, narrowedTo, gist } = alertRow({ id: "", tree }, catalog, names);
  return (
    <div className="grid items-center gap-x-6 gap-y-1.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {loaders}
      <div className="min-w-0">
        <span className="block font-medium leading-snug">{trigger}</span>
        {narrowedTo && <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{narrowedTo}</span>}
      </div>
      <GistLine gist={gist} />
    </div>
  );
}
