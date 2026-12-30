import type { ConditionOperator } from "@woofx3/api";
import { PLATFORM_IDS, type PlatformId } from "@woofx3/api/platform-gateway.gen";
import {
  CONFIG_FIELD_TYPES,
  type ConfigField,
  type ConfigFieldSource,
  type ConfigFieldType,
  type DataShapeField,
  type InternalConfigFieldSource,
  isComparisonOperator,
  isWidgetSurface,
  LIST_ITEM_FIELD_TYPES,
} from "@woofx3/api/ui-schema";
import { isThemeField } from "@/lib/widget-theme-picker";

// Taken from the SDK rather than restated, so a new field type cannot be
// accepted by the engine and silently dropped here.
const FIELD_TYPES = new Set<string>(CONFIG_FIELD_TYPES);

/**
 * Narrow a stored type token.
 *
 * No aliases: the engine validates the declaration at install, so `boolean`
 * and `string` cannot reach a stored row. Anything unrecognised is a row
 * written before that validation existed, and dropping the field beats
 * rendering a control the author did not ask for.
 */
function normalizeFieldType(raw: string): ConfigFieldType | null {
  return FIELD_TYPES.has(raw) ? (raw as ConfigFieldType) : null;
}

export function parseConfigFieldSource(raw: unknown): ConfigFieldSource | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const o = raw as Record<string, unknown>;
  if (o.kind === "commands" || o.kind === "alertWidgets" || o.kind === "scenes") {
    return { kind: o.kind };
  }
  if (o.kind === "scenePlacements" && typeof o.sceneField === "string") {
    return { kind: "scenePlacements", sceneField: o.sceneField };
  }
  if (o.kind === "databaseColumns" && typeof o.databaseField === "string") {
    return { kind: "databaseColumns", databaseField: o.databaseField };
  }
  return parseInternalRequest(o);
}

function parseInternalRequest(o: Record<string, unknown>): InternalConfigFieldSource | undefined {
  if (o.kind !== "internal" || !o.request || typeof o.request !== "object") {
    return undefined;
  }
  const req = o.request as Record<string, unknown>;
  if (typeof req.event !== "string") {
    return undefined;
  }
  return {
    kind: "internal",
    request: {
      event: req.event,
      payload: req.payload && typeof req.payload === "object" ? (req.payload as Record<string, unknown>) : undefined,
    },
    timeoutMs: typeof o.timeoutMs === "number" ? o.timeoutMs : undefined,
  };
}

/**
 * What a `button` fires. `ConfigField.action` is opaque in the SDK; these are
 * the two shapes barkloader accepts, so anything else is dropped rather than
 * forwarded for a consumer to trip over.
 */
type ConfigFieldAction = InternalConfigFieldSource | { kind: "integration"; integration: string };

function parseConfigFieldAction(raw: unknown): ConfigFieldAction | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const o = raw as Record<string, unknown>;
  if (o.kind === "integration") {
    return typeof o.integration === "string" && o.integration !== ""
      ? { kind: "integration", integration: o.integration }
      : undefined;
  }
  return parseInternalRequest(o);
}

/** `""` is meaningful (it drops that part of the sentence); whitespace alone is not. */
function parseAnyText(raw: unknown): string | undefined {
  if (typeof raw !== "string") {
    return undefined;
  }
  return raw === "" || raw.trim() !== "" ? raw : undefined;
}

function parseMissingText(raw: unknown): string | undefined {
  return typeof raw === "string" && raw.trim() !== "" ? raw : undefined;
}

const PLATFORM_LABELS: Record<PlatformId, string> = { twitch: "Twitch" };

/**
 * The choices of a `select` whose source is `platforms`.
 *
 * Lists every platform there is, connected or not, so a condition can be set up
 * before its platform is connected.
 */
const PLATFORM_OPTIONS = PLATFORM_IDS.map((id) => ({ value: id, label: PLATFORM_LABELS[id] }));

function listsPlatforms(source: unknown): boolean {
  return !!source && typeof source === "object" && (source as { kind?: unknown }).kind === "platforms";
}

/** `scope` and `prefix` are absent from the SDK's type until the engine release that adds them. */
type ScopedConfigField = ConfigField & { scope?: "envelope"; prefix?: string };

/** The words a trigger sentence puts before the field's value, such as "on" before a platform. */
export function sentencePrefix(field: object): string {
  const prefix = (field as Pick<ScopedConfigField, "prefix">).prefix;
  return prefix ? `${prefix} ` : "";
}

/** Whether the field's `eventPath` reads what surrounds the event's data, such as its platform. */
export function readsEnvelope(field: ConfigField): boolean {
  return (field as ScopedConfigField).scope === "envelope";
}

const OPERATORS = new Set<ConditionOperator>([
  "eq",
  "ne",
  "gt",
  "gte",
  "lt",
  "lte",
  "contains",
  "starts_with",
  "ends_with",
  "in",
  "not_in",
  "exists",
  "not_exists",
  "regex",
  "between",
]);

/** The condition a field is shown under. One that is malformed is dropped, which shows the field. */
function parseVisibleWhen(raw: unknown): ConfigField["visibleWhen"] {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const { field, oneOf } = raw as { field?: unknown; oneOf?: unknown };
  return typeof field === "string" && Array.isArray(oneOf) && oneOf.every((value) => typeof value === "string")
    ? { field, oneOf }
    : undefined;
}

