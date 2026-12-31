import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { dismissedItemId, platformSettingsItemId } from "@convex/lib/gettingStarted";
import { useMutation, useQuery } from "convex/react";
import { Circle, CircleCheck, CircleX, Copy, Loader2 } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useDefaultSeedStatus } from "@/engine/hooks/use-default-seed";
import { useInstalledModules } from "@/engine/hooks/use-modules";
import { useObsStatus } from "@/engine/hooks/use-obs-status";
import { useBrowserSourceUrlRequest } from "@/engine/hooks/use-overlays";
import { useScenes, useSceneWidgetCatalog } from "@/engine/hooks/use-scenes";
import { useLatestSetupImport } from "@/engine/hooks/use-setup-imports";
import { useToast } from "@/hooks/use-toast";
import {
  type CheckFix,
  type GettingStartedAction,
  type GettingStartedItem,
  type GettingStartedStatus,
  gettingStartedItems,
  gettingStartedProgress,
  VISIBLE_ITEM_COUNT,
} from "@/lib/getting-started";
import { OBS_MODULE_ID } from "@/lib/obs-status";
import { overlaySceneOf } from "@/lib/overlay-onboarding";
import { cn } from "@/lib/utils";

function StatusIcon({ status }: { status: GettingStartedStatus }) {
  if (status === "done") {
    return <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-green-500" aria-label="Done" />;
  }
  if (status === "problem") {
    return <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-label="Needs attention" />;
  }
  return <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-label="To do" />;
}

function FixLink({ fix }: { fix: CheckFix }) {
  const { toast } = useToast();
  const className = "h-7 gap-1.5 px-2 text-xs";
  if (fix.kind === "route") {
    return (
      <Button asChild variant="outline" size="sm" className={className}>
        <Link href={fix.href}>{fix.label}</Link>
      </Button>
    );
  }
  if (fix.kind === "copy") {
    return (
      <Button
        variant="outline"
        size="sm"
        className={className}
        onClick={() => {
          navigator.clipboard.writeText(fix.text).then(
            () =>
              toast({
                title: "Copied",
                description: "In your streaming software, add a browser source and paste the link.",
              }),
            () => toast({ title: "Couldn't copy", variant: "destructive" })
          );
        }}
      >
        <Copy className="h-3 w-3" />
        {fix.label}
      </Button>
    );
  }
  return null;
}

export interface GettingStarted {
  items: GettingStartedItem[];
  progress: { done: number; total: number };
  /** True when an item needs attention (a failed install, say), not merely to be done. */
  hasProblem: boolean;
  busyAction: GettingStartedAction["kind"] | null;
  runAction: (action: GettingStartedAction) => Promise<void>;
  /** Why an action can't run yet, or null when it can. */
  actionUnavailable: (action: GettingStartedAction) => string | null;
  dismiss: () => void;
}

/** Where the checklist stands. `finished` keeps its items, every one of them done. */
export type GettingStartedState =
  | { status: "loading" }
  | { status: "dismissed" }
  | { status: "open" | "finished"; gettingStarted: GettingStarted };

/**
 * The Todo panel: get the overlay into the streaming app, see a test alert,
 * make the alerts yours, and the optional extras. What is done and what is
 * dismissed are per instance, so the whole team sees the same list. Loading
 * while no instance is selected.
 *
 * Called once by whatever shows the checklist, since it polls the OBS status.
 */
