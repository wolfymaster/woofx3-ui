import type { ConfigField } from "@woofx3/api/ui-schema";
import { Loader2 } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { AlertLookEditor } from "@/components/builder/alert-look-editor";
import { BuilderView } from "@/components/builder/builder-view";
import { useLoadedNames } from "@/components/builder/loaded-names";
import { Button } from "@/components/ui/button";
import { useAlertWidgetNames } from "@/engine/hooks/use-scenes";
import { useCollapsedSidebar } from "@/hooks/use-collapsed-sidebar";
import { useThingNames } from "@/hooks/use-thing-names";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { readinessOf } from "@/lib/builder/save";
import { type Session, startFixed } from "@/lib/builder/session";
import { withCommandStart } from "@/lib/command-start";
import { jsonEqual, type StepNode, type WorkflowTree } from "@/lib/workflow-tree";

interface CommandBuilderProps {
  catalog: BuilderCatalog;
  isNew: boolean;
  /** The command's steps when it was opened. Changes to them go out through `onSteps`. */
  tree: WorkflowTree;
  /** The steps the engine has, which an unsaved copy opened as `tree` can differ from. */
  storedSteps: readonly StepNode[];
  /** The command as its field holds it: the word, then its inputs. */
  input: string;
  /** The command's own settings, shown where its start is changed. */
  settings: ReactNode;
  /** Why the last save didn't work. */
  problem: string | null;
  changed: boolean;
  /** Whether saving it as it is does something, as after its steps couldn't be set up. */
  canRetry: boolean;
  saving: boolean;
  onSteps: (tree: WorkflowTree) => void;
  onSave: () => void;
  onLeave: () => void;
}

/** A chat command in the alert builder: always started by the command itself, and followed by any steps. */
export function CommandBuilder({
  catalog: installed,
  isNew,
  tree: opened,
  storedSteps,
  input,
  settings,
  problem,
  changed,
  canRetry,
  saving,
  onSteps,
  onSave,
  onLeave,
}: CommandBuilderProps) {
  useCollapsedSidebar();
  const [session, setSession] = useState(() => startFixed(opened, isNew ? "start" : "next"));
  const [look, setLook] = useState<{ nodeId: string; fieldId: string } | null>(null);
  const tree = session.tree ?? opened;
  const { event } = tree.trigger;
  const catalog = useMemo(() => withCommandStart(installed, event, input), [installed, event, input]);
  const trees = useMemo(() => [tree], [tree]);
  const { loadedFor, loaders } = useLoadedNames(trees, catalog);
  const names = useThingNames(loadedFor(tree));
  const hasAlertBoxes = (useAlertWidgetNames()?.length ?? 0) > 1;
  // A command can be kept without steps, but not with one left half answered here: it would run like that.
  // One stored that way already does, so its other settings can still be saved.
  const isOpen =
    tree.steps.length > 0 && !jsonEqual(tree.steps, storedSteps) && readinessOf(tree, catalog) !== "finished";

  const change = (next: Session) => {
    setSession(next);
    if (next.tree !== null && next.tree !== session.tree) {
      onSteps(next.tree);
    }
  };

  if (look !== null) {
    return (
      <AlertLookEditor
        tree={tree}
        stepId={look.nodeId}
        fieldId={look.fieldId}
        catalog={catalog}
        problem={null}
        onCancel={() => setLook(null)}
        onDone={(next) => {
          change({ ...session, tree: next, cursor: { at: "next", nodeId: look.nodeId } });
          setLook(null);
        }}
      />
    );
  }
  return (
    <>
      {loaders}
      <BuilderView
        session={session}
        catalog={catalog}
        names={names}
        isWorthAsking={(field: ConfigField) => hasAlertBoxes && field.source?.kind === "alertWidgets"}
        onChange={change}
        onLook={(nodeId, fieldId) => setLook({ nodeId, fieldId })}
        onLeave={onLeave}
        leaveLabel="Commands"
        startSettings={settings}
        controls={
          <div className="ml-auto flex items-center gap-2">
            {changed && (
              <output className="text-sm text-muted-foreground" data-testid="text-command-unsaved">
                {isOpen ? "Can't save yet. Answer the question first." : "Unsaved changes"}
              </output>
            )}
            <Button
              onClick={onSave}
              disabled={saving || isOpen || !(changed || canRetry)}
              data-testid="button-save-command"
            >
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Save
            </Button>
          </div>
        }
        notice={
          problem && (
            <p className="mb-4 text-sm text-destructive" role="alert" data-testid="builder-problem">
              {problem}
            </p>
          )
        }
      />
    </>
  );
}
