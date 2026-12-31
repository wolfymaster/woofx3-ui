import type { CategoryContract, ShelfId } from "@woofx3/placement";
import type { WorkflowCatalogAction, WorkflowCatalogTrigger } from "@/engine/types";

/** Catalog rows of a made-up app, for tests: only what a test is about has to be written out. */

const BLANK = {
  description: "",
  category: undefined,
  color: "",
  icon: "Circle",
  configFields: undefined,
  sentence: undefined,
  projectionKey: undefined,
  taxonomy: undefined,
  moduleId: undefined,
  moduleName: "acme",
  moduleLabel: "Acme",
  resourceKind: undefined,
  internal: undefined,
  lookup: undefined,
  alsoOutsideApp: undefined,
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

/** A layout with nothing in it that the real one has, except the categories entries name. */
export const OTHER_CONTRACT: CategoryContract = {
  limits: { firstQuestion: 4, question: 8 },
  groups: ["x", "y"].map((id) => ({ id, label: id.toUpperCase(), icon: "circle" })),
  fallback: "y",
  shelves: (["trigger", "action", "lookup"] as const).flatMap((kind) =>
    ([["x"], "resourceKind", "module"] as const).map((holds) => ({
      id: `${kind} ${holds}` as ShelfId,
      kind,
      holds,
      label: `All ${holds}`,
      phrase: "it happens",
      icon: "circle",
    }))
  ),
  categories: [
    { id: "follow.received", kinds: ["trigger"], description: "", group: "x" },
    { id: "stream", kinds: ["trigger"], description: "", group: "y" },
  ],
};
