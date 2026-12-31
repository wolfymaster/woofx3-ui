import type { EngineInfo, EngineModuleSummary, Workflow } from "@woofx3/api";
import { alertWidgetNamesOf, DEFAULT_ALERT_WIDGET_NAME, placedWidgetsOf } from "./alert-widgets";
import { parseSceneWidgets } from "./scene-serialization";
import { fillTokens, STARTER_ACTION_REFS, type StarterPack, type StarterWorkflowItem } from "./starter-packs";
import { stableWidgetId, widgetCanonicalKey } from "./widget-key";

/**
 * What a brand new streamer starts with, so an alert plays on their overlay
 * before they open an editor: one scene, a few alerts and a dashboard panel.
 * Data plus the steps every delivery shares; Convex's setup apply and the
 * direct gateway each run it through their own engine connection and ledger.
 *
 * Everything here is seeded once. Something the streamer deleted stays deleted.
 */

export const DEFAULT_OVERLAY_SCENE_NAME = "Default Browser Overlay";
export const DEFAULT_OVERLAY_CANVAS = { width: 1920, height: 1080 } as const;

/** The scene's alert widget: the top right corner of the canvas. */
export const DEFAULT_ALERT_WIDGET_BOX = { x: 1240, y: 40, width: 640, height: 360 } as const;

export const DEFAULT_ALERTS_PACK_ID = "default-alerts";

/** The first release of the bundled woofx3 module to ship the default alert images as SVG. */
const FIRST_MODULE_WITH_IMAGES = { major: 0, minor: 46 } as const;

const WOOFX3_MODULE_ID = "woofx3";

/** Must be a widget of the bundled woofx3 module's alert surface. */
const IMAGE_WIDGET_ID = "woofx3:widget:image";
const TEXT_WIDGET_ID = "woofx3:widget:text";

/** How long a default alert plays, in seconds. The image has no length of its own, so the text sets it. */
const ALERT_SECONDS = 5;
const ENTER_MS = 400;
const EXIT_MS = 400;

/** Must match the SVG files in the module's widgets/image/defaults folder. */
export type DefaultAlertArt =
  | "follow"
  | "cheer"
  | "sub"
  | "resub"
  | "gift"
  | "community-gift"
  | "upgrade"
  | "pay-it-forward";

/** The first dashboard panel: macro pad docked left, Events in the middle, channel controls right. */
export const DEFAULT_DASHBOARD_LAYOUT_ID = "dock-activity-controls";
export const DEFAULT_DASHBOARD_WIDGETS = [
  { zoneId: "0-0", slotId: "0-0:macro-pad", type: "macro-pad" },
  { zoneId: "0-1", slotId: "0-1:events", type: "events" },
  { zoneId: "0-2", slotId: "0-2:pinned", type: "pinned" },
  { zoneId: "0-2", slotId: "0-2:shoutout", type: "shoutout" },
  { zoneId: "0-2", slotId: "0-2:announcement", type: "announcement" },
] as const;

/**
 * Where an image ships inside the installed module. Must match the module's
 * widgets/image/defaults folder in the woofx3 repository, which is what the
 * engine serves under /assets/modules.
 */
export function defaultAlertImageUrl(imagesBaseUrl: string, art: DefaultAlertArt): string {
  return `${imagesBaseUrl}/${art}.svg`;
}

/**
 * The URL the bundled module's default images live under, or null when the
 * installed module is too old to have them. An image the engine would answer
 * 404 for is worse than an alert with only text.
 */
export function defaultAlertImagesBaseUrl(
  info: Pick<EngineInfo, "overlayPublicUrl">,
  modules: readonly Pick<EngineModuleSummary, "moduleId" | "moduleKey">[]
): string | null {
  const row = modules.find((module) => module.moduleId === WOOFX3_MODULE_ID);
  if (row === undefined) {
    throw new Error("woofx3 does not list its own module yet.");
  }
  const [, version, hash] = row.moduleKey.split(":");
  if (version === undefined || !hash) {
    throw new Error(`The woofx3 module's key "${row.moduleKey}" has no version and hash.`);
  }
  const [major, minor] = version.split(".").map(Number);
  if (
    major === undefined ||
    minor === undefined ||
    !Number.isInteger(major) ||
    !Number.isInteger(minor) ||
    major < FIRST_MODULE_WITH_IMAGES.major ||
    (major === FIRST_MODULE_WITH_IMAGES.major && minor < FIRST_MODULE_WITH_IMAGES.minor)
  ) {
    return null;
  }
  const origin = info.overlayPublicUrl.replace(/\/+$/, "");
  if (origin === "") {
    throw new Error("woofx3 does not report its overlay address yet.");
  }
  return `${origin}/assets/modules/${WOOFX3_MODULE_ID}/${hash}/widgets/image/defaults`;
}

