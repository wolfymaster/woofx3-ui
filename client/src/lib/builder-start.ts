import type { WorkflowCatalogTrigger } from "@/engine/types";
import type { BuilderCatalog } from "@/lib/builder/catalog";

type OwnStart = Pick<WorkflowCatalogTrigger, "name" | "sentence" | "emits" | "icon"> & { event: string };

/** What starts something that isn't started by an installed trigger, said as if it were one. */
export function ownStart(start: OwnStart): WorkflowCatalogTrigger {
  return {
    id: start.event,
    description: "",
    color: "",
    builtIn: true,
    moduleName: "",
    moduleLabel: "",
    moduleId: undefined,
    canonicalRef: undefined,
    category: undefined,
    configFields: undefined,
    projectionKey: undefined,
    taxonomy: undefined,
    resourceKind: undefined,
    internal: undefined,
    lookup: undefined,
    alsoOutsideApp: undefined,
    label: undefined,
    allowVariants: undefined,
    summary: undefined,
    summaryDetails: undefined,
    transport: undefined,
    ...start,
  };
}

/** The catalog with that start in it. It is in none of the lists to pick from. */
export function withStart(catalog: BuilderCatalog, start: WorkflowCatalogTrigger): BuilderCatalog {
  return { ...catalog, rows: { ...catalog.rows, triggers: [start, ...catalog.rows.triggers] } };
}
