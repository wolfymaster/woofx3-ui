import { Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Redirect, useLocation } from "wouter";
import { OwnStartBuilder } from "@/components/builder/own-start-builder";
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
import { useBuilderCatalog } from "@/hooks/use-builder-catalog";
import { useDiscardGuard } from "@/hooks/use-discard-guard";
import { useUnloadWarning } from "@/hooks/use-unload-warning";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { readinessOf } from "@/lib/builder/save";
import { startOneStep } from "@/lib/builder/session";
import {
  $macroDraft,
  type MacroDraft,
  macroActionOf,
  macroActionTree,
  openMacroAction,
  storableMacroAction,
  withButtonStart,
} from "@/lib/macro-action";
import { jsonEqual } from "@/lib/workflow-tree";

/** What a macro pad button does, made in the alert builder. The button's own editor opens again afterwards. */
export default function MacroActionPage() {
  const [draft] = useState(() => $macroDraft.get());
  const installed = useBuilderCatalog();
  const catalog = useMemo(() => installed && withButtonStart(installed), [installed]);
  if (draft === null) {
    // Opened by its address, so there is no button to make it for.
    return <Redirect to="/" replace />;
  }
  return catalog === null ? (
    <div className="flex h-full items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  ) : (
    <ActionBuilder draft={draft} catalog={catalog} />
  );
}

function ActionBuilder({ draft, catalog }: { draft: MacroDraft; catalog: BuilderCatalog }) {
  const [, navigate] = useLocation();
  const [opened] = useState(() => {
    const { actionStep } = draft.input.config;
    const tree = macroActionTree(actionStep ? openMacroAction(actionStep) : null);
    return { ...startOneStep(tree), tree };
  });
  const [tree, setTree] = useState(opened.tree);
  const changed = !jsonEqual(tree, opened.tree);
  const { leaveTo, isAsking, discard, keepEditing } = useDiscardGuard(changed);
  useUnloadWarning(changed);

  const save = () => {
    const step = macroActionOf(tree);
    if (step === null) {
      throw new Error("a button's action is saved before one is picked");
    }
    const { input } = draft;
    $macroDraft.set({
      ...draft,
      input: { ...input, config: { ...input.config, actionStep: storableMacroAction(step) } },
    });
    navigate(draft.returnTo);
  };

  return (
    <>
      <OwnStartBuilder
        catalog={catalog}
        opened={opened}
        onTree={setTree}
        onLeave={() => leaveTo(() => navigate(draft.returnTo))}
        leaveLabel="Macro pad"
        startSettings={
          <p className="text-sm text-muted-foreground">
            It starts when you press the button. To do several things with one press, make an alert and pick that for
            the button.
          </p>
        }
        controls={(current) => (
          <Button
            className="ml-auto"
            onClick={save}
            disabled={readinessOf(current, catalog) !== "finished"}
            data-testid="button-save-macro-action"
          >
            Save and go back
          </Button>
        )}
      />
      <AlertDialog open={isAsking} onOpenChange={(open) => (open ? undefined : keepEditing())}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>The button goes back to what it did before these changes.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={discard} data-testid="builder-discard">
              Leave without saving
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
