import { Loader2 } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { AlertListRow } from "@/components/alerts/alert-row";
import { useLoadedNames } from "@/components/builder/loaded-names";
import { useWorkflows } from "@/engine/hooks/use-workflows";
import type { ModuleResourceInstance } from "@/engine/types";
import { useBuilderCatalog } from "@/hooks/use-builder-catalog";
import { useThingNames } from "@/hooks/use-thing-names";
import { useWorkflowCatalog } from "@/hooks/use-workflow-catalog";
import { alertRow } from "@/lib/builder/alert-list";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { type ListedAlert, savedAlerts } from "@/lib/builder/saved-alerts";
import { resourceActions } from "@/lib/resource-actions";
import { resourceAlerts } from "@/lib/resource-alerts";
import { resourceName } from "@/lib/resource-instance";
import { resourceTriggers } from "@/lib/resource-triggers";
import type { TriggerPreset } from "@/lib/workflow-presets";

interface ResourceAlertRowsProps {
  kind: string;
  instance: ModuleResourceInstance;
  /** What a trigger of the kind shows about this instance; see ResourceKindPage. */
  triggerDetail?: (preset: TriggerPreset) => ReactNode;
}

/**
 * The alerts one instance is part of, as rows like the Alerts page's: what changes it, and what it
 * sets off. Each opens in the builder. A kind no action or trigger refers to shows neither.
 */
export function ResourceAlertRows({ kind, instance, triggerDetail }: ResourceAlertRowsProps) {
  const catalog = useBuilderCatalog();
  const workflows = useWorkflows();
  const { triggerPresets, actionPresets, loading } = useWorkflowCatalog();
  const actions = useMemo(() => resourceActions(actionPresets, kind), [actionPresets, kind]);
  const triggers = useMemo(() => resourceTriggers(triggerPresets, kind), [triggerPresets, kind]);
  const { startedBy, changing } = useMemo(
    () =>
      workflows && catalog
        ? resourceAlerts(savedAlerts(workflows, catalog).alerts, actions, instance.canonicalId)
        : { startedBy: [], changing: [] },
    [workflows, catalog, actions, instance.canonicalId]
  );

  if (loading || catalog === null || workflows === undefined) {
    return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  }
  const label = resourceName(instance);
  return (
    <>
      {actions.length > 0 && (
        <Rows
          title={`What changes ${label}`}
          empty="Nothing changes it yet."
          alerts={changing}
          catalog={catalog}
          testId="resource-changed-by"
        />
      )}
      {triggers.length > 0 && (
        <Rows
          title={`What ${label} sets off`}
          empty="It doesn't set anything off yet."
          alerts={startedBy}
          catalog={catalog}
          testId="resource-sets-off"
        >
          {triggerDetail && triggers.map(({ preset }) => <div key={preset.id}>{triggerDetail(preset)}</div>)}
        </Rows>
      )}
    </>
  );
}

interface RowsProps {
  title: string;
  empty: string;
  alerts: readonly ListedAlert[];
  catalog: BuilderCatalog;
  testId: string;
  children?: ReactNode;
}

function Rows({ title, empty, alerts, catalog, testId, children }: RowsProps) {
  const trees = useMemo(() => alerts.map(({ tree }) => tree), [alerts]);
  const { loadedFor, loaders } = useLoadedNames(trees, catalog);
  const names = useThingNames();
  return (
    <section className="space-y-3 pt-4" data-testid={testId}>
      {loaders}
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
      {alerts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="-mx-3">
          {alerts.map((alert) => (
            <AlertListRow key={alert.id} row={alertRow(alert, catalog, { ...names, loaded: loadedFor(alert.tree) })} />
          ))}
        </ul>
      )}
    </section>
  );
}
