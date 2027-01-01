import { Loader2, Plus } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { Link } from "wouter";
import { AlertListRow } from "@/components/alerts/alert-row";
import { useLoadedNames } from "@/components/builder/loaded-names";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkflows } from "@/engine/hooks/use-workflows";
import type { ModuleResourceInstance } from "@/engine/types";
import { useBuilderCatalog } from "@/hooks/use-builder-catalog";
import { useThingNames } from "@/hooks/use-thing-names";
import { useWorkflowCatalog } from "@/hooks/use-workflow-catalog";
import { alertBuilderPath } from "@/lib/alert-editor-route";
import { alertRow } from "@/lib/builder/alert-list";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { type ListedAlert, savedAlerts } from "@/lib/builder/saved-alerts";
import { resourceActions } from "@/lib/resource-actions";
import { beginningAbout, mentions, resourceAlerts } from "@/lib/resource-alerts";
import { resourceName } from "@/lib/resource-instance";
import { resourceTriggers } from "@/lib/resource-triggers";
import type { TriggerPreset } from "@/lib/workflow-presets";

const ALERTS_PATH = "/stream/alerts";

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
  const { startedBy, changing, unreadable } = useMemo(() => {
    if (!workflows || !catalog) {
      return { startedBy: [], changing: [], unreadable: 0 };
    }
    const saved = savedAlerts(workflows, catalog);
    const unread = new Set(saved.unreadable.map(({ id }) => id));
    return {
      ...resourceAlerts(saved.alerts, actions, instance.canonicalId),
      unreadable: workflows.filter(
        ({ engineWorkflowId, definition }) => unread.has(engineWorkflowId) && mentions(definition, instance.canonicalId)
      ).length,
    };
  }, [workflows, catalog, actions, instance.canonicalId]);

  if (loading || catalog === null || workflows === undefined) {
    return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  }
  const label = resourceName(instance);
  // Which of the two lists one belongs in can't be told, so neither is then said to be empty.
  const isComplete = unreadable === 0;
  return (
    <>
      {!isComplete && (
        <p className="pt-4 text-sm text-muted-foreground" data-testid="resource-unreadable">
          {unreadable === 1 ? "1 alert uses" : `${unreadable} alerts use`} {label} but can't be shown here.{" "}
          <Link href={ALERTS_PATH} className="underline underline-offset-4 hover:text-foreground">
            See Alerts
          </Link>
        </p>
      )}
      {actions.length > 0 && (
        <Rows
          title={`What changes ${label}`}
          empty={isComplete ? "Nothing changes it yet." : null}
          alerts={changing}
          addLabel="Add a change"
          choices={actions}
          instance={instance}
          catalog={catalog}
          testId="resource-changed-by"
        />
      )}
      {triggers.length > 0 && (
        <Rows
          title={`What ${label} sets off`}
          empty={isComplete ? "It doesn't set anything off yet." : null}
          alerts={startedBy}
          addLabel="Add something"
          choices={triggers}
          instance={instance}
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
  empty: string | null;
  alerts: readonly ListedAlert[];
  addLabel: string;
  /** What a new alert can begin with. */
  choices: readonly { preset: Pick<TriggerPreset, "name" | "canonicalRef"> }[];
  instance: ModuleResourceInstance;
  catalog: BuilderCatalog;
  testId: string;
  children?: ReactNode;
}

function Rows({ title, empty, alerts, addLabel, choices, instance, catalog, testId, children }: RowsProps) {
  const trees = useMemo(() => alerts.map(({ tree }) => tree), [alerts]);
  const { loadedFor, loaders } = useLoadedNames(trees, catalog);
  const names = useThingNames();
  const offered = choices.flatMap(({ preset: { name, canonicalRef: ref } }) =>
    ref !== undefined && beginningAbout(instance, ref, catalog) ? [{ name, ref }] : []
  );
  return (
    <section className="space-y-3 pt-4" data-testid={testId}>
      {loaders}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 break-words text-lg font-semibold">{title}</h2>
        {offered.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" data-testid={`${testId}-add`}>
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                {addLabel}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
              {offered.map(({ name, ref }) => (
                <DropdownMenuItem key={ref} asChild>
                  <Link href={alertBuilderPath(null, instance.canonicalId, ref)}>{name}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {children}
      {alerts.length === 0 ? (
        empty && <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="-mx-3">
          {alerts.map((alert) => (
            <AlertListRow
              key={alert.id}
              row={alertRow(alert, catalog, { ...names, loaded: loadedFor(alert.tree) })}
              openedFrom={instance.canonicalId}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
