import { bareKind, parseKindRef, WOOFX3_MODULE } from "@shared/resource-kinds";
import { numberSettingsProblem } from "@shared/resource-settings";
import { Boxes, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { ConfigurationForm, type FieldDescriptor, type FieldValues } from "@/components/common/configuration-form";
import { EmptyState } from "@/components/common/empty-state";
import { configFieldRenderers } from "@/components/common/field-renderers";
import { ListDetail } from "@/components/layout/list-detail";
import { LIST_RAIL } from "@/components/layout/sidebar-rail";
import { CreateResourceDialog } from "@/components/modules/create-resource-dialog";
import { ItemSettings } from "@/components/modules/item-settings";
import { GenericResourceDetail } from "@/components/resources/generic-resource-detail";
import { type KindView, kindViewFor } from "@/components/resources/kind-views";
import { ResourceActionEditors } from "@/components/resources/resource-action-editors";
import { ResourceAlertRows } from "@/components/resources/resource-alert-rows";
import { ResourceTriggerEditors } from "@/components/resources/resource-trigger-editors";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useEngineScope } from "@/engine/context";
import {
  useCreateResourceInstanceRequest,
  useDeleteResourceInstanceRequest,
  useRefreshResourceValuesRequest,
  useResourceInstancesOfKind,
  useResourceKind,
  useResourceValues,
  useUpdateResourceInstanceRequest,
} from "@/engine/hooks/use-module-resources";
import type { ModuleResourceInstance } from "@/engine/types";
import { useToast } from "@/hooks/use-toast";
import { TRY_AGAIN } from "@/lib/copy";
import { dynamicLucideIcon } from "@/lib/dynamic-lucide-icon";
import { resourceKindFieldOptionsOwner, withFieldOptionsOwner } from "@/lib/field-options-reference";
import { useLogger } from "@/lib/logger-context";
import { parseConfigFields } from "@/lib/parse-config-fields";
import { resourceName, resourceSettings } from "@/lib/resource-instance";
import { pluralKindName } from "@/lib/resource-kind-route";
import { summarizeResourceValue } from "@/lib/resource-values";
import { subPathSegments } from "@/lib/route-subpath";
import { cn } from "@/lib/utils";
import type { TriggerPreset } from "@/lib/workflow-presets";

export interface ResourceDetailProps {
  instance: ModuleResourceInstance;
  /** The instance's current value; null when it holds nothing yet. */
  value: unknown;
  settings: Record<string, unknown>;
  /** The manifest id of the module providing the kind — whose actions change it. */
  moduleName: string;
  /** Whether the page lists the instance's alerts below the view, so the view needn't say how to add one. */
  hasNewAlerts: boolean;
}

interface ResourceKindPageProps {
  /** The resource kind this page is for, as `module:kind`, e.g. `woofx3:counter`. */
  kind: string;
  /** Where this page is routed; an instance lives at `<basePath>/<its id>`. */
  basePath: string;
  /** Whether this viewer has the new alert screens, which then show what an instance is part of. */
  hasNewAlerts?: boolean;
}

/**
 * The page for one kind of module-provided resource, whichever module declares
 * it: the instances on the left, the chosen one on the right.
 *
 * Everything that is the same for every kind lives here — finding the module
 * that provides it, listing and creating instances with the kind's own settings
 * form, keeping values fresh, the triggers its events offer, showing settings
 * and deleting. What an instance holds and the controls for it come from the
 * kind's view (see `kindViewFor`), or, for a kind the dashboard has none made
 * for, from its declarations alone.
 */
