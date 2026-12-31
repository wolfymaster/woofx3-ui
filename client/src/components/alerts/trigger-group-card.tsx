import { ExternalLink, X } from "lucide-react";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { AdvancedDisclosure } from "@/components/alerts/advanced-disclosure";
import { InlineGroupPicker, TriggerGroupChips } from "@/components/alerts/trigger-workflow-groups";
import { NeedsModuleBadge } from "@/components/modules/needs-module-badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { NotRunningBadge } from "@/components/workflows/not-running-badge";
import { useResourceLabels } from "@/engine/hooks/use-module-resources";
import { useSetWorkflowEnabledRequest } from "@/engine/hooks/use-workflows";
import type { WaitingModule, Workflow } from "@/engine/types";
import { useToast } from "@/hooks/use-toast";
import { useWorkflowCatalog } from "@/hooks/use-workflow-catalog";
import { useNotRunningWorkflows } from "@/hooks/use-workflow-health";
import {
  type EventTrigger,
  moduleStepsName,
  type TriggerGroup,
  type TriggerParts,
  triggerParts,
  triggerSummary,
} from "@/lib/alert-triggers";
import { stepSummary } from "@/lib/step-summary";
import { cn } from "@/lib/utils";
import { resolveCatalogAction } from "@/lib/workflow-node-label";
import { definitionToTree } from "@/lib/workflow-tree";

function uniqueModules(modules: readonly WaitingModule[]): WaitingModule[] {
  return [...new Map(modules.map((module) => [module.moduleId, module])).values()];
}

/** The titles of a workflow's top-level steps, as a closed card lists them. */
function useStepTitles(trigger: EventTrigger | undefined): string[] {
  const { catalogActions } = useWorkflowCatalog();
  const resourceLabels = useResourceLabels();
  return useMemo(() => {
    const read = trigger ? definitionToTree(trigger.definition) : undefined;
    if (!read?.editable) {
      return [];
    }
    return read.tree.steps.map(
      (step) =>
        stepSummary(step, {
          action: step.type === "action" ? resolveCatalogAction(step, catalogActions) : undefined,
          resourceLabels,
        }).title
    );
  }, [trigger, catalogActions, resourceLabels]);
}

/** Waiting for a removed module, so it can't be switched on. */
function isWaiting(trigger: EventTrigger): boolean {
  return trigger.row.waitingFor.length > 0;
}

/** Switches workflows on or off, leaving out what waits for a removed module and saying which couldn't be. */
function useSwitchWorkflows() {
  const { toast } = useToast();
  const setEnabled = useSetWorkflowEnabledRequest();
  const [isSwitching, setIsSwitching] = useState(false);
  async function switchWorkflows(triggers: readonly EventTrigger[], isEnabled: boolean) {
    setIsSwitching(true);
    const results = await Promise.allSettled(
      triggers
        .filter((trigger) => !isWaiting(trigger))
        .map((trigger) => setEnabled(trigger.row.engineWorkflowId, isEnabled))
    );
    setIsSwitching(false);
    const failure = results.find((result) => result.status === "rejected");
    if (failure?.status === "rejected") {
      toast({
        title: isEnabled ? "Couldn't switch everything on" : "Couldn't pause everything",
        description: failure.reason instanceof Error ? failure.reason.message : String(failure.reason),
        variant: "destructive",
      });
    }
  }
  return { switchWorkflows, isSwitching };
}

interface TriggerGroupCardProps {
  group: TriggerGroup;
  sentence: ReactNode;
  /** The sentence as a plain string, naming the card to a screen reader. */
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  /** The step editor for the streamer's steps, given what else runs on the trigger and where to register its pending save. */
  editor: (
    steps: EventTrigger,
    alsoRuns: ReactNode,
    workflows: readonly Workflow[],
    registerClose: (close: () => Promise<boolean>) => void
  ) => ReactNode;
  /** Starts the streamer's own steps on this trigger, which has none running. */
  onAddSteps: () => void;
}

/**
 * One trigger: its sentence, opening onto the streamer's steps as one list and what else
 * runs after them. Everything the card holds starts on the same event under the same
 * conditions, so its switch pauses or resumes all of it.
 */
