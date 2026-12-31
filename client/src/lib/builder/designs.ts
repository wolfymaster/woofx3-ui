import { readyMadeAlerts } from "@shared/default-seed";
import { fillTokens, textTokens } from "@shared/starter-packs";
import type { AlertComposition } from "@/engine/types";
import { readAlertComposition } from "@/lib/alert-layout";
import { inlineCopyOfLibraryAlert, inlineCopyOfStepAlert } from "@/lib/alert-library";
import { expressionReferences } from "@/lib/expression-text";
import { resolveCatalogTrigger } from "@/lib/workflow-node-label";
import type { StepNode, WorkflowTree } from "@/lib/workflow-tree";
import type { VariableOption } from "@/lib/workflow-variables";
import type { SavedAlert } from "./alert-list";
import type { BuilderCatalog } from "./catalog";
import { type Detail, detailsBefore, inWords, usesLostDetail } from "./scope";
import { actionFields } from "./tree-reading";

/** Something an alert can start out looking like. */
export interface Design {
  id: string;
  name: string;
  /** What the step stores when it is picked: a copy, tied to nothing. */
  layout: unknown;
  /** Details the design shows that this alert has nothing for. */
  unfilled: readonly string[];
}

/** The step a design is for. */
export interface DesignFor {
  tree: WorkflowTree;
  stepId: string;
  catalog: BuilderCatalog;
}

/** Designs whose text says what starts this alert, in the words its module gives the event. */
export function readyMadeDesigns({ tree, catalog }: DesignFor, imagesBaseUrl: string | null): Design[] {
  const row = resolveCatalogTrigger(tree.trigger, catalog.rows.triggers);
  const summary = row?.summary ?? row?.name ?? "";
  const refs = Object.fromEntries(textTokens(summary).map((path) => [path, `\${trigger.data.${path}}`]));
  return readyMadeAlerts(tree.trigger.event, fillTokens(summary, refs), imagesBaseUrl).map((design) => ({
    ...design,
    unfilled: [],
  }));
}

export function libraryDesigns(alerts: readonly AlertComposition[], { tree, stepId, catalog }: DesignFor): Design[] {
  const variables = designVariables(detailsBefore(tree, stepId, catalog));
  return alerts.map((alert) => {
    const { doc, unfilled } = inlineCopyOfLibraryAlert(alert, variables);
    return { id: alert.engineCompositionId, name: alert.name, layout: doc, unfilled };
  });
}

/** What the streamer's other alerts look like, each look once. */
export function designsInUse(alerts: readonly SavedAlert[], { tree, stepId, catalog }: DesignFor): Design[] {
  const variables = designVariables(detailsBefore(tree, stepId, catalog));
  const seen = new Set<string>();
  return alerts.flatMap((alert) =>
    looksOf(alert.tree.steps, catalog).flatMap(({ step, fieldId, look }) => {
      const written = JSON.stringify(look);
      if (seen.has(written)) {
        return [];
      }
      seen.add(written);
      const copy = usesLostDetail(look, tree, stepId, catalog)
        ? inlineCopyOfStepAlert(
            readAlertComposition(look, (widget) => widget),
            designVariables(detailsBefore(alert.tree, step.id, catalog)),
            variables
          )
        : { doc: look, unfilled: [] };
      return [
        {
          id: `${alert.id} ${step.id} ${fieldId}`,
          name: String(alert.tree.workflow?.name || "Unnamed alert"),
          layout: copy.doc,
          unfilled: copy.unfilled,
        },
      ];
    })
  );
}

function looksOf(
  steps: readonly StepNode[],
  catalog: BuilderCatalog
): { step: StepNode; fieldId: string; look: unknown }[] {
  return steps.flatMap((step) => {
    if (step.type === "condition") {
      return [...looksOf(step.thenBranch, catalog), ...looksOf(step.elseBranch, catalog)];
    }
    if (step.type !== "action") {
      return [];
    }
    return actionFields(step, catalog)
      .filter((field) => field.type === "layout" && step.parameters[field.id] !== undefined)
      .map((field) => ({ step, fieldId: field.id, look: step.parameters[field.id] }));
  });
}

export function designVariables(details: readonly Detail[]): VariableOption[] {
  return details.map(({ ref, label, group, kind }) => ({ value: ref, label, group, type: kind }));
}

/** A look to show rather than to store: what comes from the event is written by name, "{their name} followed". */
export function lookInWords(look: unknown, details: readonly Detail[]): unknown {
  if (typeof look === "string") {
    return String(inWords(look, details)).replace(/\$\{([^{}]+)\}/g, (whole, expression) => {
      // Something worked out has no name of its own, so it goes by the last thing it reads.
      const path = expressionReferences(expression).at(-1);
      return path === undefined || expression.includes("_asset_url:") ? whole : `{${path.split(".").at(-1)}}`;
    });
  }
  if (Array.isArray(look)) {
    return look.map((entry) => lookInWords(entry, details));
  }
  return typeof look === "object" && look !== null
    ? Object.fromEntries(Object.entries(look).map(([key, entry]) => [key, lookInWords(entry, details)]))
    : look;
}
