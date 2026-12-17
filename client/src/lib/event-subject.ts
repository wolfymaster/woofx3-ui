import { isPlatformId, type PlatformId } from "@woofx3/api/platform-gateway.gen";
import type { DataShapeField } from "@woofx3/api/ui-schema";
import { Catalog, classify, EVENT_SOURCES } from "@woofx3/eventrules";

/** The viewer an event is about, on the platform it happened on. */
export interface EventSubject {
  platform: PlatformId;
  viewer: { id: string; login: string | null };
}

const CATALOG = Catalog.static();

/**
 * The viewer behind an event, read the way the engine reads it: the actor
 * paths and platform the event rules name for the type. A type the rules give
 * no actor (a module's, or one the rules do not cover) falls back to the
 * identity its trigger marks in `emits`, on the platform the event arrived
 * from, and failing that to the first viewer the payload names by convention
 * (see `conventionalSubject`). Null for an anonymous event, one that names no
 * viewer (a hype train), or one whose platform this build has no gateway for.
 * `platform` is the platform id the event frame names, when the log or push said; not the display label of its origin.
 */
export function eventSubject(
  event: { type: string | null; data: unknown },
  platform: string | null,
  emits: readonly DataShapeField[] = []
): EventSubject | null {
  if (event.type === null) {
    return null;
  }
  // A platform this build has no gateway for says nothing about where the viewer is.
  const knownPlatform = isPlatformId(platform) ? platform : "";
  const facts = classify(CATALOG, { type: event.type, platform: knownPlatform, data: event.data });
  const typePlatform = EVENT_SOURCES.find((source) => source.type === event.type)?.platform ?? null;
  if (facts.ok && facts.value.actor !== null) {
    const viewerPlatform = facts.value.platform ?? facts.value.entry?.tallyPlatform ?? typePlatform;
    return isPlatformId(viewerPlatform) ? { platform: viewerPlatform, viewer: facts.value.actor } : null;
  }
  // The rules name an actor path but the payload withheld it: an anonymous viewer stays anonymous.
  if (facts.ok && facts.value.entry?.actor) {
    return null;
  }
  const factsPlatform = facts.ok
    ? (facts.value.platform ?? facts.value.entry?.tallyPlatform ?? typePlatform)
    : typePlatform;
  const viewerPlatform = [platform, factsPlatform].find(isPlatformId) ?? null;
  if (viewerPlatform === null) {
    return null;
  }
  // A trigger that declares an identity is final, so a withheld one is not guessed from other fields.
  if (emits.some((field) => field.identity !== undefined)) {
    return declaredSubject(event.data, viewerPlatform, emits);
  }
  return conventionalSubject(event.data, viewerPlatform);
}

const ID_SUFFIX = "Id";
const NAME_SUFFIXES = ["Name", "Login"];

/**
 * The first viewer a payload names by the engine's field convention: `<who>Id`
 * beside `<who>Name` or `<who>Login` (`chatterId`, `gifterId`, `userId`), so a
 * new event type needs no list entry. A `<who>` naming a broadcaster is the
 * channel, not a viewer. Anonymity is `<who>IsAnonymous`, `is<Who>Anonymous`
 * or a bare `isAnonymous`; an anonymous pair is skipped.
 */
function conventionalSubject(data: unknown, platform: PlatformId): EventSubject | null {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return null;
  }
  const fields = data as Record<string, unknown>;
  for (const key of Object.keys(fields)) {
    if (!key.endsWith(ID_SUFFIX)) {
      continue;
    }
    const who = key.slice(0, -ID_SUFFIX.length);
    const id = fields[key];
    if (who === "" || /broadcaster|channel/i.test(who) || typeof id !== "string" || id === "") {
      continue;
    }
    const cap = who[0].toUpperCase() + who.slice(1);
    if ([`${who}IsAnonymous`, `is${cap}Anonymous`, "isAnonymous"].some((flag) => fields[flag] === true)) {
      continue;
    }
    const login = NAME_SUFFIXES.map((suffix) => fields[who + suffix]).find((v) => typeof v === "string" && v !== "");
    if (login === undefined) {
      continue;
    }
    return { platform, viewer: { id, login: login as string } };
  }
  return null;
}

/** The viewer named by the first identity a trigger marks in `emits`, when the payload holds it. */
function declaredSubject(data: unknown, platform: PlatformId, emits: readonly DataShapeField[]): EventSubject | null {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return null;
  }
  for (const field of emits) {
    if (field.identity === undefined || field.type !== "string") {
      continue;
    }
    if (field.anonymousWhen && valueAt(data, field.anonymousWhen) === true) {
      return null;
    }
    const id = valueAt(data, field.path);
    if (typeof id !== "string" || id === "") {
      continue;
    }
    const login = field.displayName ? valueAt(data, field.displayName) : null;
    return { platform, viewer: { id, login: typeof login === "string" && login !== "" ? login : null } };
  }
  return null;
}

function valueAt(data: object, path: string): unknown {
  let value: unknown = data;
  for (const key of path.split(".")) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return undefined;
    }
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

/** The text around the first mention of a viewer's login, or null when the text does not name them. */
export function splitAtViewer(text: string, login: string): { before: string; after: string } | null {
  const at = login === "" ? -1 : text.indexOf(login);
  return at === -1 ? null : { before: text.slice(0, at), after: text.slice(at + login.length) };
}
