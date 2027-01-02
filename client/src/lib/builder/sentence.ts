import type { ConditionConfig } from "@woofx3/api";
import type { EntryKind } from "@woofx3/placement";
import { actionSentenceParts } from "@/lib/action-sentence";
import { isWholeReference } from "@/lib/action-settings";
import { formatAmount } from "@/lib/amount-unit";
import { conditionPhrase, conditionsSentence, findConditionField, inSentence } from "@/lib/condition-builder";
import { fillSentence, finishSentence, type OptionLabels, type SentencePart } from "@/lib/condition-sentence";
import { parseConfigFields, parseDataShapeFields } from "@/lib/parse-config-fields";
import { actionOptionLabels, type StepSummaryContext, stepSummary } from "@/lib/step-summary";
import { DEFAULT_ON_TIMEOUT, durationAmount, isDelayWait, parseGoDuration, pickDurationUnit } from "@/lib/wait-config";
import { eventWildcardValue, payloadFieldLabel, resolveWaitEvent, waitEventIncomplete } from "@/lib/wait-event";
import { installedAction, MISSING_ACTION_TEXT, resolveCatalogTrigger } from "@/lib/workflow-node-label";
import type { ConditionSource } from "@/lib/workflow-presets-json";
import type { ActionNode, ConditionNode, StepNode, WaitNode, WorkflowTree } from "@/lib/workflow-tree";
import type { BuilderCatalog } from "./catalog";
import { eventSettings, filterPart, savedFilters } from "./event-settings";
import { foldedLookups } from "./lookups";
import { type Detail, detailsBefore, eventDetails, inWords } from "./scope";
import { isBlankCheck, itemOfAction, type Place, samePath, stepLists } from "./tree-reading";
import { WAIT_SETTINGS } from "./waits";

/** The names of the streamer's own things, which a saved automation holds only the ids of. */
export interface ThingNames extends Pick<StepSummaryContext, "resourceLabels" | "scenes"> {
  /** Labels of choices loaded from a service, such as a reward list, by trigger or step id. */
  loaded?: ReadonlyMap<string, OptionLabels>;
}

/**
 * One stop on the line. The sentence and the picture are both drawn from these, so they
 * cannot disagree.
 */
export interface Stop {
  nodeId: string;
  /** `other` is a step the builder shows and keeps but cannot change. */
  kind: EntryKind | "condition" | "wait" | "other";
  /** Its short name, for the picture. */
  label: string;
  /** A Lucide icon name. A wait, a condition and a step the builder cannot change have none of their own. */
  icon?: string;
  /** Nothing is here yet: the stop shows where the answer being chosen will go. */
  open?: true;
  /** What it does, in the middle of a sentence. */
  parts: SentencePart[];
  /** On a trigger: the checks its own words have no place for, such as "their name contains cat". */
  onlyIf?: string;
  /** What is looked up for this step alone. Its words already name what each one finds. */
  lookups?: Stop[];
  /** What a condition leads to when it is true, and when it isn't. */
  yes?: Stop[];
  no?: Stop[];
}

export interface Story {
  trigger: Stop;
  steps: Stop[];
}

export function storyOf(tree: WorkflowTree, catalog: BuilderCatalog, names: ThingNames = {}): Story {
  const folded = foldedLookups(tree, catalog);
  const stops = (steps: readonly StepNode[]): Stop[] =>
    steps.flatMap((step) => {
      if (folded.has(step.id)) {
        return [];
      }
      const lookups = steps
        .filter((before) => folded.get(before.id) === step.id)
        .map((before) => stepStop(before, tree, catalog, names));
      const stop = { ...stepStop(step, tree, catalog, names), ...(lookups.length > 0 ? { lookups } : {}) };
      return step.type === "condition" ? { ...stop, yes: stops(step.thenBranch), no: stops(step.elseBranch) } : stop;
    });
  return { trigger: triggerStop(tree, catalog, names), steps: stops(tree.steps) };
}

