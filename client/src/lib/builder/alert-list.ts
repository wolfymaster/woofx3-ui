import type { Category } from "@woofx3/placement";
import { resolveCatalogTrigger } from "@/lib/workflow-node-label";
import type { TriggerNode, WorkflowTree } from "@/lib/workflow-tree";
import { type BuilderCatalog, type BuilderItem, isWithin } from "./catalog";
import { type Stop, storyOf, type ThingNames, tell } from "./sentence";

/** An alert someone has made. The page's own fields, such as whether it is on, travel with it. */
export interface SavedAlert {
  id: string;
  tree: WorkflowTree;
}

export interface AlertRow<A extends SavedAlert> {
  alert: A;
  /** What starts it. */
  trigger: string;
  /** What that is narrowed down to, such as "100 bits or more". Empty when nothing narrows it. */
  narrowedTo: string;
  gist: Gist;
  /** The whole alert in words. */
  sentence: string;
}

export interface AlertSection<A extends SavedAlert> {
  /**
   * `category` is a shared heading and `module` an app's own. `unlisted` holds alerts whose
   * trigger is no longer offered, so an alert never vanishes with the app it came from.
   */
  kind: "category" | "module" | "unlisted";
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
 * Every alert once, under the heading its trigger is found under when making a new one, in
 * the order those are offered. The order depends on nothing a person can switch, so no row
 * moves because it was turned off or tested.
 */
export function alertSections<A extends SavedAlert>(
  alerts: readonly A[],
  catalog: BuilderCatalog,
  namesOf: (alert: A) => ThingNames = () => ({})
): AlertSection<A>[] {
  const headings = headingsOf(catalog);
  const sections = new Map<string, AlertSection<A>>();
  for (const alert of alerts) {
    const heading = headingOf(alert.tree.trigger, catalog, headings);
    const key = `${heading.kind}:${heading.id}`;
    const section = sections.get(key) ?? { ...heading, rows: [] };
    section.rows.push(alertRow(alert, catalog, namesOf(alert)));
    sections.set(key, section);
  }
  const rank = ({ kind, id }: AlertSection<A>) =>
    kind === "category" ? headings.findIndex((category) => category.id === id) : headings.length;
  return [...sections.values()]
    .map((section) => ({ ...section, rows: section.rows.sort(compareRows) }))
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        Number(a.kind === "unlisted") - Number(b.kind === "unlisted") ||
        a.title.localeCompare(b.title)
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
        const said = plain(`${section.title} ${row.trigger} ${row.sentence}`);
        return words.every((word) => said.includes(word));
      }),
    }))
    .filter((section) => section.rows.length > 0);
}

function plain(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "");
}

type Heading = Pick<AlertSection<never>, "kind" | "id" | "title" | "icon">;

/** The shared trigger categories in reading order: each one, then what is inside it. */
function headingsOf({ layout: { categories } }: BuilderCatalog): Category[] {
  const under = (parent: Category["parent"]): Category[] =>
    categories
      .filter((category) => category.kind === "trigger" && category.parent === parent && !category.byModule)
      .flatMap((category) => [category, ...under(category.id)]);
  return under(null);
}

function headingOf(trigger: TriggerNode, catalog: BuilderCatalog, headings: readonly Category[]): Heading {
  const row = resolveCatalogTrigger(trigger, catalog.rows.triggers);
  const item = row && catalog.items.find((candidate) => candidate.row === row);
  if (!item) {
    return { kind: "unlisted", id: "", title: "" };
  }
  const category = headings.find(({ id }) => item.places.some((at) => at === id));
  if (category) {
    return { kind: "category", id: category.id, title: category.title, icon: category.icon };
  }
  return { kind: "module", id: item.module.id, title: item.module.name, icon: moduleIcon(item, catalog) };
}

function moduleIcon(item: BuilderItem, { layout: { categories } }: BuilderCatalog): string | undefined {
  return categories.find(
    (category) => category.byModule && item.places.some((at) => isWithin(categories, at, category.id))
  )?.icon;
}

function alertRow<A extends SavedAlert>(alert: A, catalog: BuilderCatalog, names: ThingNames): AlertRow<A> {
  const story = storyOf(alert.tree, catalog, names);
  const settings = story.trigger.parts.filter((part) => part.kind === "field" && part.state === "value");
  const { onlyIf } = story.trigger;
  const isOffered = resolveCatalogTrigger(alert.tree.trigger, catalog.rows.triggers) !== undefined;
  return {
    alert,
    // Without its app a trigger is only an event's id, so the name it was saved under says more.
    trigger: isOffered ? story.trigger.label : String(alert.tree.workflow?.name || story.trigger.label),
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
