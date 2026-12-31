import type { ConfigField } from "@woofx3/api/ui-schema";
import type { CatalogTriggerRow } from "@/hooks/use-workflow-catalog";
import { isCommandsSource, parseConfigFields } from "@/lib/parse-config-fields";
import { waitEventChoice } from "@/lib/wait-event";

/** The settings of an event, by where each is saved. */
export interface EventSettings {
  /** Fills the wildcard of an event such as `command.*.invoked`, so it is saved in the event's name. */
  nameField?: ConfigField;
  /** Saved as conditions on the event. */
  filters: ConfigField[];
}

export function eventSettings(row: CatalogTriggerRow | undefined): EventSettings {
  if (!row) {
    return { filters: [] };
  }
  const { fields, wildcardField } = waitEventChoice(row);
  return { nameField: parseConfigFields(row.configFields).find(isCommandsSource) ?? wildcardField, filters: fields };
}
