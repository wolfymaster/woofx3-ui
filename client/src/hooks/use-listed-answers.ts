import type { ConfigField, InternalConfigFieldSource } from "@woofx3/api/ui-schema";
import { type ResourceMaker, useResourceMaker } from "@/components/workflows/custom-field-renderers";
import { useChatCommands } from "@/engine/hooks/use-chat-commands";
import { useResourceInstancesOfKind } from "@/engine/hooks/use-module-resources";
import { useAlertWidgetNames, useScenes } from "@/engine/hooks/use-scenes";
import { useFieldOptions } from "@/hooks/use-field-options";
import { commandNameToSubjectSegment } from "@/lib/command-slug";
import { type FieldOption, withPinnedOptions } from "@/lib/field-options";
import { sceneChoices } from "@/lib/scene-field-options";

/** The answers a setting is picked from. */
export interface ListedAnswers {
  /** Undefined while they load. */
  answers: FieldOption[] | undefined;
  /** Why there are none, when they could not be loaded. */
  problem?: string;
  /** Asks again, for answers a service lists. */
  reload?: () => void;
  /** Set when a new one can be made on the spot. */
  maker?: ResourceMaker;
}

/** Null for a setting that is typed rather than picked. */
export function useListedAnswers(field: ConfigField): ListedAnswers | null {
  const source = field.source?.kind;
  const isResource = field.type === "resource_ref";
  const { resourceKind } = field;
  const loaded = useFieldOptions(source === "internal" ? (field.source as InternalConfigFieldSource) : undefined);
  const instances = useResourceInstancesOfKind(isResource && resourceKind ? resourceKind : null);
  const maker = useResourceMaker(isResource ? resourceKind : undefined, undefined);
  const alertWidgets = useAlertWidgetNames({ enabled: source === "alertWidgets" });
  const scenes = useScenes({ enabled: source === "scenes" });
  const commands = useChatCommands();

  if (isResource) {
    const answers = instances?.map((instance) => ({ value: instance.canonicalId, label: instance.displayName }));
    return { answers, ...(maker ? { maker } : {}) };
  }
  switch (source) {
    case "internal":
      return {
        answers: loaded.loading ? undefined : withPinnedOptions(field.options, loaded.options),
        reload: loaded.refresh,
        ...(loaded.error === null ? {} : { problem: "Couldn't load the choices." }),
      };
    case "alertWidgets":
      return { answers: alertWidgets?.map((name) => ({ value: name, label: name })) };
    case "scenes":
      return { answers: scenes && sceneChoices(scenes) };
    case "commands":
      return { answers: commands?.flatMap(({ command }) => commandAnswer(command)) };
  }
  return field.type === "select" && field.options ? { answers: field.options } : null;
}

/** A command is saved as a word of its event's name. One that could not be such a word can start nothing. */
function commandAnswer(command: string): FieldOption[] {
  try {
    return [{ value: commandNameToSubjectSegment(command), label: command }];
  } catch {
    return [];
  }
}
