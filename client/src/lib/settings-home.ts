/**
 * Where a streamer edits an installed item's settings in the new store:
 * the Platforms page, the Schedules or Commands page, beside its widget in the
 * scene editor, or its own page in the Library.
 */
export type SettingsHome = "platforms" | "schedules" | "commands" | "scene" | "library";

/** The most specific entry that covers a word wins, so timed messages leave the rest of chat. */
const HOMES: ReadonlyArray<readonly [entry: string, home: SettingsHome]> = [
  ["chat.timers", "schedules"],
  ["chat", "commands"],
  ["platform", "platforms"],
  ["overlay", "scene"],
];

function homeOf(word: string): SettingsHome | null {
  const name = word.trim().toLowerCase();
  return HOMES.find(([entry]) => name === entry || name.startsWith(`${entry}.`))?.[1] ?? null;
}

/**
 * One home per item, from what its manifest already says: its taxonomy, else
 * its category. Anything unknown gets its Library page, which every installed
 * item has, so no item is left without a place for its settings.
 */
export function settingsHome(manifest: Record<string, unknown> | null): SettingsHome {
  const taxonomy = Array.isArray(manifest?.taxonomy) ? manifest.taxonomy : [];
  const words = [...taxonomy, manifest?.category].filter((word): word is string => typeof word === "string");
  const home = words.map(homeOf).find((found) => found !== null) ?? "library";
  const hasWidget = Array.isArray(manifest?.widgets) && manifest.widgets.length > 0;
  return home === "scene" && !hasWidget ? "library" : home;
}
