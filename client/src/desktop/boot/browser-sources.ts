import type { Woofx3EngineApi } from "@woofx3/api";
import { createEngineBrowserSession, type RpcTarget } from "@woofx3/api/client";
import type { Clock } from "@/lib/engine-session/deps";
import type { ReadySession } from "./boot-screen";

/**
 * How long listing the browser sources may take. The engine answers from its own database once it is up, so a
 * wait this long means it is not answering.
 */
export const SOURCE_LIST_TIMEOUT_MS = 10_000;

/** The status of an overlay token OBS may still load. Must match the engine's overlay token statuses. */
const ACTIVE_TOKEN = "active";

/** A browser source OBS loads: a scene's overlay address. */
export interface BrowserSource {
  sceneName: string;
  url: string;
}

/** The fields of an overlay token the list reads, as the engine's `listOverlayTokens` returns them. */
export interface OverlayTokenRow {
  sceneId: string;
  status: string;
  url: string;
}

/** The fields of a scene the list reads, as the engine's `listSceneSnapshots` returns them. */
export interface SceneRow {
  id: string;
  kind: string;
  name: string;
}

/**
 * Every address a browser source may load: each scene's active overlay URLs, named by their scene, in scene
 * order. Alerts and revoked tokens have none.
 */
export function browserSourcesFrom(tokens: readonly OverlayTokenRow[], scenes: readonly SceneRow[]): BrowserSource[] {
  const sceneNames = new Map(scenes.filter((scene) => scene.kind === "scene").map((scene) => [scene.id, scene.name]));
  return tokens
    .filter((token) => token.status === ACTIVE_TOKEN && sceneNames.has(token.sceneId))
    .map((token) => ({ sceneName: sceneNames.get(token.sceneId) ?? token.sceneId, url: token.url }))
    .sort((a, b) => a.sceneName.localeCompare(b.sceneName) || a.url.localeCompare(b.url));
}

/** Every source as one text to paste: its scene's name, then its address, one source per line. */
export function formatSourceList(sources: readonly BrowserSource[]): string {
  return sources.map((source) => `${source.sceneName}: ${source.url}`).join("\n");
}

/**
 * Asks the engine `session` names for its browser sources, over the same API the dashboard reads overlay URLs
 * from. Rejects when the engine refuses or does not answer within `SOURCE_LIST_TIMEOUT_MS`.
 */
export async function loadBrowserSources(session: ReadySession, clock: Clock): Promise<BrowserSource[]> {
  const engine = createEngineBrowserSession<RpcTarget & Woofx3EngineApi>(
    session.apiUrl,
    session.clientId,
    session.clientSecret
  );
  let cancelTimeout: () => void = () => {};
  const timedOut = new Promise<never>((_, reject) => {
    cancelTimeout = clock.schedule(SOURCE_LIST_TIMEOUT_MS, () => {
      reject(new Error("woofx3 did not answer in time."));
    });
  });
  try {
    const [tokens, { scenes }] = await Promise.race([
      Promise.all([engine.api.listOverlayTokens(), engine.api.listSceneSnapshots()]),
      timedOut,
    ]);
    return browserSourcesFrom(tokens, scenes);
  } finally {
    cancelTimeout();
    engine.dispose();
  }
}