export function TriggerGroupCard({
  group,
  sentence,
  title,
  isOpen,
  onToggle,
  editor,
  onAddSteps,
}: TriggerGroupCardProps) {
  const parts = useMemo(() => triggerParts(group), [group]);
  const stepTitles = useStepTitles(parts.steps);
  const { byId: notRunning } = useNotRunningWorkflows();
  const { switchWorkflows, isSwitching } = useSwitchWorkflows();

  const anyOn = group.members.some((member) => member.row.isEnabled);
  const allWaiting = group.members.every(isWaiting);
  const waitingFor = uniqueModules(group.members.flatMap((member) => member.row.waitingFor));
  const summary =
    stepTitles.length === 0 && parts.modules.length === 0
      ? "Your steps are paused"
      : triggerSummary(stepTitles, parts.modules.map(moduleStepsName));
  const unhealthy = group.members.flatMap((member) => {
    const health = member.row.isEnabled ? notRunning.get(member.row.engineWorkflowId) : undefined;
    return health ? [health] : [];
  })[0];
  const firstId = group.members[0].row.engineWorkflowId;
  const workflows = group.members.map((member) => member.row);
  const alsoRuns = parts.modules.length > 0 && (
    <AlsoRuns modules={parts.modules} afterSteps={parts.steps !== undefined} />
  );
  const closeRef = useRef<() => Promise<boolean>>();
  const registerClose = useCallback((close: () => Promise<boolean>) => {
    closeRef.current = close;
  }, []);
  const collapse = useCallback(() => {
    void (async () => {
      const ok = closeRef.current ? await closeRef.current() : true;
      if (ok) {
        onToggle();
      }
    })();
  }, [onToggle]);

  return (
    <article
      className={cn("rounded-2xl border bg-card transition-colors duration-300", isOpen && "border-foreground/20")}
      data-testid={`trigger-card-${firstId}`}
    >
      {!isOpen && (
        <div className="group relative flex items-center gap-2 py-2.5 pl-3.5 pr-2.5">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={false}
            aria-label={`${title}. Open`}
            className="h-[52px] w-3 shrink-0 rounded-[10px] after:absolute after:inset-0 after:rounded-2xl after:content-[''] hover:bg-accent"
            data-testid={`trigger-toggle-${firstId}`}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1 py-1.5">
            <span className="text-base font-medium leading-snug decoration-muted-foreground/70 underline-offset-4 group-hover:underline group-hover:decoration-dotted">
              {sentence}
            </span>
            <span className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
              {!anyOn && (
                <span className="shrink-0 rounded-full bg-muted px-2 py-px text-xs text-foreground/80">Paused</span>
              )}
              <NeedsModuleBadge waitingFor={waitingFor} />
              <TriggerGroupChips workflows={group.members.map((member) => member.row)} />
              {unhealthy && (
                <span className="relative z-10 shrink-0">
                  <NotRunningBadge health={unhealthy} />
                </span>
              )}
              <span className="truncate">{summary}</span>
            </span>
          </div>
          <div className="relative z-10 flex h-11 w-14 shrink-0 items-center justify-center">
            <Switch
              checked={anyOn}
              disabled={isSwitching || allWaiting}
              onCheckedChange={() => void switchWorkflows(group.members, !anyOn)}
              aria-label="Trigger on"
              data-testid={`trigger-enabled-${firstId}`}
            />
          </div>
        </div>
      )}

      {isOpen && (
        <div className="card-reveal flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2">
              <span className={cn("text-[13px] font-medium", !anyOn && "text-muted-foreground")}>
                {anyOn ? "Trigger on" : "Trigger paused"}
              </span>
              <NeedsModuleBadge waitingFor={waitingFor} />
              {unhealthy && <NotRunningBadge health={unhealthy} />}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <div className="flex h-11 w-14 items-center justify-center">
                <Switch
                  checked={anyOn}
                  disabled={isSwitching || allWaiting}
                  onCheckedChange={() => void switchWorkflows(group.members, !anyOn)}
                  aria-label="Trigger on"
                  data-testid={`trigger-enabled-${firstId}`}
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={collapse}
                aria-label="Collapse trigger"
                data-testid={`trigger-collapse-${firstId}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <SeparateOwnSteps parts={parts} />
          {parts.steps ? (
            editor(parts.steps, alsoRuns || undefined, workflows, registerClose)
          ) : (
            <>
              <Button variant="outline" className="h-11 self-start sm:h-9" onClick={onAddSteps}>
                Add your own steps
              </Button>
              {alsoRuns}
              <AdvancedDisclosure>
                <InlineGroupPicker workflows={workflows} />
              </AdvancedDisclosure>
            </>
          )}
        </div>
      )}
    </article>
  );
}

/** The streamer's steps that aren't part of the list: paused ones, and ones the engine couldn't merge into it. */
function SeparateOwnSteps({ parts }: { parts: TriggerParts }) {
  return (
    <>
      {parts.paused.map((trigger) => (
        <PausedSteps key={trigger.row.engineWorkflowId} trigger={trigger} />
      ))}
      {parts.apart.map((trigger) => (
        <ApartSteps key={trigger.row.engineWorkflowId} trigger={trigger} />
      ))}
    </>
  );
}

function PausedSteps({ trigger }: { trigger: EventTrigger }) {
  const titles = useStepTitles(trigger);
  const { switchWorkflows, isSwitching } = useSwitchWorkflows();
  return (
    <div
      className="flex items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3"
      data-testid={`paused-steps-${trigger.row.engineWorkflowId}`}
    >
      <div className="flex min-w-0 flex-col gap-0.5 opacity-60">
        <span className="text-[13px] font-medium">Paused</span>
        <span className="truncate text-[13px]">{titles.join(", ")}</span>
      </div>
      {isWaiting(trigger) ? (
        <NeedsModuleBadge waitingFor={trigger.row.waitingFor} />
      ) : (
        <Button
          variant="outline"
          className="h-11 shrink-0 sm:h-9"
          disabled={isSwitching}
          onClick={() => void switchWorkflows([trigger], true)}
        >
          Resume
        </Button>
      )}
    </div>
  );
}

function ApartSteps({ trigger }: { trigger: EventTrigger }) {
  const [, navigate] = useLocation();
  const titles = useStepTitles(trigger);
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-[13px] font-medium">{titles.join(", ")}</span>
      </div>
      <Button
        variant="ghost"
        className="h-11 shrink-0 text-[13px] text-muted-foreground sm:h-9"
        onClick={() => navigate(`/stream/workflows/${trigger.row.engineWorkflowId}`)}
      >
        <ExternalLink className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
        Open
      </Button>
    </div>
  );
}

function AlsoRuns({ modules, afterSteps }: { modules: EventTrigger[]; afterSteps: boolean }) {
  return (
    <section aria-label="Also runs" className="flex flex-col gap-2" data-testid="also-runs">
      <h4 className="text-[13px] font-medium">{afterSteps ? "Also runs" : "Runs"}</h4>
      <div className="flex flex-col divide-y rounded-xl border">
        {modules.map((module) => (
          <ModuleRow key={module.row.engineWorkflowId} module={module} />
        ))}
      </div>
    </section>
  );
}

/** A module's workflow on this trigger: its name and switch. Its steps are the module's to change. */
function ModuleRow({ module }: { module: EventTrigger }) {
  const { row } = module;
  const { byId: notRunning } = useNotRunningWorkflows();
  const { switchWorkflows, isSwitching } = useSwitchWorkflows();
  const health = row.isEnabled ? notRunning.get(row.engineWorkflowId) : undefined;
  const name = moduleStepsName(module);
  return (
    <div
      className="flex items-center justify-between gap-3 px-4 py-2"
      data-testid={`module-row-${row.engineWorkflowId}`}
    >
      <span className={cn("flex min-w-0 items-center gap-2 text-sm", !row.isEnabled && "text-muted-foreground")}>
        <span className="truncate">{name}</span>
        <NeedsModuleBadge waitingFor={row.waitingFor} />
        {health && <NotRunningBadge health={health} />}
      </span>
      <div className="flex h-11 w-14 shrink-0 items-center justify-center">
        <Switch
          checked={row.isEnabled}
          disabled={isSwitching || isWaiting(module)}
          onCheckedChange={() => void switchWorkflows([module], !row.isEnabled)}
          aria-label={`${name} on`}
          data-testid={`trigger-enabled-${row.engineWorkflowId}`}
        />
      </div>
    </div>
  );
}