export function parseConfigField(item: unknown): ConfigField | null {
  if (!item || typeof item !== "object") {
    return null;
  }
  const o = item as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id : null;
  const label = typeof o.label === "string" ? o.label : null;
  const typeRaw = typeof o.type === "string" ? o.type : null;
  const type = typeRaw ? normalizeFieldType(typeRaw) : null;
  if (!id || !label || !type) {
    return null;
  }
  const field: ScopedConfigField = {
    id,
    label,
    type,
    required: o.required === true,
    placeholder: typeof o.placeholder === "string" ? o.placeholder : undefined,
    unit: typeof o.unit === "string" ? o.unit : undefined,
    min: typeof o.min === "number" ? o.min : undefined,
    max: typeof o.max === "number" ? o.max : undefined,
    defaultValue: o.defaultValue,
    description: typeof o.description === "string" ? o.description : undefined,
    hint: typeof o.hint === "string" ? o.hint : undefined,
    examplePayload: typeof o.examplePayload === "string" ? o.examplePayload : undefined,
    eventPath: typeof o.eventPath === "string" ? o.eventPath : undefined,
    scope: o.scope === "envelope" ? o.scope : undefined,
    prefix: typeof o.prefix === "string" && o.prefix.trim() !== "" ? o.prefix : undefined,
    operator:
      typeof o.operator === "string" && OPERATORS.has(o.operator as ConditionOperator)
        ? (o.operator as ConditionOperator)
        : undefined,
    operators: Array.isArray(o.operators) ? o.operators.filter(isComparisonOperator) : undefined,
    mediaType: o.mediaType === "image" || o.mediaType === "audio" || o.mediaType === "video" ? o.mediaType : undefined,
    kinds: Array.isArray(o.kinds) ? o.kinds.filter((k): k is string => typeof k === "string") : undefined,
    resourceKind: type === "resource_ref" && typeof o.resourceKind === "string" ? o.resourceKind : undefined,
    surface: type === "layout" && isWidgetSurface(o.surface) ? o.surface : undefined,
    action: type === "button" ? parseConfigFieldAction(o.action) : undefined,
    anyText: parseAnyText(o.anyText),
    missingText: parseMissingText(o.missingText),
    visibleWhen: parseVisibleWhen(o.visibleWhen),
  };
  if (Array.isArray(o.options)) {
    field.options = o.options
      .filter(
        (opt): opt is { value: string; label: string } =>
          !!opt &&
          typeof opt === "object" &&
          typeof (opt as { value?: unknown }).value === "string" &&
          typeof (opt as { label?: unknown }).label === "string"
      )
      .map((opt) => ({ value: opt.value, label: opt.label }));
  }
  if (listsPlatforms(o.source)) {
    field.options = PLATFORM_OPTIONS;
  }
  const source = parseConfigFieldSource(o.source);
  if (source) {
    field.source = source;
  }
  if (type === "list") {
    // A list whose rows hold nothing it can render is a half-built control.
    const itemFields = parseConfigFields(o.itemFields).filter((item) =>
      (LIST_ITEM_FIELD_TYPES as readonly string[]).includes(item.type)
    );
    if (itemFields.length === 0) {
      return null;
    }
    field.itemFields = itemFields;
  }
  return field;
}

export function parseConfigFields(raw: unknown): ConfigField[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: ConfigField[] = [];
  for (const item of raw) {
    const f = parseConfigField(item);
    if (f) {
      out.push(f);
    }
  }
  return out;
}

/**
 * resource_ref fields need the owning module's engine-facing name to create
 * new instances (POST /modules/{moduleName}/resources/{kind}). ConfigField
 * itself carries no module link, so it rides along as an extra property
 * picked up by ConfigurationForm's FieldDescriptor catch-all.
 */
export function withModuleName(fields: ConfigField[], moduleName: string | undefined): ConfigField[] {
  if (!moduleName) {
    return fields;
  }
  return fields.map((field) => (field.type === "resource_ref" ? { ...field, moduleName } : field));
}

/**
 * A `theme` field lists the themes made for one widget, and ConfigField carries
 * no widget link, so the widget's canonical id rides along the same way
 * `withModuleName` attaches a module name.
 */
export function withWidgetCanonicalId(fields: ConfigField[], widgetCanonicalId: string): ConfigField[] {
  return fields.map((field) => (isThemeField(field) ? { ...field, widgetCanonicalId } : field));
}

export function isCommandsSource(field: ConfigField): boolean {
  return field.source?.kind === "commands";
}

export function isInternalSource(field: ConfigField): boolean {
  return field.source?.kind === "internal";
}

/**
 * Narrow an already-parsed `emits` / `returns` array from a catalog row.
 *
 * The sibling of `parseConfigFields`, for the other vocabulary: a DataShape
 * names values that exist at runtime, so its entries carry `path` rather than
 * the `id`/`label` a rendered control needs. `parseDataShape` in the SDK does
 * the same job for a JSON string; this one takes what Convex already stored.
 */
export function parseDataShapeFields(raw: unknown): DataShapeField[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(
    (entry): entry is DataShapeField =>
      !!entry &&
      typeof entry === "object" &&
      typeof (entry as DataShapeField).path === "string" &&
      (entry as DataShapeField).path.length > 0
  );
}
