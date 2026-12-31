import { Loader2 } from "lucide-react";
import { useMemo } from "react";
import {
  AlertEditorFrame,
  DiscardAlertChangesDialog,
  useAlertEditorView,
} from "@/components/alert-editor/alert-layout-editor";
import { useAlertLibraryTools } from "@/components/alert-editor/alert-library-tools";
import { Button } from "@/components/ui/button";
import { useAlertLayoutEditor } from "@/hooks/use-alert-layout-editor";
import { useDiscardGuard } from "@/hooks/use-discard-guard";
import { useThingNames } from "@/hooks/use-thing-names";
import { useUnloadWarning } from "@/hooks/use-unload-warning";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { detailsBefore } from "@/lib/builder/scope";
import { sentenceOf } from "@/lib/builder/sentence";
import { answerSetting, settingsOf } from "@/lib/builder/settings";
import type { WorkflowTree } from "@/lib/workflow-tree";

interface AlertLookEditorProps {
  tree: WorkflowTree;
  stepId: string;
  /** The step's setting that holds what the alert looks like. */
  fieldId: string;
  catalog: BuilderCatalog;
  /** Why the result could not be handed back. */
  problem: string | null;
  onCancel: () => void;
  onDone: (tree: WorkflowTree) => void;
}

/** The alert editor's page on a step's own alert. Its text can use what the alert knows by that step. */
export function AlertLookEditor({ tree, stepId, fieldId, catalog, problem, onCancel, onDone }: AlertLookEditorProps) {
  const setting = settingsOf(tree, stepId, catalog).find(({ field }) => field.id === fieldId);
  const session = useAlertLayoutEditor(setting?.value);
  const variables = useMemo(
    () =>
      detailsBefore(tree, stepId, catalog).map(({ ref, label, group, kind }) => ({
        value: ref,
        label,
        group,
        type: kind,
      })),
    [tree, stepId, catalog]
  );
  const view = useAlertEditorView(session, variables);
  const names = useThingNames();
  const isDirty = session?.isDirty === true;
  const { leaveTo, isAsking, discard, keepEditing } = useDiscardGuard(isDirty);
  useUnloadWarning(isDirty);
  const library = useAlertLibraryTools(session, variables, leaveTo);

  if (session === null || view === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const done = () => {
    const value = session.changedLayout();
    if (value === null) {
      onCancel();
      return;
    }
    onDone(answerSetting(tree, stepId, fieldId, { value }, catalog));
  };
  const use = (
    <Button onClick={done} data-testid="look-use">
      Use this alert
    </Button>
  );
  return (
    <>
      <AlertEditorFrame
        session={session}
        view={view}
        title={setting?.field.label ?? "Alert"}
        context={sentenceOf(tree, catalog, names)}
        backLabel="your alert"
        onBack={() => leaveTo(onCancel)}
        library={library.tab}
        notice={
          problem && (
            <p className="border-b px-4 py-2 text-sm text-destructive" role="alert">
              {problem}
            </p>
          )
        }
        actions={
          <>
            {library.saveButton}
            {use}
          </>
        }
        phoneAction={use}
      />
      <DiscardAlertChangesDialog
        open={isAsking}
        onOpenChange={(open) => (open ? undefined : keepEditing())}
        onDiscard={discard}
      />
      {library.dialogs}
    </>
  );
}
