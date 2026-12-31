import { resolveCatalogTrigger } from "@/lib/workflow-node-label";
import type { BuilderCatalog } from "./catalog";
import type { ListedAlert } from "./saved-alerts";

/**
 * Why an alert won't play by itself, for a person to read; undefined when nothing is wrong.
 * `refused` are the alerts that are on but the engine could not set up. A step nobody offers
 * is no reason: an app's own alerts use steps that are never on offer.
 */
export function whyBroken(
  { id, tree }: ListedAlert,
  catalog: BuilderCatalog,
  refused: ReadonlyMap<string, unknown>
): string | undefined {
  if (!resolveCatalogTrigger(tree.trigger, catalog.rows.triggers)) {
    return "Nothing you have installed sets this off anymore.";
  }
  return refused.has(id) ? "This couldn't be set up, so it won't start by itself." : undefined;
}
