import { Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Redirect, useLocation, useParams } from "wouter";
import { AlertLookEditor } from "@/components/builder/alert-look-editor";
import { useEngineScope } from "@/engine/context";
import { useRawWorkflowCatalog } from "@/engine/hooks/use-workflows";
import { useCollapsedSidebar } from "@/hooks/use-collapsed-sidebar";
import { alertBuilderPath } from "@/lib/alert-editor-route";
import { builderCatalog } from "@/lib/builder/catalog";
import { draftKey, keepDraft, readDraft } from "@/lib/builder/draft-store";
import { useLogger } from "@/lib/logger-context";
import { sessionStorageOrNull } from "@/lib/twitch-scope-banner";
import { findStepInTree } from "@/lib/workflow-tree";

/** The alert editor on one step of the alert the builder has open. Its result goes into the builder's unsaved copy. */
export default function AlertLookPage() {
  useCollapsedSidebar();
  const [, navigate] = useLocation();
  const { stepId, fieldId, workflowId = null } = useParams<{ stepId: string; fieldId: string; workflowId?: string }>();
  const { instanceId } = useEngineScope();
  const rows = useRawWorkflowCatalog();
  const catalog = useMemo(() => (rows ? builderCatalog(rows) : null), [rows]);
  const storage = useMemo(sessionStorageOrNull, []);
  const logger = useLogger();
  const [noRoom, setNoRoom] = useState(false);
  const key = instanceId === null ? null : draftKey(instanceId, workflowId);
  const draft = useMemo(() => (storage && key !== null ? readDraft(storage, key) : null), [storage, key]);

  if (catalog === null || key === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const builder = alertBuilderPath(workflowId);
  if (storage === null || draft === null || findStepInTree(draft.tree.steps, stepId)?.type !== "action") {
    // Opened from a bookmark or in another tab: there is no unsaved copy here to change.
    return <Redirect to={builder} replace />;
  }
  const back = () => navigate(builder, { replace: true });
  return (
    <AlertLookEditor
      tree={draft.tree}
      stepId={stepId}
      fieldId={fieldId}
      catalog={catalog}
      problem={noRoom ? "Your browser has no room to keep this alert. Remove a large widget and try again." : null}
      onCancel={back}
      onDone={(tree) => {
        try {
          keepDraft(storage, key, { ...draft, tree, cursor: { at: "next", nodeId: stepId } });
        } catch (error) {
          logger.warn("Couldn't hand an alert back to the builder", { error });
          setNoRoom(true);
          return;
        }
        back();
      }}
    />
  );
}
