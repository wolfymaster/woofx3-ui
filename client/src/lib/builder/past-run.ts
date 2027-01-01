import { alertTone, type RunAlertRecord } from "@/lib/run-trace";
import { parseEngineTime, type StepRecord, type Tone, toneFor } from "@/lib/workflow-run-timeline";
import type { Stop } from "./sentence";

/**
 * How each step went, by its id: its last try counts. A step that never ran is left out. One that
 * sent an alert which never played did not work, although the engine records it as completed.
 */
export type StepResults = ReadonlyMap<string, StepRecord>;

export function resultsOf(steps: readonly StepRecord[], alerts: readonly RunAlertRecord[] = []): StepResults {
  const results = new Map<string, StepRecord>();
  for (const step of steps) {
    if ((results.get(step.taskId)?.attempt ?? 0) <= step.attempt) {
      results.set(step.taskId, step);
    }
  }
  for (const alert of alerts) {
    const sender = alertTone(alert) === "failure" ? senderOf(alert, steps) : undefined;
    if (sender && results.get(sender.taskId) === sender) {
      results.set(sender.taskId, { ...sender, status: "failed", error: alert.error });
    }
  }
  return results;
}

/** An alert does not say which step sent it. Steps run one at a time, so it was the last to have started by then. */
function senderOf(alert: RunAlertRecord, steps: readonly StepRecord[]): StepRecord | undefined {
  const sentAt = parseEngineTime(alert.engineCreatedAt) ?? parseEngineTime(alert.dispatchedAt);
  const started = steps
    .map((step) => ({ step, at: parseEngineTime(step.startedAt) }))
    .filter(({ at }) => at !== undefined && sentAt !== undefined && at <= sentAt)
    .sort((a, b) => (a.at ?? 0) - (b.at ?? 0) || a.step.stepIndex - b.step.stepIndex);
  return started.at(-1)?.step;
}

/** The record that says how a stop went. A look-up that failed is why the stop it was made for did not happen. */
export function resultOf(stop: Stop, results: StepResults): StepRecord | undefined {
  const failed = stop.lookups
    ?.map(({ nodeId }) => results.get(nodeId))
    .find((record) => record && toneFor(record.status) === "failure");
  return failed ?? results.get(stop.nodeId);
}

/** Undefined for a stop that did not run. What set the alert off always happened. */
export function toneOf(stop: Stop, results: StepResults): Tone | undefined {
  if (stop.kind === "trigger") {
    return "success";
  }
  const record = resultOf(stop, results);
  const tone = record && toneFor(record.status);
  // The engine records a step it passed over as one of the statuses that say nothing.
  return tone === "neutral" ? undefined : tone;
}

/** Every stop on the line, those inside conditions included. */
export function allStops(stops: readonly Stop[]): Stop[] {
  return stops.flatMap((stop) => [stop, ...allStops(stop.yes ?? []), ...allStops(stop.no ?? [])]);
}
