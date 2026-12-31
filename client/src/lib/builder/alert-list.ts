import { resolveCatalogTrigger } from "@/lib/workflow-node-label";
import type { TriggerNode, WorkflowTree } from "@/lib/workflow-tree";
import type { BuilderCatalog, BuilderItem } from "./catalog";
import { type Stop, storyOf, type ThingNames, tell } from "./sentence";

/** An alert someone has made. The page's own fields, such as whether it is on, travel with it. */
export interface SavedAlert {
  id: string;
  tree: WorkflowTree;
}

export interface AlertRow<A extends SavedAlert> {
  alert: A;
  /** The app that brings its trigger, to find it by. Never shown: it is not what an alert is about. */
  app: string;
  /** What starts it. */
  trigger: string;
  /** What that is narrowed down to, such as "100 bits or more". Empty when nothing narrows it. */
  narrowedTo: string;
  gist: Gist;
  /** The whole alert in words. */
  sentence: string;
}

export interface AlertSection<A extends SavedAlert> {
  /** What its alerts are about. Empty, like the title, for those whose trigger is gone: they stay to be removed. */
  id: string;
  title: string;
  icon?: string;
  rows: AlertRow<A>[];
}

/** What an alert does, short enough for one line. */
export interface Gist {
  steps: GistStep[];
  /** How many more steps it has. */
  more: number;
}

export interface GistStep {
  /** Two when a condition picks between them. */
  options: Stop[];
  /** It only happens when a condition is true. */
  sometimes: boolean;
}

/** A row shows this many steps before "+2 more". */
const GIST_STEPS = 2;

/**
 * Every alert under what its trigger is about, in the order those are offered when making a
 * new one. The order depends on nothing a person can switch, so no row moves because it was
 * turned off or tested.
 */
export function alertSections<A extends SavedAlert>(
  alerts: readonly A[],
  catalog: BuilderCatalog,
  namesOf: (alert: A) => ThingNames = () => ({})
): AlertSection<A>[] {
  const sections = new Map<string, AlertSection<A>>();
  for (const alert of alerts) {
    const item = triggerItem(alert.tree.trigger, catalog);
    const id = item?.group.group ?? "";
    const section = sections.get(id) ?? { id, title: item?.group.label ?? "", icon: item?.group.icon, rows: [] };
    section.rows.push(alertRow(alert, catalog, namesOf(alert)));
    sections.set(id, section);
  }
  const reading = catalog.shelves.filter(({ kind }) => kind === "trigger").map(({ group }) => group);
  const rank = ({ id }: AlertSection<A>) => (id === "" ? reading.length : reading.indexOf(id));
  return [...sections.values()]
    .map((section) => ({ ...section, rows: section.rows.sort(compareRows) }))
    .sort((a, b) => rank(a) - rank(b));
}

type SavedTrigger = Pick<TriggerNode, "event" | "ref">;

/** What starts an alert, as it is offered. */
function triggerItem(trigger: SavedTrigger, { items }: BuilderCatalog): BuilderItem | undefined {
  const offered = items.flatMap((item) => (item.type === "trigger" ? [item] : []));
  const row = resolveCatalogTrigger(
    trigger,
    offered.map((item) => item.row)
  );
  return row && offered.find((item) => item.row === row);
}

/** Whether what starts it is installed but never offered: it belongs to a feature that runs by itself. */
export function isInternal(trigger: SavedTrigger, catalog: BuilderCatalog): boolean {
  return (
    triggerItem(trigger, catalog) === undefined && resolveCatalogTrigger(trigger, catalog.rows.triggers) !== undefined
  );
}

/** The alerts that match every word: by heading, by what starts them, or by anything they say or do. */
export function findAlerts<A extends SavedAlert>(
  sections: readonly AlertSection<A>[],
  text: string
): AlertSection<A>[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  return sections
    .map((section) => ({
      ...section,
      rows: section.rows.filter((row) => {
        const said = plain(`${section.title} ${row.app} ${row.trigger} ${row.sentence}`);
        return words.every((word) => said.includes(word));
      }),
    }))
    .filter((section) => section.rows.length > 0);
}

function plain(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "");
}

export function alertRow<A extends SavedAlert>(alert: A, catalog: BuilderCatalog, names: ThingNames): AlertRow<A> {
  const item = triggerItem(alert.tree.trigger, catalog);
  const story = storyOf(alert.tree, catalog, names);
  const settings = story.trigger.parts.filter((part) => part.kind === "field" && part.state === "value");
  const { onlyIf } = story.trigger;
  return {
    alert,
    app: item && !item.builtIn ? item.module.name : "",
    // Without its app a trigger is only an event's id, so the name it was saved under says more.
    trigger: item ? story.trigger.label : String(alert.tree.workflow?.name || story.trigger.label),
    narrowedTo: [...settings.map((part) => part.text), ...(onlyIf ? [`only if ${onlyIf}`] : [])].join(", "),
    gist: gistOf(story.steps),
    sentence: tell(story)
      .map((piece) => piece.text)
      .join(""),
  };
}

/** A to Z by what starts them. Alerts with the same trigger go from the smallest amount up. */
function compareRows(a: AlertRow<SavedAlert>, b: AlertRow<SavedAlert>): number {
  return (
    a.trigger.localeCompare(b.trigger) ||
    smallestAmount(a.alert) - smallestAmount(b.alert) ||
    a.narrowedTo.localeCompare(b.narrowedTo) ||
    a.sentence.localeCompare(b.sentence) ||
    a.alert.id.localeCompare(b.alert.id)
  );
}

/** One without an amount plays for any of them, so it goes first. */
function smallestAmount({ tree }: SavedAlert): number {
  const amounts = tree.trigger.conditions.flatMap(({ value }) => value).filter((value) => typeof value === "number");
  return amounts.length > 0 ? Math.min(...amounts) : Number.MIN_SAFE_INTEGER;
}

/** Its first steps, with a choice where a condition picks between two. Look-ups do nothing a viewer sees. */
export function gistOf(stops: readonly Stop[]): Gist {
  const steps: GistStep[] = [];
  let shown = 0;
  for (const stop of stops.filter(isSeen)) {
    if (shown >= GIST_STEPS) {
      break;
    }
    const options = stop.yes ? firstOfEach(stop) : [stop];
    if (options.length > 0) {
      steps.push({ options, sometimes: stop.yes !== undefined && options.length === 1 });
      shown += options.length;
    }
  }
  return { steps, more: countSteps(stops) - shown };
}

/** The first thing each side of a condition does. A side that starts with another condition is left to "more". */
function firstOfEach({ yes = [], no = [] }: Stop): Stop[] {
  return [yes.find(isSeen), no.find(isSeen)].filter((stop) => stop !== undefined).filter((stop) => !stop.yes);
}

function countSteps(stops: readonly Stop[]): number {
  return stops
    .filter(isSeen)
    .reduce((count, stop) => count + (stop.yes ? countSteps(stop.yes) + countSteps(stop.no ?? []) : 1), 0);
}

function isSeen(stop: Stop): boolean {
  return stop.kind !== "lookup";
}
