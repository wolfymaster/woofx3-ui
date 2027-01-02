import type { OrgEngine } from "@convex/organizations";

/**
 * What the button that opens an engine does:
 * - launch: open the dashboard on it
 * - connect: a self-hosted engine with no connection, connected on its page
 * - fix: a hosted engine whose setup failed, retried or deleted on its page
 * - setup: a hosted engine that was never built, or was deleted, goes on in setup
 */
export type EngineOpenAction = "launch" | "connect" | "fix" | "setup";

/** Null when the viewer is not on the engine, or it is on its way out and nothing would open. */
export function engineOpenAction(
  engine: Pick<OrgEngine, "hosting" | "status" | "canOpen" | "opens">
): EngineOpenAction | null {
  if (!engine.canOpen) {
    return null;
  }
  if (engine.opens) {
    return "launch";
  }
  if (engine.hosting === "external") {
    return "connect";
  }
  switch (engine.status) {
    case "failed":
      return "fix";
    case null:
    case "requested":
    case "deleted":
      return "setup";
    default:
      return null;
  }
}
