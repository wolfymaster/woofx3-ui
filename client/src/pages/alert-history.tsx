import { unescapeDollarKeys } from "@shared/dollar-keys";
import type { WorkflowDefinition } from "@woofx3/api";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useMemo } from "react";
import { Link, useParams, useSearch } from "wouter";
import { PastRun } from "@/components/builder/past-run";
import { PastRunList } from "@/components/builder/past-run-list";
import { Button } from "@/components/ui/button";
import { useWorkflow, useWorkflowRuns } from "@/engine/hooks/use-workflows";
import { useBuilderCatalog } from "@/hooks/use-builder-catalog";
import { ALERT_FROM_PARAM, alertBuilderPath, alertHistoryPath } from "@/lib/alert-editor-route";
import { openSaved } from "@/lib/builder/saved";
import { decodeRouteParam } from "@/lib/route-param";

const HISTORY_LIMIT = 50;

/** The times one alert played, and how one of them went. */
export default function AlertHistoryPage() {
  const params = useParams<{ workflowId: string; engineRunId?: string }>();
  const workflowId = decodeRouteParam(params.workflowId);
  const engineRunId = params.engineRunId === undefined ? null : decodeRouteParam(params.engineRunId);
  const openedFrom = new URLSearchParams(useSearch()).get(ALERT_FROM_PARAM) ?? undefined;
  const back =
    engineRunId === null
      ? { href: alertBuilderPath(workflowId, openedFrom), label: "Alert" }
      : { href: alertHistoryPath(workflowId, undefined, openedFrom), label: "History" };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-[51px] shrink-0 items-center border-b py-1.5 pl-2 pr-3 sm:pr-4">
        <Button variant="ghost" asChild data-testid="history-back">
          <Link href={back.href}>
            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
            {back.label}
          </Link>
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1160px] px-4 py-8 sm:px-8">
          {engineRunId === null ? (
            <TimesPlayed workflowId={workflowId} openedFrom={openedFrom} />
          ) : (
            <OneTime key={engineRunId} workflowId={workflowId} engineRunId={engineRunId} />
          )}
        </div>
      </div>
    </div>
  );
}

function TimesPlayed({ workflowId, openedFrom }: { workflowId: string; openedFrom?: string }) {
  const runs = useWorkflowRuns(workflowId, HISTORY_LIMIT);
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">History</h1>
      {runs === undefined ? (
        <Loading />
      ) : (
        <PastRunList engineWorkflowId={workflowId} runs={runs} openedFrom={openedFrom} />
      )}
    </div>
  );
}

function OneTime({ workflowId, engineRunId }: { workflowId: string; engineRunId: string }) {
  const saved = useWorkflow(workflowId);
  const catalog = useBuilderCatalog();
  const definition = saved?.definition;
  const opened = useMemo(
    () => (definition === undefined ? null : openSaved(unescapeDollarKeys(definition) as WorkflowDefinition)),
    [definition]
  );
  if (saved === undefined || catalog === null) {
    return <Loading />;
  }
  return <PastRun engineRunId={engineRunId} tree={opened?.editable ? opened.tree : null} catalog={catalog} />;
}

function Loading() {
  return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading" />;
}
