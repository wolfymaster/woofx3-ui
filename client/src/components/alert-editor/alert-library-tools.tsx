import { BookmarkPlus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { useAlertLibrary } from "@/engine/hooks/use-alert-library";
import type { AlertLayoutSession } from "@/hooks/use-alert-layout-editor";
import { useToast } from "@/hooks/use-toast";
import { libraryAlertEditorPath } from "@/lib/alert-editor-route";
import { inlineCopyOfLibraryAlert, unfilledInputsText, withLayersOf } from "@/lib/alert-library";
import type { VariableOption } from "@/lib/workflow-variables";
import { AddLibraryAlertDialog, type LibraryAlert, LibraryAlertList } from "./alert-library-panel";
import { SaveToLibraryDialog } from "./save-to-library-dialog";

export interface AlertLibraryTools {
  /** The palette's Library tab: copies a library alert's layers onto the canvas. */
  tab: ReactNode;
  /** Stores a copy of the alert being edited in the library. */
  saveButton: ReactNode;
  dialogs: ReactNode;
}

/** What the alert library adds to the editor of a step's own alert. */
export function useAlertLibraryTools(
  session: AlertLayoutSession | null,
  availableVariables: VariableOption[],
  /** Runs a departure, after asking about unsaved edits. */
  leaveTo: (go: () => void) => void
): AlertLibraryTools {
  const { alerts } = useAlertLibrary();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [adding, setAdding] = useState<LibraryAlert | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const add = (alert: LibraryAlert) => {
    setAdding(null);
    const current = session?.state.doc ?? null;
    if (session === null || current === null) {
      return;
    }
    const { doc: copy, unfilled } = inlineCopyOfLibraryAlert(alert, availableVariables);
    session.replace(withLayersOf(current, copy));
    session.editor.dispatch("selection.clear");
    if (unfilled.length > 0) {
      toast({ title: "Some fields were left blank", description: unfilledInputsText(unfilled) });
    }
  };

  return {
    tab: (
      <LibraryAlertList
        alerts={alerts}
        onPick={setAdding}
        onEdit={(alert) => leaveTo(() => navigate(libraryAlertEditorPath(alert.engineCompositionId)))}
      />
    ),
    saveButton: (
      <Button
        variant="outline"
        onClick={() => setIsSaving(true)}
        disabled={session === null}
        data-testid="button-save-to-library"
      >
        <BookmarkPlus className="mr-2 h-4 w-4" aria-hidden="true" />
        Save to library
      </Button>
    ),
    dialogs: (
      <>
        <AddLibraryAlertDialog alert={adding} onClose={() => setAdding(null)} onConfirm={add} />
        <SaveToLibraryDialog
          open={isSaving}
          onOpenChange={setIsSaving}
          doc={session?.state.doc ?? null}
          availableVariables={availableVariables}
          takenNames={alerts?.map((alert) => alert.name)}
          onSaved={() => setIsSaving(false)}
        />
      </>
    ),
  };
}
