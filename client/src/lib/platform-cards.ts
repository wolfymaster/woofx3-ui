import { type ManifestSettingField, parseManifestSettings } from "@shared/module-detail";
import type { InstalledModule } from "@/engine/types";
import { type Connection, needsAttention } from "@/lib/connection-status";
import { bareModuleKey, TWITCH_MODULE_ID } from "@/lib/module-key";
import { settingsHome } from "@/lib/settings-home";

/** One installed platform on the Platforms page. */
export interface PlatformCard {
  moduleId: string;
  name: string;
  description: string;
  /** Null when nothing reports whether the platform is connected, which is not the same as disconnected. */
  connection: Connection | null;
  /** Buttons that connect an account, shown without opening the settings. */
  connects: ManifestSettingField[];
  settings: ManifestSettingField[];
  /** The platform sends to an address the streamer pastes into it. */
  receives: boolean;
}

function hasWebhook(manifest: Record<string, unknown> | null): boolean {
  const triggers = Array.isArray(manifest?.triggers) ? manifest.triggers : [];
  return triggers.some((trigger) => trigger?.type === "webhook");
}

/**
 * The installed platforms: those that need attention first, then Twitch, then
 * the order given. Twitch has a card even without its module, because the
 * account link is made here either way.
 */
export function platformCards(
  modules: readonly InstalledModule[],
  connections: ReadonlyMap<string, Connection>
): PlatformCard[] {
  const cards = modules.flatMap((module): PlatformCard[] => {
    const moduleId = bareModuleKey(module.moduleKey);
    if (module.status !== "installed" || moduleId === undefined || settingsHome(module.manifest) !== "platforms") {
      return [];
    }
    const settings = parseManifestSettings(module.manifest);
    const isConnect = (field: ManifestSettingField) => field.action?.kind === "integration";
    return [
      {
        moduleId,
        name: module.name,
        description: module.description,
        connection: connections.get(moduleId) ?? null,
        connects: settings.filter(isConnect),
        settings: settings.filter((field) => !isConnect(field)),
        receives: hasWebhook(module.manifest),
      },
    ];
  });
  const twitch = cards.find((card) => card.moduleId === TWITCH_MODULE_ID) ?? {
    moduleId: TWITCH_MODULE_ID,
    name: "Twitch",
    description: "",
    connection: connections.get(TWITCH_MODULE_ID) ?? null,
    connects: [],
    settings: [],
    receives: false,
  };
  const ordered = [twitch, ...cards.filter((card) => card !== twitch)];
  const urgent = (card: PlatformCard) => card.connection !== null && needsAttention(card.connection.state);
  return [...ordered.filter(urgent), ...ordered.filter((card) => !urgent(card))];
}
