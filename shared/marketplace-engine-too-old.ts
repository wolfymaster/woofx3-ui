/**
 * The marketplace refuses a listing that needs a newer engine than the one
 * asking with `409 engine_too_old`. Its envelope carries only a code and a
 * message, so the two versions are read back out of the message, whose shape
 * is pinned by the marketplace's own tests:
 * `module "x" requires engine 0.90.0 or newer, but the engine is 0.88.0`.
 */

/** The error code the marketplace answers with. */
export const ENGINE_TOO_OLD_CODE = "engine_too_old";

const VERSIONS = /requires engine (\S+) or newer, but the engine is (\S+?)\s*$/;

const UNNAMED_VERSIONS_COPY =
  "This add-on needs a newer woofx3 than your engine is running. Update your engine, then try again.";

/** What to tell a streamer whose engine is too old for a listing, from the marketplace's message. */
export function engineTooOldMessage(marketplaceMessage: string): string {
  const match = VERSIONS.exec(marketplaceMessage);
  if (match === null) {
    return UNNAMED_VERSIONS_COPY;
  }
  return `This add-on needs woofx3 ${match[1]} or newer; your engine is on ${match[2]}.`;
}
