import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { startFixed } from "@/lib/builder/session";
import {
  $macroDraft,
  MACRO_ACTION_PATH,
  type MacroDraft,
  macroSteps,
  macroTree,
  withButtonStart,
} from "@/lib/macro-action";
import { storedExpressionProblem } from "@/lib/variable-display";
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
    const tree = macroTree(draft.input.config);
    return { ...startFixed(tree, "next"), tree };
  });
  const [tree, setTree] = useState(opened.tree);
  const [problem, setProblem] = useState<string | null>(null);
  const changed = !jsonEqual(tree, opened.tree);
  const { leaveTo, isAsking, discard, keepEditing } = useDiscardGuard(changed);
  useUnloadWarning(changed);
  useAskingLinks(changed, (href) => leaveTo(() => navigate(href)));
  const keepDraft = useDroppedDraft(draft.returnTo);
  const goBack = () => {
    keepDraft();
    navigate(draft.returnTo);
  };

  const save = () => {
    const unusable = storedExpressionProblem(tree.steps);
    if (unusable !== null) {
      setProblem(unusable);
      return;
    }
    $macroDraft.set({ ...draft, input: { ...draft.input, config: { steps: macroSteps(tree) } } });
    goBack();
  };

  return (
    <>
      <OwnStartBuilder
        catalog={catalog}
        opened={opened}
        onTree={(next) => {
          setTree(next);
          setProblem(null);
        }}
        notice={
          problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )
        }
        onLeave={() => leaveTo(goBack)}
        leaveLabel="Macro pad"
        startSettings={
          <p className="text-sm text-muted-foreground">
            It starts when you press the button. Write <code className="font-mono">{"{{name}}"}</code> in any text to be
            asked for it each time.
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

/** Asks before a link elsewhere on the screen, such as the side menu's, throws the changes away. */
function useAskingLinks(isDirty: boolean, onLeave: (href: string) => void) {
  useEffect(() => {
    if (!isDirty) {
      return;
    }
    const ask = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      const opensElsewhere = event.ctrlKey || event.metaKey || event.shiftKey || link?.target === "_blank";
      if (link === null || opensElsewhere || link.origin !== window.location.origin) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onLeave(link.pathname + link.search + link.hash);
    };
    // Captured at the window, so it runs before the link's own handler.
    window.addEventListener("click", ask, true);
    return () => window.removeEventListener("click", ask, true);
  }, [isDirty, onLeave]);
}

/**
 * Drops the draft when this page is left for anywhere but the macro pad, which would open an old copy of it later.
 * Call what it returns before going back there: the address in `returnTo` is decoded, so comparing it with the
 * browser's, which is all there is when the browser's own Back is used, can miss a match.
 */
function useDroppedDraft(returnTo: string): () => void {
  const isKept = useRef(false);
  useEffect(
    () => () => {
      const { pathname, search } = window.location;
      if (!isKept.current && pathname !== MACRO_ACTION_PATH && pathname + search !== returnTo) {
        $macroDraft.set(null);
      }
    },
    [returnTo]
  );
  return () => {
    isKept.current = true;
  };
}