/** Where the next answer goes, and how it reads so far: "someone subscribes". */
export interface Opening {
  kind: "trigger" | "action";
  /** Null for what starts it. */
  place: Place | null;
  phrase?: string;
}

/** The story with a gap where the answer being chosen will go. Without a tree, that is all there is. */
export function withOpening(story: Story | null, tree: WorkflowTree | null, opening: Opening): Story {
  const gap: Stop = {
    nodeId: "",
    kind: opening.kind,
    label: "",
    open: true,
    parts: [text(`${opening.phrase ?? ""}${UNFINISHED}`)],
  };
  const { place } = opening;
  if (story === null || tree === null || place === null) {
    return { trigger: gap, steps: story?.steps ?? [] };
  }
  const list = stepLists(tree.steps).find(({ path }) => samePath(path, place.path))?.steps ?? [];
  const after = new Set(list.slice(place.index).map((step) => step.id));
  const insert = (stops: readonly Stop[]): Stop[] => {
    // A step folded into another one has no stop of its own, so the gap goes before the next one that does.
    const at = stops.findIndex((stop) => after.has(stop.nodeId));
    return at < 0 ? [...stops, gap] : [...stops.slice(0, at), gap, ...stops.slice(at)];
  };
  const { path } = place;
  if (path === null) {
    return { ...story, steps: insert(story.steps) };
  }
  const side = path.branch === "thenBranch" ? "yes" : "no";
  const within = (stops: readonly Stop[]): Stop[] =>
    stops.map((stop) => {
      if (!stop.yes || !stop.no) {
        return stop;
      }
      return stop.nodeId === path.parentId
        ? { ...stop, [side]: insert(stop[side] ?? []) }
        : { ...stop, yes: within(stop.yes), no: within(stop.no) };
    });
  return { ...story, steps: within(story.steps) };
}

/** Every stop of the story, in reading order, with what is looked up for each. */
export function stopsOf({ trigger, steps }: Story): Stop[] {
  const all = (stops: readonly Stop[]): Stop[] =>
    stops.flatMap((stop) => [...(stop.lookups ?? []), stop, ...all(stop.yes ?? []), ...all(stop.no ?? [])]);
  return [trigger, ...all(steps)];
}

/** A run of words in the sentence, with the stop and the setting it stands for. */
export interface Piece {
  text: string;
  nodeId?: string;
  part?: Extract<SentencePart, { kind: "field" }>;
}

const UNFINISHED = "…";

/**
 * The whole story as one sentence: "When someone follows, say “Hi” in chat, then wait 5
 * seconds." What is looked up for one step is left out: that step already names what it found.
 */
export function tell({ trigger, steps }: Story): Piece[] {
  if (trigger.open && steps.length === 0) {
    return [{ text: "When " }, ...ownPieces(trigger)];
  }
  const does = tellSteps(steps);
  const pieces = [{ text: "When " }, ...ownPieces(trigger), { text: ", " }, ...(does.length > 0 ? does : [BLANK])];
  return withoutDoubleStops(pieces.at(-1)?.text.endsWith(UNFINISHED) ? pieces : [...pieces, { text: "." }]);
}

/** A gap already ends in dots, so the full stop after one goes. */
function withoutDoubleStops(pieces: readonly Piece[]): Piece[] {
  return pieces.map((piece, index) =>
    piece.text.startsWith(".") && pieces[index - 1]?.text.endsWith(UNFINISHED)
      ? { ...piece, text: piece.text.slice(1) }
      : piece
  );
}

export function sentenceOf(tree: WorkflowTree, catalog: BuilderCatalog, names?: ThingNames): string {
  return tell(storyOf(tree, catalog, names))
    .map((piece) => piece.text)
    .join("");
}

const BLANK: Piece = { text: UNFINISHED };

