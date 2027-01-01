import type { ConfigField } from "@woofx3/api/ui-schema";
import type { Shelf } from "@woofx3/placement";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { AlertGroupsButton } from "@/components/alerts/alert-groups-button";
import { AlertParts } from "@/components/alerts/alert-row";
import { DeleteAlertButton } from "@/components/alerts/delete-alert-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAlertWidgetNames } from "@/engine/hooks/use-scenes";
import {
  useCreateWorkflowRequest,
  useSetWorkflowEnabledRequest,
  useUpdateWorkflowRequest,
  useWorkflows,
} from "@/engine/hooks/use-workflows";
import { useDiscardGuard } from "@/hooks/use-discard-guard";
import { useThingNames } from "@/hooks/use-thing-names";
import { useToast } from "@/hooks/use-toast";
import { useUnloadWarning } from "@/hooks/use-unload-warning";
import { alertBuilderPath, alertHistoryPath, alertLookPath } from "@/lib/alert-editor-route";
import { alertRow } from "@/lib/builder/alert-list";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { type DraftStorage, draftKey, keepDraft, readDraft, resumeSession } from "@/lib/builder/draft-store";
import { type RunsWith, runsWith } from "@/lib/builder/same-trigger";
import {
  readinessOf,
  type SaveOutcome,
  type SaveProblem,
  type StoredAlert,
  saveAlert,
  wordsFor,
} from "@/lib/builder/save";
import { savedAlerts } from "@/lib/builder/saved-alerts";
import { sentenceOf } from "@/lib/builder/sentence";
import { type Beginning, beginningRef, beginWith, openStop, type Session, startSession } from "@/lib/builder/session";
import type { FlowSavePhase } from "@/lib/flow-save";
import { useLogger } from "@/lib/logger-context";
import { jsonEqual, type WorkflowTree } from "@/lib/workflow-tree";
import { BuilderView } from "./builder-view";
import { useLoadedNames } from "./loaded-names";
import { SaveControls } from "./save-controls";

const ALERTS_PATH = "/stream/alerts";

type Conflict = Extract<SaveOutcome, { kind: "conflict" }>;

/** The page that opened the builder, when it isn't the Alerts page. */
export interface OpenedFrom {
  /** The id of the thing that page is about. What is started there and not saved is kept under it. */
  id: string;
  /** Where leaving goes, and what its button says. */
  returnTo: { path: string; label: string };
  /** What a new alert begins with. */
  beginning?: Beginning;
}

interface AlertBuilderProps {
  instanceId: string;
  catalog: BuilderCatalog;
  /** The alert as it was when the page opened; null for a new one. */
  opened: StoredAlert | null;
  /** Whether it is on now, which can change while the page is open. */
  isOn: boolean;
  /** The revision the engine has now. A new alert's first one is only known from here. */
  savedRevision: number | undefined;
  /** Where unsaved changes are kept; null when the browser allows none. */
  storage: DraftStorage | null;
  /** Where a new alert starts looking for its trigger, when it was picked before coming here. */
  startOn?: Shelf["id"];
  openedFrom?: OpenedFrom;
  /** Called with a new alert's id before the address changes to it. */
  onCreated: (engineWorkflowId: string) => void;
}

