import type { StepRecord, Tone } from "@/lib/workflow-run-timeline";
import { toneFor } from "@/lib/workflow-run-timeline";
import type { Stop } from "./sentence";

/** How each step went, by its id: its last try counts. A step that never ran is left out. */
export type StepResults = ReadonlyMap<string, StepRecord>;

export function resultsOf(steps: readonly StepRecord[]): StepResults {
  const results = new Map<string, StepRecord>();
  for (const step of steps) {
    if ((results.get(step.taskId)?.attempt ?? 0) <= step.attempt) {
      results.set(step.taskId, step);
    }
  }
  return results;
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