function tellSteps(steps: readonly Stop[]): Piece[] {
  return steps.flatMap((stop, index) => {
    const before = steps[index - 1];
    const after = stop.yes ? tellBranches(stop.yes, stop.no ?? []) : [];
    if (!before) {
      return [...ownPieces(stop), ...after];
    }
    if (before.yes && !stop.yes) {
      return [{ text: ". Either way, " }, ...ownPieces(stop), ...after];
    }
    return before.yes || stop.yes
      ? [{ text: ". " }, ...startSentence(ownPieces(stop)), ...after]
      : [{ text: ", then " }, ...ownPieces(stop), ...after];
  });
}

function tellBranches(whenTrue: readonly Stop[], whenNot: readonly Stop[]): Piece[] {
  const yes = tellSteps(whenTrue);
  const no = tellSteps(whenNot);
  return [
    { text: ", " },
    ...(yes.length > 0 ? yes : [no.length > 0 ? { text: "do nothing" } : BLANK]),
    ...(no.length > 0 ? [{ text: ". Otherwise, " }, ...no] : []),
  ];
}

function ownPieces({ nodeId, parts }: Stop): Piece[] {
  return parts.map((part) => (part.kind === "field" ? { text: part.text, nodeId, part } : { text: part.text, nodeId }));
}

function startSentence([first, ...rest]: Piece[]): Piece[] {
  return [{ ...first, text: first.text.charAt(0).toUpperCase() + first.text.slice(1) }, ...rest];
}

// One function per kind of node.

function triggerStop({ trigger }: WorkflowTree, catalog: BuilderCatalog, names: ThingNames): Stop {
  const row = resolveCatalogTrigger(trigger, catalog.rows.triggers);
  const saved: SavedEvent = { ...trigger, source: "trigger" };
  const onlyIf = otherChecks(saved, row);
  const parts = eventParts(saved, row, names);
  const [{ label } = { label: undefined }] = catalog.items.filter((item) => item.row === row);
  return {
    nodeId: trigger.id,
    kind: "trigger",
    label: label ?? row?.name ?? trigger.event,
    ...(row?.icon ? { icon: row.icon } : {}),
    parts,
    ...(onlyIf ? { onlyIf } : {}),
  };
}

function stepStop(step: StepNode, tree: WorkflowTree, catalog: BuilderCatalog, names: ThingNames): Stop {
  const stop = { nodeId: step.id };
  switch (step.type) {
    case "action": {
      const item = itemOfAction(step, catalog);
      const parts = withFlags(step, actionParts(step, tree, catalog, names), tree, catalog);
      const icon = item?.row.icon;
      return {
        ...stop,
        kind: item?.kind ?? "action",
        label: item?.label ?? installedAction(step, catalog.rows.actions)?.name ?? "Not available",
        ...(icon ? { icon } : {}),
        parts,
      };
    }
    case "condition":
      return { ...stop, kind: "condition", label: "Only if", parts: conditionParts(step, tree, catalog) };
    case "wait":
      return {
        ...stop,
        kind: "wait",
        label: "Wait",
        parts: withFlags(step, waitParts(step, catalog, names), tree, catalog),
      };
    default:
      return {
        ...stop,
        kind: "other",
        label: stepSummary(step).title,
        parts: [text(inSentence(stepSummary(step).title))],
      };
  }
}

function actionParts(step: ActionNode, tree: WorkflowTree, catalog: BuilderCatalog, names: ThingNames): SentencePart[] {
  const row = installedAction(step, catalog.rows.actions);
  if (!row) {
    return [text(MISSING_ACTION_TEXT)];
  }
  const details = detailsBefore(tree, step.id, catalog);
  const fields = parseConfigFields(row.configFields);
  const settings = Object.fromEntries(
    Object.entries(step.parameters).map(([id, value]) => [
      id,
      isWholeReference(value) ? value : inWords(value, details),
    ])
  );
  const labels = new Map([
    ...actionOptionLabels(fields, step.parameters, names),
    ...(names.loaded?.get(step.id) ?? new Map()),
  ]);
  const parts = actionSentenceParts(row, fields, settings, labels).map((part) => {
    if (part.kind === "text" || part.state !== "variable") {
      return part;
    }
    const detail = findConditionField(details, String(step.parameters[part.fieldId]));
    return { ...part, text: detail?.label ?? part.text };
  });
  return midSentence(parts);
}

