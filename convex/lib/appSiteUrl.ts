/**
 * Which app address an OAuth flow returns to. Several apps can share one
 * deployment (staging and a developer's local UI), so a flow names the origin
 * it started on. The redirect carries sign-in tokens, so only origins listed in
 * `ADDITIONAL_SITE_URLS` (comma separated) are honoured; anything else gets
 * `SITE_URL`.
 */
export function appSiteUrl(requestedOrigin: string | null | undefined): string {
  const siteUrl = process.env.SITE_URL;
  if (!siteUrl) {
    throw new Error("SITE_URL is not set");
  }
  const allowed = (process.env.ADDITIONAL_SITE_URLS ?? "").split(",").map((url) => url.trim().replace(/\/$/, ""));
  return requestedOrigin && allowed.includes(requestedOrigin) ? requestedOrigin : siteUrl;
}
