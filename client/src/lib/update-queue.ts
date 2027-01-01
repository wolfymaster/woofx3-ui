import type { InstallFlowStep } from "@/lib/install-flow";

export type QueuedUpdateStatus = "waiting" | "updating" | "updated" | "failed" | "skipped";

export interface QueuedUpdate {
  listingId: string;
  name: string;
  status: QueuedUpdateStatus;
  /** Why it failed, written for the streamer. */
  message?: string;
}

/** Updates run one after another, in this order. At most one is `updating`. */
export type UpdateQueue = readonly QueuedUpdate[];

export function queueRunning(queue: UpdateQueue): boolean {
  return queue.some(({ status }) => status === "waiting" || status === "updating");
}

/** Starts the next waiting update; null when one is running or none waits. */
export function startNext(queue: UpdateQueue): { queue: UpdateQueue; listingId: string } | null {
  if (queue.some(({ status }) => status === "updating")) {
    return null;
  }
  const next = queue.find(({ status }) => status === "waiting");
  if (next === undefined) {
    return null;
  }
  return { queue: settle(queue, next.listingId, { status: "updating" }), listingId: next.listingId };
}

/**
 * Records how the running update ended, from the step its install reached.
 * Null while it is still going. An install that fell back to idle was called
 * off by the streamer, which skips that item and nothing else.
 */
export function settleRunning(queue: UpdateQueue, step: InstallFlowStep, error: string | null): UpdateQueue | null {
  const running = queue.find(({ status }) => status === "updating");
  if (running === undefined) {
    return null;
  }
  switch (step) {
    case "installed":
      return settle(queue, running.listingId, { status: "updated" });
    case "failed":
      return settle(queue, running.listingId, { status: "failed", message: error ?? "This update didn't finish." });
    case "idle":
      return settle(queue, running.listingId, { status: "skipped" });
    default:
      return null;
  }
}

function settle(queue: UpdateQueue, listingId: string, end: Pick<QueuedUpdate, "status" | "message">): UpdateQueue {
  return queue.map((item) => (item.listingId === listingId ? { ...item, ...end } : item));
}