function conditionParts(step: ConditionNode, tree: WorkflowTree, catalog: BuilderCatalog): SentencePart[] {
  const details = detailsBefore(tree, step.id, catalog);
  const phrases: SentencePart[] = [
    ...(step.condition ? [text(checkPhrase(step.condition, details))] : []),
    ...step.conditions.map(
      (check, index): SentencePart => ({
        kind: "field",
        fieldId: String(index),
        text: check.field === "" ? UNFINISHED : checkPhrase(check, details),
        state: isBlankCheck(check) ? "missing" : "value",
      })
    ),
  ];
  const joined = phrases.flatMap((phrase, index) =>
    index === 0 ? [phrase] : [text(step.conditionLogic === "or" ? " or " : " and "), phrase]
  );
  const words = [text("if "), ...(joined.length > 0 ? joined : [text(UNFINISHED)])];
  // A condition that is turned off counts as false.
  return step.disabled ? [...words, text(" (turned off, so never)")] : words;
}

function checkPhrase(check: ConditionConfig, details: readonly Detail[]): string {
  const detail = details.find((candidate) => candidate.ref === check.field);
  if (detail?.whenFalse && check.operator === "eq" && typeof check.value === "boolean") {
    return check.value ? detail.label : detail.whenFalse;
  }
  return conditionPhrase(check, details);
}

function waitParts({ id, wait }: WaitNode, catalog: BuilderCatalog, names: ThingNames): SentencePart[] {
  if (isDelayWait(wait)) {
    return [text("wait "), setting(WAIT_SETTINGS.time, durationText(wait.durationMs))];
  }
  if (wait.event.trim() === "") {
    return [text("wait until "), { ...setting(WAIT_SETTINGS.event, UNFINISHED), state: "missing" }];
  }
  const row = resolveWaitEvent(wait.event, catalog.rows.triggers)?.choice.row;
  const event = { id, event: wait.event, conditions: wait.conditions ?? [], source: "event" as const };
  const parts = [text("wait until "), ...eventParts(event, row, names)];
  const { aggregation } = wait;
  switch (aggregation?.strategy) {
    case "count":
      parts.push(text(" "), setting(WAIT_SETTINGS.enough, formatAmount(aggregation.threshold, "times")));
      break;
    case "sum":
      parts.push(text(", adding up to "), setting(WAIT_SETTINGS.enough, formatAmount(aggregation.threshold)));
      break;
    case "threshold":
      parts.push(
        text(`, with ${amountName(aggregation.field, row)} at least `),
        setting(WAIT_SETTINGS.enough, formatAmount(aggregation.threshold))
      );
      break;
  }
  if (aggregation?.timeWindow) {
    parts.push(text(` within ${goDurationText(String(aggregation.timeWindow))}`));
  }
  if (wait.timeout) {
    const gives = (wait.onTimeout ?? DEFAULT_ON_TIMEOUT) === "fail" ? "stop" : "carry on";
    parts.push(text(", or "), setting(WAIT_SETTINGS.ifNot, gives), text(" after "));
    parts.push(setting(WAIT_SETTINGS.ifNot, goDurationText(String(wait.timeout))));
  }
  return parts;
}

function amountName(field: string | undefined, row: CatalogTrigger | undefined): string {
  const path = field?.replace(/^data\./, "") ?? "amount";
  const declared = parseDataShapeFields(row?.emits).find((candidate) => candidate.path === path)?.label;
  return declared ?? inSentence(payloadFieldLabel(path));
}

type CatalogTrigger = NonNullable<ReturnType<typeof resolveCatalogTrigger>>;

interface SavedEvent {
  id: string;
  event: string;
  conditions: ConditionConfig[];
  source: ConditionSource;
}

