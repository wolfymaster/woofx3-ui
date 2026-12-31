import type { Logger } from "./logger";

/** Page addresses carry sign-in and checkout tokens in their query strings. */
function withoutQuery(uri: string): string {
  return uri.replace(/[?#].*$/, "");
}

/**
 * Logs each script or other source the page's content policy (deploy/Caddyfile) blocks or, while it is report-only,
 * would block; the same one is logged once per page load. The browser's own reporting is not used because it sends
 * the page's whole address.
 */
export function logPolicyViolations(target: EventTarget, logger: Pick<Logger, "warn">): void {
  const seen = new Set<string>();
  target.addEventListener("securitypolicyviolation", (event) => {
    const { effectiveDirective, blockedURI, sourceFile, disposition } = event as SecurityPolicyViolationEvent;
    const blocked = withoutQuery(blockedURI);
    const key = `${effectiveDirective} ${blocked}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    logger.warn("Content policy violation", {
      directive: effectiveDirective,
      blocked,
      source: withoutQuery(sourceFile ?? ""),
      disposition,
    });
  });
}
