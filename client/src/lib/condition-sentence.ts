import type { ConfigField } from "@woofx3/api/ui-schema";
import { formatAmount } from "@/lib/amount-unit";
import { comparisonPhrase, formatComparison, isComparisonValue } from "@/lib/condition-comparison";
import { sentencePrefix } from "@/lib/parse-config-fields";
import { formatConfigValue, type TriggerConfigValues } from "@/lib/workflow-presets";
import { ANY_CONDITION } from "@/lib/workflow-presets-json";

/**
 * A trigger's conditions read as one sentence — "Test is redeemed", "Someone subs at
 * Tier 1" — from a template the module author declares on the trigger (`sentence`),
 * with a `{fieldId}` placeholder wherever a condition value goes.
 *
 * Each placeholder resolves to one of three things, and the part says which so the
 * page can style it: the configured value, the field's words for "any" (a condition
 * value of ANY_CONDITION), or its words for a required value nobody has chosen yet.
 */
export type SentencePart =
  | { kind: "text"; text: string }
  | { kind: "field"; fieldId: string; text: string; state: SentenceFieldState };

/**
 * What a placeholder shows. Triggers use the first three; an action sentence (see
 * lib/action-sentence.ts) also shows a value taken from earlier in the workflow
 * ("variable") and an optional setting left to the action's own default ("default").
 */
export type SentenceFieldState = "value" | "any" | "missing" | "variable" | "default";

/**
 * The config field properties a sentence reads. `anyText` and `missingText` are the
 * module author's wording; without them the field's label supplies generic words.
 */
export type SentenceField = Pick<
  ConfigField,
  "id" | "label" | "type" | "unit" | "operator" | "options" | "anyText" | "missingText"
>;

/** Labels for options that load at runtime (a reward list), by field id then value. */
export type OptionLabels = ReadonlyMap<string, ReadonlyMap<string, string>>;

const PLACEHOLDER = /\{([^{}]+)\}/g;

/**
 * The sentence for one trigger's condition values.
 *
 * A trigger declaring no template still reads as a sentence: each field's label and
 * value, joined. A placeholder naming no field is kept as written, which shows the
 * mistake instead of hiding it; barkloader rejects one at install, so only a manifest
 * installed before that check can carry it.
 */
export function sentenceParts(
  template: string | undefined,
  fields: readonly SentenceField[],
  values: TriggerConfigValues,
  optionLabels: OptionLabels = new Map()
): SentencePart[] {
  const partOf = (field: SentenceField) => fieldPart(field, values[field.id], optionLabels);
  if (template === undefined || template.trim() === "") {
    const parts: SentencePart[] = [];
    fields.forEach((field, index) => {
      parts.push({ kind: "text", text: `${index === 0 ? "" : " · "}${field.label}: ` });
      parts.push(partOf(field));
    });
    return finishSentence(parts);
  }
  return fillSentence(template, fields, partOf);
}

/**
 * A template's `{fieldId}` placeholders replaced by `partOf` the field each names, for
 * any sentence using the trigger sentence grammar. A placeholder naming no field is
 * kept as written, which shows the mistake instead of hiding it.
 */
export function fillSentence<F extends { id: string }>(
  template: string,
  fields: readonly F[],
  partOf: (field: F) => SentencePart
): SentencePart[] {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const parts: SentencePart[] = [];
  let cursor = 0;
  for (const match of Array.from(template.matchAll(PLACEHOLDER))) {
    const index = match.index ?? 0;
    if (index > cursor) {
      parts.push({ kind: "text", text: template.slice(cursor, index) });
    }
    const field = byId.get(match[1]);
    parts.push(field ? partOf(field) : { kind: "text", text: match[0] });
    cursor = index + match[0].length;
  }
  if (cursor < template.length) {
    parts.push({ kind: "text", text: template.slice(cursor) });
  }
  return finishSentence(parts);
}

/** Drops empty parts and starts the sentence with a capital. */
export function finishSentence(parts: readonly SentencePart[]): SentencePart[] {
  return capitalizeFirst(parts.filter((part) => part.text !== ""));
}

/** The whole sentence as plain text, for a title attribute or a screen reader label. */
export function sentenceText(parts: readonly SentencePart[]): string {
  return parts.map((part) => part.text).join("");
}

export function fieldPart(field: SentenceField, value: unknown, optionLabels: OptionLabels): SentencePart {
  if (value === ANY_CONDITION) {
    return { kind: "field", fieldId: field.id, text: field.anyText ?? `any ${lowerLabel(field)}`, state: "any" };
  }
  if (value === undefined || value === "" || (isComparisonValue(value) && value.value === "")) {
    return {
      kind: "field",
      fieldId: field.id,
      text: field.missingText ?? withArticle(lowerLabel(field)),
      state: "missing",
    };
  }
  const text = `${sentencePrefix(field)}${displayValue(field, value, optionLabels)}`;
  return { kind: "field", fieldId: field.id, text, state: "value" };
}

/** A configured value as the sentence shows it: an option's label rather than its stored id. */
export function displayValue(field: SentenceField, value: unknown, optionLabels: OptionLabels = new Map()): string {
  const key = String(value);
  const staticLabel = field.options?.find((option) => option.value === key)?.label;
  const loadedLabel = optionLabels.get(field.id)?.get(key);
  if (staticLabel ?? loadedLabel) {
    return (staticLabel ?? loadedLabel) as string;
  }
  if (isComparisonValue(value)) {
    return formatComparison(value, field.unit);
  }
  if (field.type === "number" && typeof value === "number") {
    return withOperator(formatAmount(value, field.unit), field.operator);
  }
  if (field.type === "toggle") {
    return value === true ? lowerLabel(field) : `not ${lowerLabel(field)}`;
  }
  if (field.type === "text" && typeof value === "string") {
    return `“${value}”`;
  }
  if (typeof value === "object" && value !== null) {
    return formatConfigValue(value as Parameters<typeof formatConfigValue>[0], field.unit);
  }
  return key;
}

/**
 * Only a fixed bound reads as part of the amount. A field that can only match one value
 * says so through the sentence's own wording ("at Tier 1"), not with "exactly".
 */
function withOperator(amount: string, operator: SentenceField["operator"]): string {
  switch (operator) {
    case "gte":
    case "lte":
    case "gt":
    case "lt":
      return comparisonPhrase(amount, operator);
    default:
      return amount;
  }
}

export function lowerLabel(field: Pick<SentenceField, "label">): string {
  return field.label.toLowerCase();
}

export function withArticle(noun: string): string {
  return /^[aeiou]/.test(noun) ? `an ${noun}` : `a ${noun}`;
}

function capitalizeFirst(parts: SentencePart[]): SentencePart[] {
  if (parts.length === 0) {
    return parts;
  }
  const [first, ...rest] = parts;
  return [{ ...first, text: first.text.charAt(0).toUpperCase() + first.text.slice(1) }, ...rest];
}
