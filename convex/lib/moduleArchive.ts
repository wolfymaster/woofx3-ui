import { formatStorageBytes } from "./hostedStorage";

/** The largest module archive an engine admin may upload, whatever the plan: module code is small, and the upload goes to shared Convex storage before any plan check can see it. */
export const MODULE_ARCHIVE_MAX_BYTES = 50 * 1024 * 1024;

/** Why an archive of `size` bytes is refused, or null when it fits. */
export function moduleArchiveRefusal(size: number): string | null {
  if (size > MODULE_ARCHIVE_MAX_BYTES) {
    return `This module is ${formatStorageBytes(size)}; module uploads are limited to ${formatStorageBytes(MODULE_ARCHIVE_MAX_BYTES)}.`;
  }
  return null;
}
