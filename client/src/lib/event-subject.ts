import { isPlatformId, type PlatformId } from "@woofx3/api/platform-gateway.gen";
import { Catalog, classify } from "@woofx3/eventrules";

/** The viewer an event is about, on the platform it happened on. */
export interface EventSubject {
  platform: PlatformId;
  viewer: { id: string; login: string | null };
}

const CATALOG = Catalog.static();

/**
 * The viewer behind an event, read the way the engine reads it: the actor
 * paths and platform the event rules name for the type, never a guess at the
 * payload. Null for an event with no actor (a hype train, a chat line), an
 * anonymous one, a type the rules do not know, or a platform this build has
 * no gateway for. `origin` is the platform the event arrived from when the
 * log or push said.
 */
export function eventSubject(
  event: { type: string | null; data: unknown },
  origin: string | null
): EventSubject | null {
  if (event.type === null) {
    return null;
  }
  // An origin that is a module, not a platform, says nothing about where the viewer is.
  const platform = isPlatformId(origin) ? origin : "";
  const facts = classify(CATALOG, { type: event.type, platform, data: event.data });
  if (!facts.ok || facts.value.actor === null) {
    return null;
  }
  const viewerPlatform = facts.value.platform ?? facts.value.entry?.tallyPlatform ?? null;
  if (!isPlatformId(viewerPlatform)) {
    return null;
  }
  return { platform: viewerPlatform, viewer: facts.value.actor };
}
