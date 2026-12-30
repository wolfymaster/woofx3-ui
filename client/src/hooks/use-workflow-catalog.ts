import { BUILTIN_MODULE_LABEL } from "@shared/module-labels";
import { useMemo } from "react";
import { useEngineScope } from "@/engine/context";
import { useRawWorkflowCatalog } from "@/engine/hooks/use-workflows";
import { fieldOptionsOwnerFromCanonicalId, withFieldOptionsOwner } from "@/lib/field-options-reference";
import { parseConfigFields, parseDataShapeFields, withModuleName } from "@/lib/parse-config-fields";
import { resolveLucideIcon } from "@/lib/resolve-lucide-icon";
import type { ActionPreset, TriggerConfig, TriggerPreset } from "@/lib/workflow-presets";

/** A capability row from the engine. */
export type CatalogTriggerRow = {
  id: string;
  canonicalRef?: string;
  name: string;
  description: string;
  category: string;
  color: string;
  icon: string;
  event?: string;
  configFields?: unknown;
  /** DataShapeField[] naming what `trigger.data` carries when this trigger fires. */
  emits?: unknown;
  /** The module's condition sentence template; see TriggerPreset.sentence. */
  sentence?: string;
  /** How a fired event reads in the alert feed; see TriggerPreset.summary. */
  summary?: string;
  summaryDetails?: string[];
  /** Engine classification, e.g. ["platform.twitch"] — groups entries by source. */
  taxonomy?: string[];
  /** See TriggerPreset.transport. */
  transport?: string;
  /** See TriggerPreset.builtIn. */
  builtIn?: boolean;
  moduleId?: string;
  moduleName?: string;
  /** The owning module's display name; see CatalogActionRow.moduleLabel. */
  moduleLabel?: string;
};

export type CatalogActionRow = {
  id: string;
  canonicalRef?: string;
  handlerType?: string;
  functionCall?: string;
  name: string;
  description: string;
  category: string;
  color: string;
  icon: string;
  configFields?: unknown;
  /** DataShapeField[] naming what this action's function hands back (e.g. {next, previous}). */
  returns?: unknown;
  /** The module's template for a configured step; see ActionPreset.sentence. */
  sentence?: string;
  /** See CatalogTriggerRow.taxonomy. */
  taxonomy?: string[];
  moduleId?: string;
  moduleName?: string;
  /** The owning module's display name, e.g. "Counter"; `moduleName` is its engine-facing key. */
  moduleLabel?: string;
};

/** Normalise one catalog row into a preset. */
export function toTriggerPreset(row: CatalogTriggerRow): TriggerPreset {
  const icon = resolveLucideIcon(row.icon || "CircleHelp");
  const fields = withFieldOptionsOwner(
    withModuleName(parseConfigFields(row.configFields), row.moduleName),
    fieldOptionsOwnerFromCanonicalId(row.canonicalRef)
  );
  const config: TriggerConfig | undefined = fields.length > 0 ? { fields } : undefined;
  return {
    id: row.id,
    canonicalRef: row.canonicalRef,
    name: row.name,
    description: row.description,
    icon,
    category: row.category,
    color: row.color,
    event: row.event,
    taxonomy: row.taxonomy,
    config,
    emits: parseDataShapeFields(row.emits),
    sentence: typeof row.sentence === "string" && row.sentence.trim() !== "" ? row.sentence : undefined,
    summary: row.summary?.trim() || undefined,
    summaryDetails: row.summaryDetails?.length ? row.summaryDetails : undefined,
    transport: row.transport,
    builtIn: row.builtIn,
    source: row.moduleLabel,
  };
}

/** The action half of the catalog adapter; see `toTriggerPreset`. */
export function toActionPreset(row: CatalogActionRow): ActionPreset {
  const icon = resolveLucideIcon(row.icon || "CircleHelp");
  const fields = withFieldOptionsOwner(
    withModuleName(parseConfigFields(row.configFields), row.moduleName),
    fieldOptionsOwnerFromCanonicalId(row.canonicalRef)
  );
  const outputs = parseDataShapeFields(row.returns);
  const handlerType = row.handlerType?.trim() || (row.functionCall?.trim() ? "function" : undefined);
  return {
    id: row.id,
    canonicalRef: row.canonicalRef,
    handlerType,
    functionCall: row.functionCall?.trim() || undefined,
    name: row.name,
    description: row.description,
    icon,
    category: row.category,
    color: row.color,
    source: row.moduleLabel ?? BUILTIN_MODULE_LABEL,
    taxonomy: row.taxonomy,
    sentence: typeof row.sentence === "string" && row.sentence.trim() !== "" ? row.sentence : undefined,
    config:
      fields.length > 0 || outputs.length > 0
        ? { fields, outputs: outputs.length > 0 ? outputs : undefined }
        : undefined,
  };
}

/**
 * Triggers with the engine's own last. A module's trigger can share its event with one of
 * them, and whatever looks a trigger up by event takes the first: the module's is the more
 * specific of the two.
 */
export function builtInLast(triggers: readonly CatalogTriggerRow[]): CatalogTriggerRow[] {
  return [...triggers].sort((a, b) => Number(a.builtIn === true) - Number(b.builtIn === true));
}

/** Reads the catalog and memoises its normalisation. */
export function useWorkflowCatalog() {
  const { instanceId, isInstanceLoading } = useEngineScope();
  const raw = useRawWorkflowCatalog();

  const triggers = useMemo(() => builtInLast((raw?.triggers ?? []) as CatalogTriggerRow[]), [raw?.triggers]);
  const actions = (raw?.actions ?? []) as CatalogActionRow[];

  const triggerPresets = useMemo(() => triggers.map(toTriggerPreset), [triggers]);
  const actionPresets = useMemo(() => actions.map(toActionPreset), [actions]);

  return {
    triggerPresets,
    actionPresets,
    catalogTriggers: triggers,
    catalogActions: actions,
    loading: isInstanceLoading || (instanceId !== null && raw === undefined),
  };
}
