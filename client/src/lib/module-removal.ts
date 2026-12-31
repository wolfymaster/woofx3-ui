import type { ModuleRemovalAction, ModuleRemovalItem } from "@woofx3/api";
import type { ModuleRemovalAnswers, ModuleRemovalPlan } from "@/engine/types";

/** What the streamer picked, by `itemKey`; an item not here has its default. */
export type RemovalChoices = ReadonlyMap<string, ModuleRemovalAction>;

/** Ids are unique within a type only. */
export function itemKey(item: Pick<ModuleRemovalItem, "type" | "id">): string {
  return `${item.type}:${item.id}`;
}

/** Nothing of the streamer's goes, or stops, unless they pick it. */
export function defaultAction(item: ModuleRemovalItem): ModuleRemovalAction {
  return item.canKeepWithoutSteps ? "keep_without_steps" : "keep";
}

export function choiceFor(item: ModuleRemovalItem, choices: RemovalChoices): ModuleRemovalAction {
  return choices.get(itemKey(item)) ?? defaultAction(item);
}

function needsModule(item: ModuleRemovalItem): boolean {
  return item.usesTrigger || item.moduleSteps > 0;
}

export function removalOptions(item: ModuleRemovalItem): { action: ModuleRemovalAction; label: string }[] {
  if (item.canKeepWithoutSteps) {
    return [
      { action: "keep_without_steps", label: "Keep without them" },
      { action: "keep", label: "Keep, off" },
      { action: "remove", label: "Remove" },
    ];
  }
  return [
    { action: "keep", label: "Keep" },
    { action: "remove", label: "Remove" },
  ];
}

/** How the item uses the module; "" when it doesn't. */
function usage(item: ModuleRemovalItem, moduleName: string): string {
  if (item.usesTrigger) {
    return `${moduleName} starts it.`;
  }
  if (item.moduleSteps === 0) {
    return "";
  }
  if (item.moduleSteps === item.totalSteps) {
    return item.totalSteps === 1 ? `Its only step uses ${moduleName}.` : `All its steps use ${moduleName}.`;
  }
  return `${item.moduleSteps} of its ${item.totalSteps} steps ${item.moduleSteps === 1 ? "uses" : "use"} ${moduleName}.`;
}

/** What happens to the item under `action`, in the streamer's words. */
export function outcomeText(item: ModuleRemovalItem, action: ModuleRemovalAction, moduleName: string): string {
  if (action === "remove") {
    return "Deleted. You can't undo this.";
  }
  const lostLook = item.moduleWidgets > 0 ? ` Its alert plays without ${moduleName}'s design.` : "";
  if (action === "keep_without_steps") {
    return `${usage(item, moduleName)} The rest keeps working.${lostLook}`;
  }
  if (needsModule(item)) {
    return `${usage(item, moduleName)} Switched off until you reinstall.`;
  }
  return lostLook === "" ? `Stays as it is. It doesn't need ${moduleName}.` : `Stays.${lostLook}`;
}

export function removalAnswers(
  plan: ModuleRemovalPlan,
  choices: RemovalChoices,
  deleteSavedData: boolean
): ModuleRemovalAnswers {
  return {
    decisions: plan.items.map((item) => ({ type: item.type, id: item.id, action: choiceFor(item, choices) })),
    deleteSavedData,
  };
}

/** The line under the window's title. */
export function removalSummary(plan: ModuleRemovalPlan): string {
  const yours = plan.items.length + plan.overlays.length;
  const goes =
    plan.untouched === 0
      ? ""
      : `${plan.untouched} ${plan.untouched === 1 ? "thing it added goes" : "things it added go"} with it.`;
  if (yours === 0) {
    return goes || "Nothing of yours uses it.";
  }
  const asks =
    plan.items.length === 0
      ? `${yours === 1 ? "This one is" : `These ${yours} are`} yours and ${yours === 1 ? "stays" : "stay"}.`
      : `${yours === 1 ? "This one is" : `These ${yours} are`} yours, so you choose.`;
  return goes ? `${goes} ${asks}` : asks;
}

const NAMED_SAVED_THINGS = 3;

/** What the saved-data box would delete; null when the module saved nothing. */
export function savedDataText(plan: ModuleRemovalPlan): string | null {
  if (plan.instances.length === 0) {
    return plan.hasSavedValues ? "its settings and saved values" : null;
  }
  const named = plan.instances.slice(0, NAMED_SAVED_THINGS).map((instance) => instance.name);
  const more = plan.instances.length - named.length;
  return more > 0 ? `${named.join(", ")} and ${more} more` : named.join(", ");
}