function placement(widget: string, name: string, z: string, box: Box, settings: Record<string, unknown>) {
  return { widget, name, z, ...box, settings, visible: true, rotation: 0, opacity: 1, locked: false, extra: {} };
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function enter(target: string, order: string, kind: string) {
  return {
    type: "transition",
    kind,
    target,
    order,
    timing: { anchor: "enter", offsetMs: 0, durationMs: ENTER_MS, easing: "ease-out" },
    params: { phase: "in" },
  };
}

function exit(target: string, order: string) {
  return {
    type: "transition",
    kind: "fade",
    target,
    order,
    timing: { anchor: "exit", offsetMs: 0, durationMs: EXIT_MS, easing: "ease-in" },
    params: { phase: "out" },
  };
}

// The alert widget scales its composition to fit, so the canvas is the widget's
// own size and aspect, not the scene's: on a 1920x1080 canvas the layers would
// shrink to a third of what is authored here.
function alertComposition(text: string, art: DefaultAlertArt, imagesBaseUrl: string | null): Record<string, unknown> {
  const { width, height } = DEFAULT_ALERT_WIDGET_BOX;
  const textLayer = (box: Box) =>
    placement(TEXT_WIDGET_ID, "Text", "a2", box, {
      text,
      color: "#ffffff",
      fontSize: 40,
      align: "center",
      duration: ALERT_SECONDS,
    });
  const layout = { width, height };
  if (imagesBaseUrl === null) {
    return {
      layout,
      widgets: { text: textLayer({ x: 0, y: height / 3, width, height: height / 3 }) },
      behaviors: { "text-in": enter("text", "a0", "fade"), "text-out": exit("text", "a1") },
    };
  }
  const name = `${art}.svg`;
  return {
    layout,
    widgets: {
      image: placement(
        IMAGE_WIDGET_ID,
        "Image",
        "a1",
        { x: 170, y: 0, width: 300, height: 260 },
        {
          src: { source: "url", name, url: defaultAlertImageUrl(imagesBaseUrl, art), type: "image" },
          fit: "contain",
          duration: 0,
        }
      ),
      text: textLayer({ x: 0, y: 260, width, height: 100 }),
    },
    behaviors: {
      "image-in": enter("image", "a0", "pop"),
      "image-out": exit("image", "a1"),
      "text-in": enter("text", "a2", "fade"),
      "text-out": exit("text", "a3"),
    },
  };
}

interface DefaultAlertSpec extends Pick<StarterWorkflowItem, "id" | "name" | "description" | "trigger" | "tokens"> {
  text: string;
  art: DefaultAlertArt;
}

function alertItem(spec: DefaultAlertSpec, imagesBaseUrl: string | null): StarterWorkflowItem {
  const { text, art, ...item } = spec;
  return {
    ...item,
    kind: "workflow",
    steps: [
      {
        kind: "action",
        id: "play-alert",
        label: "Play the alert",
        action: STARTER_ACTION_REFS.alert,
        parameters: { layout: { object: alertComposition(text, art, imagesBaseUrl) } },
      },
    ],
  };
}

/** One event for every way a sub happens, once per occurrence, whatever the platform. */
const SUBSCRIPTION_TRIGGER = { event: "subscription.received", sinceEngineUpdate: true } as const;

const DEFAULT_ALERT_SPECS: readonly DefaultAlertSpec[] = [
  {
    id: "follow",
    name: "Follow alert",
    description: "Shows new followers on your overlay.",
    trigger: { event: "follow.received", label: "Someone follows you" },
    tokens: { user: "${trigger.data.userName}" },
    text: "{user} just followed!",
    art: "follow",
  },
  {
    id: "sub",
    name: "Sub alert",
    description: "Shows new subscribers on your overlay. Gifted subs show through their gifter instead.",
    trigger: {
      ...SUBSCRIPTION_TRIGGER,
      label: "Someone subscribes",
      conditions: [
        { path: "isGift", operator: "eq", value: false },
        { path: "months", operator: "lte", value: 1 },
      ],
    },
    tokens: { user: "${trigger.data.userName}" },
    text: "{user} just subscribed!",
    art: "sub",
  },
  {
    id: "resub",
    name: "Resub alert",
    description: "Shows resubs shared in chat on your overlay.",
    trigger: {
      ...SUBSCRIPTION_TRIGGER,
      label: "Someone shares a resub",
      conditions: [
        { path: "isGift", operator: "eq", value: false },
        { path: "months", operator: "gt", value: 1 },
      ],
    },
    tokens: { user: "${trigger.data.userName}", months: "${trigger.data.months}" },
    text: "{user} resubscribed for {months} months!",
    art: "resub",
  },
  {
    id: "gift",
    name: "Gifted subs alert",
    description: "Shows gifted subs on your overlay, once for the whole gift.",
    trigger: {
      ...SUBSCRIPTION_TRIGGER,
      label: "Someone gifts subs",
      conditions: [{ path: "isGift", operator: "eq", value: true }],
    },
    tokens: {
      user: "${trigger.data.isAnonymous ? 'An anonymous gifter' : trigger.data.userName}",
      count: "${trigger.data.amount}",
      subUnit: "${trigger.data.amount > 1 ? 'subs' : 'sub'}",
    },
    text: "{user} gifted {count} {subUnit}!",
    art: "community-gift",
  },
  {
    id: "prime-upgrade",
    name: "Prime upgrade alert",
    description: "Shows a Prime sub turned into a paid one.",
    trigger: { event: "subscription.prime_upgraded", label: "Someone upgrades a Prime sub" },
    tokens: { user: "${trigger.data.chatterName}" },
    text: "{user} upgraded their Prime sub!",
    art: "upgrade",
  },
  {
    id: "gift-upgrade",
    name: "Gift upgrade alert",
    description: "Shows a gifted sub the viewer now pays for themselves.",
    trigger: { event: "subscription.gift_upgraded", label: "Someone keeps a gifted sub" },
    tokens: {
      user: "${trigger.data.chatterName}",
      gifter: "${trigger.data.isGifterAnonymous ? 'an anonymous gifter' : trigger.data.gifterName}",
    },
    text: "{user} is keeping the sub from {gifter}!",
    art: "upgrade",
  },
  {
    id: "pay-it-forward",
    name: "Pay it forward alert",
    description: "Shows a viewer gifting a sub on after receiving one.",
    trigger: { event: "subscription.gift_forwarded", label: "Someone pays a gifted sub forward" },
    tokens: {
      user: "${trigger.data.chatterName}",
      gifter: "${trigger.data.isGifterAnonymous ? 'an anonymous gifter' : trigger.data.gifterName}",
    },
    text: "{user} paid forward the gift from {gifter}!",
    art: "pay-it-forward",
  },
  {
    id: "bits",
    name: "Bits alert",
    description: "Shows cheers on your overlay.",
    trigger: { event: "bits.cheered", label: "Someone cheers bits" },
    tokens: {
      user: "${trigger.data.isAnonymous ? 'An anonymous cheerer' : trigger.data.userName}",
      bits: "${trigger.data.amount}",
      bitUnit: "${trigger.data.amount > 1 ? 'bits' : 'bit'}",
    },
    text: "{user} cheered {bits} {bitUnit}!",
    art: "cheer",
  },
];

/**
 * The default alerts, each its own workflow. New subs, resubs and gifts share
 * one trigger under conditions that never overlap; both upgrades and a gift
 * paid forward have their own.
 * `imagesBaseUrl` null leaves the image layers out.
 */
export function defaultAlertsPack(imagesBaseUrl: string | null): StarterPack {
  return {
    id: DEFAULT_ALERTS_PACK_ID,
    name: "Default alerts",
    why: "An alert for follows, cheers and every kind of sub from the first minute.",
    fields: [],
    items: DEFAULT_ALERT_SPECS.map((spec) => alertItem(spec, imagesBaseUrl)),
  };
}

/** By alert id, the platform events that fire for the same sub as its trigger: a workflow on one covers the alert. */
const REPLACED_EVENTS: Readonly<Record<string, readonly string[]>> = {
  sub: ["subscription.started"],
  resub: ["subscription.renewed"],
  gift: ["subscription.started", "subscription.gifted"],
};

/** The seed's alerts by id and trigger, the same whether or not the images are included. */
export const DEFAULT_ALERT_ITEMS: readonly Pick<StarterWorkflowItem, "id" | "name" | "trigger">[] = DEFAULT_ALERT_SPECS;

/**
 * The pack without the alerts whose event already starts a workflow on the
 * engine, and the ids of those left out. The engine merges workflows on the
 * same event into one list of steps, so a default added beside the streamer's
 * own alert would play with it on every event. Any workflow counts, paused or
 * conditioned, because the streamer already chose what that event does, and so
 * does one on a platform event the alert's trigger stands for. The
 * seed's own workflows (`seededWorkflowIds`) never count, since several
 * defaults share an event under different conditions.
 */
export function defaultAlertsToInstall(
  pack: StarterPack,
  workflows: readonly Pick<Workflow, "id" | "definition">[],
  seededWorkflowIds: ReadonlySet<string>
): { pack: StarterPack; coveredItemIds: string[] } {
  const events = new Set<string>();
  for (const workflow of workflows) {
    const trigger = workflow.definition?.trigger;
    if (trigger?.type === "event" && !seededWorkflowIds.has(workflow.id)) {
      events.add(trigger.event);
    }
  }
  const covered = (item: StarterPack["items"][number]) =>
    item.kind === "workflow" &&
    [item.trigger.event, ...(REPLACED_EVENTS[item.id] ?? [])].some((event) => events.has(event));
  return {
    pack: { ...pack, items: pack.items.filter((item) => !covered(item)) },
    coveredItemIds: pack.items.filter(covered).map((item) => item.id),
  };
}

/** What each picture is called where designs are picked. */
const ART_NAMES: Readonly<Record<DefaultAlertArt, string>> = {
  follow: "Follow",
  cheer: "Cheer",
  sub: "Sub",
  resub: "Resub",
  gift: "Gift",
  "community-gift": "Gift bomb",
  upgrade: "Upgrade",
  "pay-it-forward": "Pay it forward",
};

/**
 * Every default alert's look, for an alert on any event. The defaults made for `event` come
 * first with their own text, and the other pictures follow with `text`. Without the images
 * there is only text to show.
 */
export function readyMadeAlerts(
  event: string,
  text: string,
  imagesBaseUrl: string | null
): { id: string; name: string; layout: Record<string, unknown> }[] {
  const own = DEFAULT_ALERT_SPECS.filter((spec) => spec.trigger.event === event).map((spec) => ({
    id: spec.id,
    name: ART_NAMES[spec.art],
    art: spec.art,
    text: fillTokens(spec.text, spec.tokens),
  }));
  const used = new Set(own.map(({ art }) => art));
  const others = (Object.keys(ART_NAMES) as DefaultAlertArt[])
    .filter((art) => !used.has(art))
    .map((art) => ({ id: `art-${art}`, name: ART_NAMES[art], art, text: own[0]?.text ?? text }));
  const designs = [...own, ...others].map(({ art, text, ...design }) => ({
    ...design,
    layout: alertComposition(text, art, imagesBaseUrl),
  }));
  return imagesBaseUrl === null ? designs.slice(0, 1).map((design) => ({ ...design, name: "Just text" })) : designs;
}

/** The engine calls the seed makes, satisfied by either delivery's engine connection. */
export interface DefaultSeedEngine {
  getEngineInfo(): PromiseLike<Pick<EngineInfo, "overlayPublicUrl">>;
  listEngineModules(): PromiseLike<Pick<EngineModuleSummary, "moduleId" | "moduleKey">[]>;
  getAvailableWidgets(): PromiseLike<{
    widgets: { id: string; manifestId: string; createdByRef: string; name: string; hostsSurface: string }[];
  }>;
  /**
   * The whole stored scenes. `getScenes` will not do: it answers each widget as
   * an id and a box, without the canonical id and settings that identify it.
   */
  listSceneSnapshots(): PromiseLike<{ scenes: { id: string; name: string; widgetsJson: string }[] }>;
  createScene(scene: { name: string; widgetsJson: string; layoutJson: string }): PromiseLike<{ id: string }>;
  /** Every workflow on the engine, whatever made it. */
  listWorkflows(): PromiseLike<readonly Pick<Workflow, "id" | "definition">[]>;
}

export type DefaultSeedItemStatus = "installed" | "pending" | "failed";

/** What seeding the scene has come to. Once an id is recorded it is never looked at again. */
export interface DefaultSceneOutcome {
  status: DefaultSeedItemStatus;
  engineSceneId?: string;
  error?: string;
}

/**
 * The default scene as the engine's create takes it, around the engine's alert
 * widget. `canonicalId` is what the scene manager parses a placement by; a
 * widget's database row id is not one, and a placement holding it is dropped.
 */
export function defaultSceneInput(
  alertWidget: { canonicalId: string; name: string },
  name: string = DEFAULT_OVERLAY_SCENE_NAME
): {
  name: string;
  widgetsJson: string;
  layoutJson: string;
} {
  const { x, y, width, height } = DEFAULT_ALERT_WIDGET_BOX;
  return {
    name,
    widgetsJson: JSON.stringify([
      {
        id: "w-default-alerts",
        widgetCanonicalId: alertWidget.canonicalId,
        name: alertWidget.name,
        position: { x, y },
        size: { width, height },
        rotation: 0,
        opacity: 1,
        zIndex: 1,
        locked: false,
        visible: true,
        settings: { name: DEFAULT_ALERT_WIDGET_NAME },
      },
    ]),
    layoutJson: JSON.stringify({ ...DEFAULT_OVERLAY_CANVAS, backgroundColor: "transparent" }),
  };
}

/**
 * The default scene's name, numbered past any scene already holding it: the
 * engine refuses a second scene of one name, and a streamer's own scene called
 * this has no widget for the seed to adopt, so retrying would never get past it.
 */
export function freeDefaultSceneName(sceneNames: readonly string[]): string {
  const taken = new Set(sceneNames);
  if (!taken.has(DEFAULT_OVERLAY_SCENE_NAME)) {
    return DEFAULT_OVERLAY_SCENE_NAME;
  }
  for (let n = 2; ; n++) {
    const candidate = `${DEFAULT_OVERLAY_SCENE_NAME} ${n}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}

/**
 * Puts the default scene on the engine, or finds what stands in for it: a
 * scene that already has the default alert widget, whether the streamer made
 * it or a run died after creating it and before recording the id. Finds it
 * by the widget, not by the scene's name, which streamers change.
 */
export async function seedDefaultScene(engine: DefaultSeedEngine): Promise<DefaultSceneOutcome> {
  const { widgets } = await engine.getAvailableWidgets();
  const alertWidgets = widgets
    .filter((widget) => widget.hostsSurface === "alert")
    .map((widget) => ({ canonicalId: widgetCanonicalKey(widget), name: widget.name }))
    .filter((widget) => stableWidgetId(widget.canonicalId) !== undefined);
  const alertWidget = alertWidgets[0];
  if (alertWidget === undefined) {
    return { status: "pending", error: "woofx3 has not registered its alert widget yet." };
  }
  const alertWidgetIds = new Set(alertWidgets.map((widget) => widget.canonicalId));
  const { scenes } = await engine.listSceneSnapshots();
  const existing = scenes.find((scene) =>
    alertWidgetNamesOf(placedWidgetsOf(parseSceneWidgets(scene.widgetsJson)), alertWidgetIds).has(
      DEFAULT_ALERT_WIDGET_NAME
    )
  );
  if (existing !== undefined) {
    return { status: "installed", engineSceneId: existing.id };
  }
  const name = freeDefaultSceneName(scenes.map((scene) => scene.name));
  const created = await engine.createScene(defaultSceneInput(alertWidget, name));
  return { status: "installed", engineSceneId: created.id };
}

/** Resolves where the images are, or null to seed the alerts with text alone. */
export async function readDefaultAlertImages(engine: DefaultSeedEngine): Promise<string | null> {
  const [info, modules] = await Promise.all([engine.getEngineInfo(), engine.listEngineModules()]);
  return defaultAlertImagesBaseUrl(info, modules);
}

/** How a seeded alert's install came out, from the starter pack installers' outcome word. */
export function defaultAlertStatus(outcome: string): DefaultSeedItemStatus {
  if (outcome === "installed" || outcome === "already-installed") {
    return "installed";
  }
  return outcome === "failed" || outcome === "conflict" ? "failed" : "pending";
}
