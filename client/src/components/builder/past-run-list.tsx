import { Link } from "wouter";
import { TONE_STYLE } from "@/components/alert-run/tone-style";
import type { RecordedWorkflowRun } from "@/engine/types";
import { useMinuteClock } from "@/hooks/use-minute-clock";
import { alertHistoryPath } from "@/lib/alert-editor-route";
import { describeAlertFailure } from "@/lib/alert-failure";
import { formatTimeAgo } from "@/lib/time-ago";
import { cn } from "@/lib/utils";
import { runOriginLabel } from "@/lib/workflow-run-rows";
import { type Tone, toneFor } from "@/lib/workflow-run-timeline";

const OUTCOMES: Record<Tone, string> = {
  running: "Still going",
  success: "Worked",
  failure: "Didn't work",
  neutral: "Didn't run",
};

/** The times an alert went off, newest first. Each opens how it went. */
export function PastRunList({
  engineWorkflowId,
  runs,
  openedFrom,
}: {
  engineWorkflowId: string;
  runs: readonly RecordedWorkflowRun[];
  /** What the builder was opened from, which the way back to it has to keep. */
  openedFrom?: string;
}) {
  const now = useMinuteClock();
  if (runs.length === 0) {
    return <p className="text-muted-foreground">It hasn't gone off yet. Each time it does shows up here.</p>;
  }
  return (
    <ul className="-mx-3">
      {runs.map((run) => {
        const tone = run.failedAlert ? "failure" : toneFor(run.status);
        const error = run.error ?? run.failedAlert?.error;
        const { icon: Icon, color, spin } = TONE_STYLE[tone];
        return (
          <li key={run.engineRunId}>
            <Link
              href={alertHistoryPath(engineWorkflowId, run.engineRunId, openedFrom)}
              className="flex items-center gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid={`past-run-${run.engineRunId}`}
            >
              <Icon
                className={cn("h-5 w-5 shrink-0", color, spin && "animate-spin motion-reduce:animate-none")}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium leading-snug">{OUTCOMES[tone]}</span>
                {error && (
                  <span className="block truncate text-sm text-muted-foreground">
                    {describeAlertFailure(error)?.title ?? error}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-right text-sm text-muted-foreground">
                <span className="block">{formatTimeAgo(run.startedAt, now)}</span>
                {run.triggeredBy && <span className="block">{runOriginLabel(run.triggeredBy)}</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