/** What happened, with what it is narrowed down to: "someone raids with 5 viewers or more". */
function eventParts(saved: SavedEvent, row: CatalogTrigger | undefined, names: ThingNames): SentencePart[] {
  const { nameField, filters } = eventSettings(row);
  const conditions = savedFilters(filters, saved.conditions, saved.source);
  const labels = new Map<string, ReadonlyMap<string, string>>([
    ...actionOptionLabels(filters, {}, names),
    ...(names.loaded?.get(saved.id) ?? new Map()),
  ]);
  const partOf = (field: (typeof filters)[number]): SentencePart => {
    if (field !== nameField) {
      return filterPart(field, conditions.get(field.id), labels);
    }
    const name = waitEventIncomplete(saved.event) ? undefined : eventWildcardValue(row?.event ?? "", saved.event);
    return { ...setting(field.id, name ?? UNFINISHED), state: name ? "value" : "missing" };
  };
  const fields = nameField ? [nameField, ...filters] : filters;
  const template = row?.sentence?.trim();
  const parts = template
    ? fillSentence(template, fields, partOf)
    : [
        text(row?.name ?? `${saved.event} happens`),
        ...fields
          .filter((field) => field === nameField || conditions.has(field.id))
          .flatMap((field) => [text(`, ${inSentence(field.label)} `), partOf(field)]),
      ];
  const only = otherChecks(saved, row);
  return only ? [...midSentence(parts), text(`, only if ${only}`)] : midSentence(parts);
}

/** The conditions that are not one of the event's own settings, in words. */
function otherChecks(saved: SavedEvent, row: CatalogTrigger | undefined): string {
  const shown = new Set(savedFilters(eventSettings(row).filters, saved.conditions, saved.source).values());
  const checks = saved.conditions.filter((condition) => !shown.has(condition));
  return conditionsSentence(checks, "and", eventDetails(row, saved.source));
}

/** Says so when a step is turned off or only runs sometimes, which its own words cannot. */
function withFlags(
  step: ActionNode | WaitNode,
  parts: SentencePart[],
  tree: WorkflowTree,
  catalog: BuilderCatalog
): SentencePart[] {
  const guards = [...(step.condition ? [step.condition] : []), ...(step.conditions ?? [])];
  const only = conditionsSentence(guards, step.conditionLogic, detailsBefore(tree, step.id, catalog));
  const flags = [...(step.disabled ? ["turned off"] : []), ...(only ? [`only if ${only}`] : [])];
  return flags.length === 0 ? parts : [...parts, text(` (${flags.join(", ")})`)];
}

function text(words: string): SentencePart {
  return { kind: "text", text: words };
}

function setting(fieldId: string, words: string): Extract<SentencePart, { kind: "field" }> {
  return { kind: "field", fieldId, text: words, state: "value" };
}

export function durationText(durationMs: number): string {
  const unit = pickDurationUnit(durationMs, ["seconds", "minutes", "hours"]);
  return formatAmount(durationAmount(durationMs, unit), unit);
}

function goDurationText(duration: string): string {
  const durationMs = parseGoDuration(duration);
  return durationMs === null ? duration : durationText(durationMs);
}

/** Parts that follow other words: a lower-case start, and no gap where a setting says nothing. */
function midSentence(parts: readonly SentencePart[]): SentencePart[] {
  const joined: SentencePart[] = [];
  for (const part of finishSentence(parts)) {
    const before = joined.at(-1);
    const gap = part.kind === "text" && (before === undefined || before.text.endsWith(" "));
    joined.push(gap ? { ...part, text: part.text.trimStart() } : part);
  }
  const last = joined.at(-1);
  if (last?.kind === "text") {
    joined[joined.length - 1] = { ...last, text: last.text.trimEnd() };
  }
  const [first, ...rest] = joined.filter((part) => part.text !== "");
  if (!first) {
    return [];
  }
  // A chosen value is a name, so it keeps its capital: "Hype changes".
  const isName = first.kind === "field" && first.state === "value";
  return [isName ? first : { ...first, text: inSentence(first.text) }, ...rest];
}