export function ResourceKindPage({ kind, basePath, hasNewAlerts = false }: ResourceKindPageProps) {
  const [location, navigate] = useLocation();
  const { instanceId } = useEngineScope();
  const { toast } = useToast();
  const logger = useLogger();

  const kindDefinition = useResourceKind(kind);
  const instances = useResourceInstancesOfKind(kind);
  const values = useResourceValues();
  const createInstance = useCreateResourceInstanceRequest();
  const updateInstance = useUpdateResourceInstanceRequest();
  const deleteInstance = useDeleteResourceInstanceRequest();
  const refreshValues = useRefreshResourceValuesRequest();

  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ModuleResourceInstance | null>(null);

  // Values change through webhooks once the page is open; this fills in any
  // written before it was, or while a webhook went missing.
  useEffect(() => {
    if (!instanceId) {
      return;
    }
    refreshValues(kind).catch(() => {
      // The mirror still shows the last known values; the next change updates it.
    });
  }, [instanceId, kind, refreshValues]);

  const sorted = useMemo(
    () => [...(instances ?? [])].sort((a, b) => resourceName(a).localeCompare(resourceName(b))),
    [instances]
  );
  // The one segment below this kind's route names the instance on show, if any.
  const selectedId = subPathSegments(location, basePath)[0] ?? "";
  const selected = sorted.find((row) => row.resourceInstanceId === selectedId);
  const kindName = bareKind(kind);
  const noun = kindDefinition?.name.toLowerCase() ?? kindName;
  const view = kindViewFor(kind) ?? declaredKindView(kind, kindDefinition?.summaryPath);
  const title = pluralKindName(capitalize(kindDefinition?.name || kindName));
  const icon = kindDefinition?.icon ? dynamicLucideIcon(kindDefinition.icon) : (view.icon ?? Boxes);
  const description =
    view.description?.(hasNewAlerts ? "an alert" : "any workflow") ?? kindDefinition?.description ?? "";

  const detailProps = (row: ModuleResourceInstance): ResourceDetailProps => ({
    instance: row,
    value: values?.[row.canonicalId] ?? null,
    settings: resourceSettings(row),
    moduleName: kindDefinition?.moduleName ?? row.moduleName,
    hasNewAlerts,
  });

  const triggerDetail =
    selected && view.triggerDetail
      ? (preset: TriggerPreset) => view.triggerDetail?.(preset, detailProps(selected))
      : undefined;

  if (!instanceId || kindDefinition === undefined || instances === undefined) {
    return (
      <div className="p-6 lg:p-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const itemSettings = view.itemSettings && <ItemSettings home={view.itemSettings} className="p-3" />;

  if (kindDefinition === null) {
    return (
      <div className="p-6 lg:p-8 max-w-[900px]">
        <EmptyState
          icon={icon}
          title={`${title} aren't available yet`}
          description={
            parseKindRef(kind)?.module === WOOFX3_MODULE
              ? `${capitalize(kindName)}s aren't available yet. Update your setup to get them.`
              : "That page doesn't exist."
          }
        />
        {itemSettings}
      </div>
    );
  }

  return (
    <>
      <ListDetail
        hasSelection={selectedId !== ""}
        back={{ href: basePath, label: title }}
        list={
          <nav className={LIST_RAIL} aria-label={title}>
            <div className="flex items-center justify-between gap-2 border-b p-3">
              <span className="text-sm font-semibold">{title}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCreating(true)}
                data-testid={`button-new-${kindName}`}
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                New
              </Button>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2 space-y-0.5">
                {sorted.length === 0 ? (
                  <p className="px-2 py-4 text-xs text-muted-foreground">No {noun}s yet.</p>
                ) : (
                  sorted.map((row) => {
                    const isActive = row.resourceInstanceId === selectedId;
                    return (
                      <Link key={row.canonicalId} href={`${basePath}/${encodeURIComponent(row.resourceInstanceId)}`}>
                        <span
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-[15px] cursor-pointer hover:bg-accent",
                            isActive && "bg-accent font-medium"
                          )}
                          aria-current={isActive ? "page" : undefined}
                          data-testid={`resource-${row.resourceInstanceId}`}
                        >
                          <span className="truncate">{resourceName(row)}</span>
                          <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                            {view.railValue(detailProps(row))}
                          </span>
                        </span>
                      </Link>
                    );
                  })
                )}
              </div>
            </ScrollArea>
            {itemSettings}
          </nav>
        }
        detail={
          <div className="flex-1 overflow-auto">
            <div className="p-6 lg:p-8 max-w-[900px] space-y-6">
              {!selected ? (
                sorted.length === 0 ? (
                  <EmptyState
                    icon={icon}
                    title={`No ${noun}s yet`}
                    description={description}
                    action={{ label: `New ${noun}`, onClick: () => setCreating(true) }}
                  />
                ) : (
                  <EmptyState
                    icon={icon}
                    title={selectedId ? `That ${noun} doesn't exist` : `Choose a ${noun}`}
                    description={selectedId ? `It may have been deleted.` : description}
                  />
                )
              ) : (
                <>
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h1 className="text-2xl font-semibold tracking-tight truncate">{resourceName(selected)}</h1>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive shrink-0"
                      onClick={() => setDeleteTarget(selected)}
                      aria-label={`Delete ${resourceName(selected)}`}
                      data-testid={`button-delete-${kindName}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  {view.detail(detailProps(selected))}

                  {hasNewAlerts ? (
                    <ResourceAlertRows kind={kind} instance={selected} triggerDetail={triggerDetail} />
                  ) : (
                    <>
                      <ResourceActionEditors key={selected.canonicalId} kind={kind} instance={selected} />
                      <ResourceTriggerEditors kind={kind} instance={selected} triggerDetail={triggerDetail} />
                    </>
                  )}

                  <SettingsCard
                    instance={selected}
                    moduleId={kindDefinition.moduleName}
                    schema={kindDefinition.schema}
                    settings={resourceSettings(selected)}
                    onSave={async (displayName, settings) => {
                      try {
                        await updateInstance({
                          canonicalId: selected.canonicalId,
                          displayName,
                          settings,
                        });
                      } catch (err) {
                        logger.error("Request failed", { error: err });
                        toast({
                          title: "Couldn't save those settings",
                          description: TRY_AGAIN,
                          variant: "destructive",
                        });
                      }
                    }}
                  />
                </>
              )}
            </div>
          </div>
        }
      />

      {creating && (
        <CreateResourceDialog
          moduleId={kindDefinition.moduleName}
          kind={{ kind: kindDefinition.kind, name: kindDefinition.name, schema: kindDefinition.schema }}
          onClose={() => setCreating(false)}
          onCreate={async (resourceInstanceId, displayName, settings) => {
            await createInstance({
              moduleName: kindDefinition.moduleName,
              kind: kindDefinition.kind,
              resourceInstanceId,
              displayName,
              settings,
            });
            navigate(`${basePath}/${encodeURIComponent(resourceInstanceId)}`);
          }}
        />
      )}

      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget ? resourceName(deleteTarget) : noun}?</AlertDialogTitle>
            <AlertDialogDescription>
              This can't be undone. {hasNewAlerts ? "Alerts" : "Workflows"} and commands that use it will stop working.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                if (!deleteTarget) {
                  return;
                }
                try {
                  await deleteInstance(deleteTarget.canonicalId);
                  navigate(basePath);
                } catch (err) {
                  logger.error("Request failed", { error: err });
                  toast({
                    title: `Couldn't delete ${resourceName(deleteTarget)}`,
                    description: TRY_AGAIN,
                    variant: "destructive",
                  });
                } finally {
                  setDeleteTarget(null);
                }
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/**
 * An instance's name and settings: what it was created with, and what it can be
 * changed to. Identity is not here, because it never changes — everything
 * referencing the instance holds it.
 *
 * Editing opens a draft, so a half-typed name is never saved, and the card
 * follows the stored values again as soon as it closes.
 */
function SettingsCard({
  instance,
  moduleId,
  schema,
  settings,
  onSave,
}: {
  instance: ModuleResourceInstance;
  /** Manifest-local id of the module that declares the instance's kind. */
  moduleId: string;
  schema: unknown[];
  settings: Record<string, unknown>;
  onSave: (displayName: string, settings: Record<string, unknown>) => Promise<void>;
}) {
  const fields = useMemo(
    () => withFieldOptionsOwner(parseConfigFields(schema), resourceKindFieldOptionsOwner(moduleId, instance.kind)),
    [schema, moduleId, instance.kind]
  );
  const [draft, setDraft] = useState<{ displayName: string; settings: FieldValues } | null>(null);
  const [saving, setSaving] = useState(false);
  const settingsProblem = draft === null ? null : numberSettingsProblem(schema, draft.settings);

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Settings</h2>
        {draft === null ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDraft({ displayName: resourceName(instance), settings: { ...settings } })}
            data-testid="button-edit-settings"
          >
            <Pencil className="h-3.5 w-3.5 mr-1.5" />
            Edit
          </Button>
        ) : (
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" disabled={saving} onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={saving || draft.displayName.trim() === "" || settingsProblem !== null}
              onClick={async () => {
                setSaving(true);
                try {
                  await onSave(draft.displayName.trim(), draft.settings as Record<string, unknown>);
                  setDraft(null);
                } finally {
                  setSaving(false);
                }
              }}
              data-testid="button-save-settings"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
              Save
            </Button>
          </div>
        )}
      </div>

      {draft === null ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <div className="contents">
            <dt className="text-muted-foreground">Name</dt>
            <dd>{resourceName(instance)}</dd>
          </div>
          {fields.map((field) => {
            const raw = settings[field.id] ?? field.defaultValue;
            const option = field.options?.find((candidate) => candidate.value === String(raw));
            return (
              <div key={field.id} className="contents">
                <dt className="text-muted-foreground">{field.label}</dt>
                <dd className="min-w-0 break-words">{option?.label ?? settingText(field, raw)}</dd>
              </div>
            );
          })}
        </dl>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="resource-display-name">Name</Label>
            <Input
              id="resource-display-name"
              value={draft.displayName}
              onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
              data-testid="input-resource-display-name"
            />
          </div>
          {fields.length > 0 && (
            <ConfigurationForm
              fields={fields as unknown as FieldDescriptor[]}
              values={draft.settings}
              onChange={(values) => setDraft({ ...draft, settings: values })}
              customRenderers={configFieldRenderers}
            />
          )}
          {settingsProblem !== null && (
            <p className="text-xs text-destructive" data-testid="text-resource-settings-problem">
              {settingsProblem}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

/** The view of a kind the dashboard has none made for, built from its declarations alone. */
function declaredKindView(kind: string, summaryPath: string | undefined): KindView {
  return {
    railValue: (props) => summarizeResourceValue(props.value, summaryPath),
    detail: (props) => <GenericResourceDetail {...props} qualifiedKind={kind} />,
  };
}

/**
 * A setting's value as read in the card. A list shows its rows, one per line,
 * each as its fields' values: a wheel's entries, a counter's goals.
 */
export function settingText(field: { itemFields?: { id: string }[] }, raw: unknown): ReactNode {
  if (raw === undefined || raw === null || raw === "") {
    return "—";
  }
  const rows = field.itemFields ? listRows(raw) : null;
  if (rows === null) {
    return String(raw);
  }
  if (rows.length === 0) {
    return "—";
  }
  const itemFields = field.itemFields ?? [];
  return (
    <ul className="space-y-0.5">
      {rows.map((row, index) => (
        // Rows may repeat, so their place is part of what tells them apart.
        // biome-ignore lint/suspicious/noArrayIndexKey: list rows have no ids
        <li key={index}>
          {itemFields
            .map((item) => row[item.id])
            .filter((value) => value !== undefined && value !== null && value !== "")
            .map(String)
            .join(" · ") || "—"}
        </li>
      ))}
    </ul>
  );
}

/** A list setting's rows, whether stored as an array or as its JSON text; null when it is neither. */
function listRows(raw: unknown): Record<string, unknown>[] | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(value)) {
    return null;
  }
  return value.filter((row): row is Record<string, unknown> => row !== null && typeof row === "object");
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
