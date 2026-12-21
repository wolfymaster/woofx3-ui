/** The bounds of the storage setting "Largest upload (MB)". */
export const MIN_MAX_FILE_SIZE_MB = 1;
/** Five GiB: well past any asset a streamer uploads, and far below what overflows a byte count. */
export const MAX_MAX_FILE_SIZE_MB = 5120;

/** Why a "Largest upload" value can't be saved, or null when it can. */
export function maxFileSizeProblem(value: unknown): string | null {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < MIN_MAX_FILE_SIZE_MB ||
    value > MAX_MAX_FILE_SIZE_MB
  ) {
    return `Largest upload must be a whole number from ${MIN_MAX_FILE_SIZE_MB} to ${MAX_MAX_FILE_SIZE_MB} MB.`;
  }
  return null;
}
