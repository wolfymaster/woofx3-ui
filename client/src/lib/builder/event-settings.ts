import type { ConditionConfig, ConditionOperator } from "@woofx3/api";
import { type ConfigField, isComparisonOperator } from "@woofx3/api/ui-schema";
import type { CatalogTriggerRow } from "@/hooks/use-workflow-catalog";
import { formatAmount } from "@/lib/amount-unit";
import { comparisonChoices } from "@/lib/condition-comparison";
import { displayValue, fieldPart, type OptionLabels, type SentencePart } from "@/lib/condition-sentence";
import { isCommandsSource, parseConfigFields, sentencePrefix } from "@/lib/parse-config-fields";
import { waitEventChoice } from "@/lib/wait-event";
import { ANY_CONDITION, type ConditionSource, conditionReference } from "@/lib/workflow-presets-json";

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

/** The saved condition each filter stands for. A filter without one is "any". */
export function savedFilters(
  filters: readonly ConfigField[],
  conditions: readonly ConditionConfig[],
  source: ConditionSource = "trigger"
): ReadonlyMap<string, ConditionConfig> {
  const saved = new Map<string, ConditionConfig>();
  for (const field of filters) {
    const condition = conditions.find((candidate) => candidate.field === conditionReference(field, source));
    if (condition) {
      saved.set(field.id, condition);
    }
  }
  return saved;
}

/**
 * The conditions a newly picked event starts with: one without a value for each setting
 * that needs an answer, which is how a draft tells "not answered yet" from "any".
 */
export function unansweredFilters(row: CatalogTriggerRow, source: ConditionSource): ConditionConfig[] {
  return eventSettings(row)
    .filters.filter((field) => field.required)
    .map((field) => ({
      field: conditionReference(field, source),
      operator: field.operator ?? field.operators?.[0] ?? "eq",
    }));
}

/** How a comparison reads before a value, for the ones a setting does not word itself. */
const COMPARED: Partial<Record<ConditionOperator, string>> = {
  ne: "other than",
  gt: "more than",
  gte: "at least",
  lt: "less than",
  lte: "at most",
  contains: "containing",
  starts_with: "starting with",
  ends_with: "ending with",
  regex: "matching",
};

/**
 * One filter in the sentence. It reads the comparison that is saved, not the one the
 * module declares, so the sentence never says something the trigger does not do.
 */
export function filterPart(
  field: ConfigField,
  condition: ConditionConfig | undefined,
  labels: OptionLabels
): SentencePart {
  if (!condition) {
    return fieldPart(field, ANY_CONDITION, labels);
  }
  const { operator, value } = condition;
  const part = (text: string): SentencePart => ({
    kind: "field",
    fieldId: field.id,
    text: `${sentencePrefix(field)}${text}`,
    state: "value",
  });
  if (operator === "exists" || operator === "not_exists") {
    return part(operator === "exists" ? `any ${field.label.toLowerCase()}` : `no ${field.label.toLowerCase()}`);
  }
  if (value === undefined) {
    return fieldPart(field, undefined, labels);
  }
  const one = (entry: unknown) => displayValue({ ...field, operator: undefined }, entry, labels);
  if (Array.isArray(value)) {
    if (operator === "between") {
      return part(`${value[0]} to ${typeof value[1] === "number" ? formatAmount(value[1], field.unit) : value[1]}`);
    }
    return part(`${operator === "not_in" ? "other than " : ""}${joinWith("or", value.map(one))}`);
  }
  if (comparisonChoices(field) && isComparisonOperator(operator) && typeof value === "number") {
    return fieldPart(field, { operator, value }, labels);
  }
  if (operator === (field.operator ?? "eq")) {
    return fieldPart(field, value, labels);
  }
  const compared = COMPARED[operator];
  return part(compared ? `${compared} ${one(value)}` : one(value));
}

export function joinWith(word: "and" | "or", items: readonly string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${word} ${items.at(-1)}`;
}