export function useGettingStarted(instanceId: Id<"instances"> | null): GettingStartedState {
  const setup = useQuery(api.setup.status, instanceId ? { instanceId } : "skip");
  const seed = useDefaultSeedStatus();
  const scenes = useScenes();
  const sceneCatalog = useSceneWidgetCatalog();
  const requestOverlayUrl = useBrowserSourceUrlRequest();
  const state = useQuery(api.gettingStarted.state, instanceId ? { instanceId } : "skip");
  const markDone = useMutation(api.gettingStarted.markDone);
  const dismissMutation = useMutation(api.gettingStarted.dismiss);
  const retryApply = useMutation(api.setup.retryApply);
  const latestImport = useLatestSetupImport();
  const installedModules = useInstalledModules();
  const page = useQuery(api.userPages.forEditing, instanceId ? { instanceId } : "skip");
  const { toast } = useToast();
  const [busyAction, setBusyAction] = useState<GettingStartedAction["kind"] | null>(null);

  const watchesObs = Boolean(state && !state.dismissed && setup?.platformsNeedingSettings.includes(OBS_MODULE_ID));
  const { status: obsStatus } = useObsStatus(watchesObs);

  if (state?.dismissed) {
    return { status: "dismissed" };
  }
  if (
    !instanceId ||
    !setup ||
    !seed ||
    !state ||
    latestImport === undefined ||
    !installedModules ||
    page === undefined
  ) {
    return { status: "loading" };
  }
  // Narrowed once here, so the actions below keep it non-null.
  const selectedInstanceId = instanceId;

  const items = gettingStartedItems({
    setup,
    overlayFinished: seed.overlayDone?.outcome === "finished",
    overlaySeeded: !seed.neverSeeded,
    doneItemIds: state.doneItemIds,
    obsStatus,
    hasImport: latestImport !== null,
    installedModuleIds: installedModules.map((module) => module.id),
    pagePublished: page !== null && page.published !== null,
  });
  const progress = gettingStartedProgress(items);

  async function runAction(action: GettingStartedAction) {
    setBusyAction(action.kind);
    try {
      if (action.kind === "retry-installs") {
        await retryApply({ instanceId: selectedInstanceId });
      } else if (action.kind === "mark-alerts-done") {
        await markDone({ instanceId: selectedInstanceId, itemId: "alerts" });
      } else if (action.kind === "dismiss-item") {
        await markDone({ instanceId: selectedInstanceId, itemId: dismissedItemId(action.itemId) });
      } else if (action.kind === "mark-platform-settings-done") {
        await markDone({ instanceId: selectedInstanceId, itemId: platformSettingsItemId(action.marketplaceModuleId) });
      } else {
        const { scene } = overlaySceneOf(seed, scenes, sceneCatalog);
        if (!scene) {
          return;
        }
        await navigator.clipboard.writeText(await requestOverlayUrl(scene.id));
        toast({ title: "Copied", description: "In your streaming software, add a browser source and paste the link." });
      }
    } catch {
      toast({
        title: "Couldn't finish that step",
        description: "Try again.",
        variant: "destructive",
      });
    } finally {
      setBusyAction(null);
    }
  }

  function actionUnavailable(action: GettingStartedAction): string | null {
    if (action.kind !== "copy-overlay-link") {
      return null;
    }
    return overlaySceneOf(seed, scenes, sceneCatalog).scene ? null : "Available once your overlay is ready";
  }

  return {
    status: progress.done === progress.total ? "finished" : "open",
    gettingStarted: {
      items,
      progress,
      hasProblem: items.some((entry) => entry.status === "problem"),
      busyAction,
      runAction,
      actionUnavailable,
      dismiss: () => void dismissMutation({ instanceId: selectedInstanceId }),
    },
  };
}

/** The checklist as one column, sized for the rail's flyout. */
export function GettingStartedChecklist({ gettingStarted }: { gettingStarted: GettingStarted }) {
  const { items, progress, busyAction, runAction, actionUnavailable, dismiss } = gettingStarted;
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? items : items.slice(0, VISIBLE_ITEM_COUNT);

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 space-y-1.5 border-b border-border px-3 py-2.5">
        <p className="text-xs text-muted-foreground">
          {progress.done} of {progress.total} done
        </p>
        <Progress value={(progress.done / progress.total) * 100} className="h-1.5" />
      </div>
      <ul className="flex-1 min-h-0 space-y-2 overflow-y-auto p-3" data-testid="list-getting-started">
        {shown.map((entry: GettingStartedItem) => (
          <li
            key={entry.id}
            className={cn(
              "flex items-start gap-2.5 rounded-md border bg-card p-2.5",
              entry.status === "done" && "opacity-70"
            )}
            data-testid={`getting-started-${entry.id}`}
          >
            <StatusIcon status={entry.status} />
            <div className="min-w-0 flex-1 space-y-1">
              <p className={cn("text-sm font-medium", entry.status === "done" && "line-through")}>{entry.title}</p>
              <p className="text-xs text-muted-foreground">{entry.summary}</p>
              {(entry.fixes.length > 0 || entry.actions.length > 0) && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {entry.fixes.map((fix) => (
                    <FixLink key={`${fix.kind}-${fix.label}`} fix={fix} />
                  ))}
                  {entry.actions.map((action) => {
                    const unavailable = actionUnavailable(action);
                    return (
                      <Button
                        key={action.kind}
                        size="sm"
                        className="h-7 gap-1.5 px-2 text-xs"
                        disabled={busyAction !== null || unavailable !== null}
                        onClick={() => void runAction(action)}
                        data-testid={`button-getting-started-${action.kind}`}
                      >
                        {busyAction === action.kind && <Loader2 className="h-3 w-3 animate-spin" />}
                        {action.label}
                      </Button>
                    );
                  })}
                </div>
              )}
              {entry.actions.map((action) => {
                const unavailable = actionUnavailable(action);
                return unavailable ? (
                  <p key={action.kind} className="text-[11px] text-muted-foreground">
                    {unavailable}
                  </p>
                ) : null;
              })}
            </div>
          </li>
        ))}
        {items.length > VISIBLE_ITEM_COUNT && (
          <li className="list-none">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-full text-xs"
              onClick={() => setShowAll(!showAll)}
              data-testid="button-getting-started-show-more"
            >
              {showAll ? "Show less" : `Show ${items.length - VISIBLE_ITEM_COUNT} more`}
            </Button>
          </li>
        )}
      </ul>
      <div className="shrink-0 border-t border-border px-3 py-2">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-full text-xs text-muted-foreground"
          onClick={dismiss}
          data-testid="button-dismiss-getting-started"
        >
          Dismiss for everyone in this account
        </Button>
      </div>
    </div>
  );
}
