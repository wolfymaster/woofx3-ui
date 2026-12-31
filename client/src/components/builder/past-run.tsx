import { REPLAY_ORIGIN } from "@shared/manual-run-origin";
import { Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { ReplayControls } from "@/components/alert-run/replay-controls";
import { RunTrace } from "@/components/alert-run/run-trace";
import { TechnicalDetails } from "@/components/common/technical-details";
import { Button } from "@/components/ui/button";
import { useCancelWorkflowRunRequest, useWorkflowRun } from "@/engine/hooks/use-workflows";
import type { WorkflowRunDetail } from "@/engine/types";
import { useThingNames } from "@/hooks/use-thing-names";
import { useToast } from "@/hooks/use-toast";
import { describeAlertFailure } from "@/lib/alert-failure";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { allStops, resultOf, resultsOf, toneOf } from "@/lib/builder/past-run";
import { type Stop, storyOf, tell } from "@/lib/builder/sentence";
import { isActiveRun } from "@/lib/workflow-run-rows";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { BigSentence } from "./big-sentence";
import { useLoadedNames } from "./loaded-names";
import { StopLine } from "./stop-line";

interface PastRunProps {
  engineRunId: string;
  /** The alert as it is saved now, or null when it can't be shown as a line. */
  tree: WorkflowTree | null;
  catalog: BuilderCatalog;
}

/** One time an alert played: its line with how each stop went, and why the one that failed did. */
export function PastRun({ engineRunId, tree, catalog }: PastRunProps) {
  const detail = useWorkflowRun(engineRunId);
  if (detail === undefined) {
    return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" />;
  }
  if (detail === null) {
    return <p className="text-muted-foreground">This one is no longer kept.</p>;
  }
  return (
    <div className="flex flex-col gap-8">
      {tree && <RunOnLine detail={detail} tree={tree} catalog={catalog} />}
      <RunActions detail={detail} />
      <details open={tree === null}>
        <summary className="w-fit cursor-pointer text-sm text-muted-foreground hover:text-foreground">
          Everything that was recorded
        </summary>
        <div className="mt-4">
          <RunTrace engineRunId={engineRunId} />
        </div>
      </details>
    </div>
  );
}

function RunOnLine({
  detail,
  tree,
  catalog,
}: {
  detail: NonNullable<WorkflowRunDetail>;
  tree: WorkflowTree;
  catalog: BuilderCatalog;
}) {
  const trees = useMemo(() => [tree], [tree]);
  const { loadedFor, loaders } = useLoadedNames(trees, catalog);
  const names = useThingNames(loadedFor(tree));
  const story = useMemo(() => storyOf(tree, catalog, names), [tree, catalog, names]);
  const results = useMemo(() => resultsOf(detail.steps, detail.alerts), [detail]);
  // Null until a stop is picked, so the one that failed is shown first even when it fails while this is open.
  const [picked, setPicked] = useState<string | null>(null);

  const stops = [story.trigger, ...allStops(story.steps)];
  const toneAt = (stop: Stop) => toneOf(stop, results);
  const shown =
    stops.find(({ nodeId }) => nodeId === picked) ?? stops.find((stop) => toneAt(stop) === "failure") ?? null;

  return (
    <div className="flex flex-col gap-5">
      {loaders}
      <BigSentence pieces={tell(story)} asked={null} onSetting={(nodeId) => setPicked(nodeId)} />
      <StopLine story={story} current={shown?.nodeId ?? null} onStop={setPicked} toneOf={toneAt} />
      {shown && <StopResult stop={shown} tone={toneAt(shown)} error={resultOf(shown, results)?.error} />}
    </div>
  );
}

function StopResult({ stop, tone, error }: { stop: Stop; tone: ReturnType<typeof toneOf>; error?: string }) {
  const copy = error ? describeAlertFailure(error) : null;
  return (
    <section aria-live="polite" className="max-w-2xl" data-testid="past-stop">
      <h2 className="text-lg font-semibold">{stop.label}</h2>
      {tone === "failure" ? (
        <div className="mt-1 flex flex-col gap-2">
          <p>{copy ? `${copy.title}. ${copy.hint}` : "This didn't work."}</p>
          {error && <TechnicalDetails text={error} />}
        </div>
      ) : (
        <p className="mt-1 text-muted-foreground">
          {tone === "success" ? "This worked." : tone === "running" ? "This is still going." : "This didn't run."}
        </p>
      )}
    </section>
  );
}

function RunActions({ detail: { run, steps } }: { detail: NonNullable<WorkflowRunDetail> }) {
  const { toast } = useToast();
  const cancel = useCancelWorkflowRunRequest();
  const [isStopping, setIsStopping] = useState(false);
  const failed = steps.findLast((step) => step.status === "failed");

  const stop = async () => {
    setIsStopping(true);
    try {
      const { outcome } = await cancel(run.engineRunId);
      toast({ title: outcome === "cancelled" ? "Stopped" : "It had already finished" });
    } catch (error) {
      toast({
        title: "Couldn't stop it",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setIsStopping(false);
    }
  };

  if (isActiveRun(run)) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => void stop()} disabled={isStopping} data-testid="past-stop-it">
          Stop it
        </Button>
        <p className="text-sm text-muted-foreground">What it already did stays done.</p>
      </div>
    );
  }
  return (
    <ReplayControls engineRunId={run.engineRunId} failedStepTaskId={failed?.taskId ?? null} origin={REPLAY_ORIGIN} />
  );
}
