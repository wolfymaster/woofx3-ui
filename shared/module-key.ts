/**
 * The bare module key: the first segment of an installed module's versioned key.
 *
 * A module is installed under a key carrying its version and content hash
 * (`woofx3_twitch:0.1.1:eb5e20f`). Engine records that belong to a module name
 * it by its bare key instead (`createdByRef: "woofx3_twitch"`), because a
 * trigger keeps working across module upgrades.
 */
export function bareModuleKey(moduleKey: string | undefined): string | undefined {
  return moduleKey?.split(":")[0] || undefined;
}

/** The engine's `createdByType` for a module that ships with it. */
const BUILT_IN_CREATOR = "SYSTEM";

/** Whether an installed module ships with the engine, from who the engine says installed it. */
export function isBuiltInModule(module: { createdByType: string }): boolean {
  return module.createdByType === BUILT_IN_CREATOR;
}