/** One alert being made or changed, from opening it to saving it. */
export function AlertBuilder({
  instanceId,
  catalog,
  opened,
  isOn,
  savedRevision,
  storage,
  startOn,
  openedFrom,
  onCreated,
}: AlertBuilderProps) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const logger = useLogger();
  const create = useCreateWorkflowRequest();
  const update = useUpdateWorkflowRequest();
  const setEnabled = useSetWorkflowEnabledRequest();
  // With one alert box there is nothing to choose, so where an alert plays is only asked once there are more.
  const hasAlertBoxes = (useAlertWidgetNames()?.length ?? 0) > 1;

  const [stored, setStored] = useState(opened);
  const leavePath = openedFrom?.returnTo.path ?? ALERTS_PATH;
  const startNew = (shelf?: Shelf["id"]) =>
    openedFrom?.beginning ? beginWith(openedFrom.beginning, catalog) : startSession(null, shelf);
  /** What a new alert began with. Leaving it as it was given loses nothing. */
  const [given] = useState(() => (opened ? null : startNew().tree));
  const key = draftKey(instanceId, stored?.engineWorkflowId ?? null, openedFrom?.id);
  const chosen = openedFrom?.beginning && beginningRef(openedFrom.beginning);
  const [draft] = useState(() => {
    const kept = storage && readDraft(storage, key);
    // Something else was chosen since, and that is what has to open.
    return kept && chosen !== undefined && kept.beganWith !== chosen ? null : kept;
  });
  const beganWith = chosen ?? draft?.beganWith;
  const [isResumed, setIsResumed] = useState(draft !== null && !draft.isAway);
  // The revision the changes on screen were made from, which a save has to name.
  const [revision, setRevision] = useState(draft ? draft.revision : opened?.revision);
  const [session, setSession] = useState(() =>
    draft ? resumeSession(draft, catalog) : opened ? startSession(opened.tree) : startNew(startOn)
  );
  const [phase, setPhase] = useState<FlowSavePhase>("idle");
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);

  const { tree } = session;
  const changed = tree !== null && !jsonEqual(tree, stored?.tree ?? given);
  const workflows = useWorkflows();
  const alerts = useMemo(() => savedAlerts(workflows ?? [], catalog).alerts, [workflows, catalog]);
  const { joins, beside } = useMemo((): RunsWith => {
    if (tree === null) {
      return { beside: [] };
    }
    const found = runsWith(tree, stored?.engineWorkflowId ?? null, alerts);
    // One that is on as it stands would be together with it already, so something keeps the two apart.
    return isOn && !changed && found.joins ? { beside: [found.joins, ...found.beside] } : found;
  }, [tree, stored, alerts, isOn, changed]);
  const trees = useMemo(
    () => [...(tree ? [tree] : []), ...[...(joins ? [joins] : []), ...beside].map((alert) => alert.tree)],
    [tree, joins, beside]
  );
  const { loadedFor, loaders } = useLoadedNames(trees, catalog);
  const names = useThingNames(tree ? loadedFor(tree) : undefined);
  const rowsBeside = (isFromApp: boolean) =>
    beside
      .filter((alert) => alert.isFromApp === isFromApp)
      .map((alert) => alertRow(alert, catalog, { ...names, loaded: loadedFor(alert.tree) }));
  const [alsoYours, fromApps] = [rowsBeside(false), rowsBeside(true)];
  const { leaveTo, isAsking, discard, keepEditing } = useDiscardGuard(changed);
  useUnloadWarning(changed);
  useEffect(() => {
    if (!storage) {
      return;
    }
    if (changed && session.tree !== null) {
      try {
        keepDraft(storage, key, { tree: session.tree, cursor: session.cursor, revision, beganWith });
      } catch (error) {
        // The changes are still on screen, and closing the tab asks first.
        logger.warn("Couldn't keep unsaved changes to an alert", { error });
      }
    } else {
      storage.removeItem(key);
    }
  }, [storage, key, changed, session, revision, beganWith, logger]);

  // Creating an alert doesn't say its revision, so it is the first one seen after that. A later one may be
  // someone else's change, which a save must not pass off as the one it was made from.
  if (stored !== null && revision === undefined && savedRevision !== undefined) {
    setRevision(savedRevision);
  }

  const change = (next: Session) => {
    setSession(next);
    setIsResumed(false);
    if (next.tree !== tree) {
      setProblem(null);
    }
  };
  const startOver = (from: WorkflowTree | null, at: number | undefined) => {
    setSession(from ? startSession(from) : startNew());
    setRevision(at);
    setIsResumed(false);
    setProblem(null);
    setConflict(null);
  };

  /** The alert's id once it is saved; undefined when it wasn't, which the page then says. */
  const save = async (madeFrom = revision): Promise<string | undefined> => {
    if (tree === null) {
      return undefined;
    }
    setPhase("saving");
    setConflict(null);
    const words = wordsFor(sentenceOf(tree, catalog, names), stored);
    const outcome = await saveAlert(tree, words, stored && { ...stored, revision: madeFrom }, { create, update });
    if (outcome.kind === "conflict") {
      setPhase("idle");
      setConflict(outcome);
      return undefined;
    }
    if (outcome.kind === "failed") {
      setPhase("failed");
      setProblem(outcome.problem);
      const { nodeId } = outcome.problem;
      if (nodeId !== null) {
        setSession(openStop(session, nodeId));
      }
      return undefined;
    }
    setPhase("idle");
    setProblem(null);
    setStored(outcome.stored);
    setRevision(outcome.stored.revision);
    const { engineWorkflowId } = outcome.stored;
    if (outcome.isCreated) {
      storage?.removeItem(key);
      onCreated(engineWorkflowId);
      navigate(alertBuilderPath(engineWorkflowId, openedFrom?.id), { replace: true });
    }
    return engineWorkflowId;
  };

  /** Goes to the alert editor, which hands its result back through the unsaved copy. */
  const openLook = (nodeId: string, fieldId: string) => {
    if (tree === null) {
      return;
    }
    try {
      if (!storage) {
        throw new Error("this site may not store data");
      }
      keepDraft(storage, key, { tree, cursor: session.cursor, revision, beganWith, isAway: true });
    } catch (error) {
      logger.warn("Couldn't keep an alert for the alert editor", { error });
      setProblem({
        text: "Your browser won't keep this alert while you're in the alert editor. Allow this site to store data, then try again.",
        nodeId: null,
      });
      return;
    }
    navigate(alertLookPath(stored?.engineWorkflowId ?? null, nodeId, fieldId, openedFrom?.id));
  };

  const turnOn = async () => {
    const engineWorkflowId = changed || stored === null ? await save() : stored.engineWorkflowId;
    if (engineWorkflowId === undefined) {
      return;
    }
    setPhase("saving");
    try {
      await setEnabled(engineWorkflowId, true);
    } catch {
      setPhase("idle");
      setProblem({ text: "It's saved, but couldn't be turned on. Try again.", nodeId: null });
      return;
    }
    toast({
      title: "Your alert is on",
      ...(joins ? { description: "It's together with the one you already had for this." } : {}),
    });
    navigate(leavePath);
  };

  return (
    <>
      {loaders}
      <BuilderView
        session={session}
        catalog={catalog}
        names={names}
        isWorthAsking={(field: ConfigField) => hasAlertBoxes && field.source?.kind === "alertWidgets"}
        onChange={change}
        onLook={openLook}
        leaveLabel={openedFrom?.returnTo.label}
        onLeave={() =>
          leaveTo(() => {
            storage?.removeItem(key);
            navigate(leavePath);
          })
        }
        controls={
          <>
            <SaveControls
              isSaved={stored !== null}
              isOn={isOn}
              changed={changed}
              readiness={readinessOf(tree, catalog)}
              phase={phase}
              onSave={() => save()}
              onTurnOn={turnOn}
            />
            {stored && (
              <>
                <AlertGroupsButton engineWorkflowId={stored.engineWorkflowId} />
                <Button variant="ghost" asChild data-testid="builder-history">
                  <Link href={alertHistoryPath(stored.engineWorkflowId, undefined, openedFrom?.id)}>History</Link>
                </Button>
                <DeleteAlertButton
                  engineWorkflowId={stored.engineWorkflowId}
                  name={sentenceOf(stored.tree, catalog, names)}
                  onDeleted={() => {
                    storage?.removeItem(key);
                    navigate(leavePath);
                  }}
                />
              </>
            )}
          </>
        }
        beside={
          beside.length > 0 && (
            <div className="-mx-3 max-w-2xl" data-testid="builder-beside">
              {alsoYours.length > 0 && <AlertParts rows={alsoYours} title="Also yours" openedFrom={openedFrom?.id} />}
              {fromApps.length > 0 && (
                <AlertParts rows={fromApps} title="Also runs, from your apps" openedFrom={openedFrom?.id} />
              )}
            </div>
          )
        }
        notice={
          <>
            {tree && joins && (
              <output
                className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm"
                data-testid="builder-joins"
              >
                <span className="min-w-0 flex-1 basis-64">
                  <span className="block font-medium">You already have an alert for this</span>
                  <span className="block text-muted-foreground">
                    {sentenceOf(joins.tree, catalog, { ...names, loaded: loadedFor(joins.tree) })}{" "}
                    {tree.steps.length > 0 && "Turning this one on puts them together."}
                  </span>
                </span>
                <Button variant="outline" size="sm" asChild>
                  <Link
                    href={alertBuilderPath(joins.id, openedFrom?.id)}
                    onClick={() => {
                      // With nothing to do in it yet, there is nothing to come back for.
                      if (stored === null && tree.steps.length === 0) {
                        storage?.removeItem(key);
                      }
                    }}
                    data-testid="builder-open-joins"
                  >
                    {tree.steps.length > 0 ? "Open that one" : "Add to that one"}
                  </Link>
                </Button>
              </output>
            )}
            {isResumed && changed && (
              <output className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                Picked up where you left off.
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => startOver(stored?.tree ?? null, stored?.revision)}
                  data-testid="builder-start-over"
                >
                  {stored ? "Drop these changes" : "Start over"}
                </Button>
              </output>
            )}
            {problem && (
              <p className="mb-4 text-sm text-destructive" role="alert" data-testid="builder-problem">
                {problem.text}
              </p>
            )}
          </>
        }
      />
      <AlertDialog open={isAsking} onOpenChange={(open) => (open ? undefined : keepEditing())}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              {stored
                ? "The alert stays as it was before these changes."
                : "This alert isn't saved yet, so it will be gone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={discard} data-testid="builder-discard">
              Leave without saving
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ConflictDialog
        conflict={conflict}
        onKeepMine={(theirRevision) => save(theirRevision)}
        onTakeTheirs={(theirs, theirRevision) => {
          setStored((mine) => mine && { ...mine, tree: theirs, revision: theirRevision });
          startOver(theirs, theirRevision);
        }}
        onClose={() => setConflict(null)}
      />
    </>
  );
}

/** Someone else saved the alert first. Neither version is dropped until a person says which. */
function ConflictDialog({
  conflict,
  onKeepMine,
  onTakeTheirs,
  onClose,
}: {
  conflict: Conflict | null;
  onKeepMine: (revision: number | undefined) => void;
  onTakeTheirs: (tree: WorkflowTree, revision: number | undefined) => void;
  onClose: () => void;
}) {
  const theirs = conflict?.theirs;
  return (
    <AlertDialog open={conflict !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>This alert was changed somewhere else</AlertDialogTitle>
          <AlertDialogDescription>
            Someone saved it after you opened it. Your changes aren't saved yet. Which version do you want?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep editing</AlertDialogCancel>
          {theirs?.editable && (
            <Button
              variant="outline"
              onClick={() => onTakeTheirs(theirs.tree, conflict?.revision)}
              data-testid="conflict-theirs"
            >
              Use the other version
            </Button>
          )}
          <Button onClick={() => onKeepMine(conflict?.revision)} data-testid="conflict-mine">
            Save mine instead
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
