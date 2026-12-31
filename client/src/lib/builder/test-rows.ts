import type { WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";

/** Catalog rows of a made-up app, for tests: only what a test is about has to be written out. */

const BLANK = {
  description: "",
  category: "",
  color: "",
  icon: "Circle",
  configFields: undefined,
  sentence: undefined,
  projectionKey: undefined,
  taxonomy: undefined,
  moduleId: undefined,
  moduleName: "acme",
  moduleLabel: "Acme",
  topic: undefined,
  inCategory: undefined,
  label: undefined,
  builtIn: false,
};

export function triggerRow(id: string, more: Partial<WorkflowCatalogTrigger> = {}): WorkflowCatalogTrigger {
  return {
    ...BLANK,
    id,
    name: id,
    canonicalRef: id,
    event: `acme.${id}`,
    allowVariants: undefined,
    emits: undefined,
    summary: undefined,
    summaryDetails: undefined,
    transport: undefined,
    ...more,
  };
}

export function actionRow(id: string, more: Partial<WorkflowCatalogAction> = {}): WorkflowCatalogAction {
  return {
    ...BLANK,
    id,
    name: id,
    canonicalRef: id,
    handlerType: id,
    functionCall: undefined,
    returns: undefined,
    ...more,
  };
}
