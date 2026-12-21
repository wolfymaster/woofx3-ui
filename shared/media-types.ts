/**
 * The files the Media library takes: images, sounds and videos. The engine files an
 * upload by the prefix of its content type, so the same prefixes decide what is allowed.
 */
export const MEDIA_CONTENT_TYPE_PREFIXES = ["image/", "audio/", "video/"] as const;

/** The file picker's `accept` value for the types above. */
export const MEDIA_ACCEPT = MEDIA_CONTENT_TYPE_PREFIXES.map((prefix) => `${prefix}*`).join(",");

export const MEDIA_ONLY_MESSAGE = "Only images, sounds and videos can be uploaded.";

export function isMediaContentType(contentType: string): boolean {
  const type = contentType.trim().toLowerCase();
  return MEDIA_CONTENT_TYPE_PREFIXES.some((prefix) => type.startsWith(prefix));
}
