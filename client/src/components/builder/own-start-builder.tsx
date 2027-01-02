import type { ConfigField } from "@woofx3/api/ui-schema";
import { type ReactNode, useMemo, useState } from "react";
import { useAlertWidgetNames } from "@/engine/hooks/use-scenes";
import { useCollapsedSidebar } from "@/hooks/use-collapsed-sidebar";
import { useThingNames } from "@/hooks/use-thing-names";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import type { Session } from "@/lib/builder/session";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { AlertLookEditor } from "./alert-look-editor";
import { BuilderView } from "./builder-view";
import { useLoadedNames } from "./loaded-names";

interface OwnStartBuilderProps {
  /** Must say what starts it. */
  catalog: BuilderCatalog;
  /** Where it opens. Its start is fixed, so it always has one. */
  opened: Session & { tree: WorkflowTree };
  startSettings: ReactNode;
  leaveLabel: string;
  controls: (tree: WorkflowTree) => ReactNode;
  notice?: ReactNode;
  /** Called with every change to what it does. */
  onTree?: (tree: WorkflowTree) => void;
  onLeave: () => void;
}

/** The builder for something with a start of its own, kept by the page that shows it. */
export function OwnStartBuilder({
  catalog,
  opened,
  startSettings,
  leaveLabel,
  controls,
  notice,
  onTree,
  onLeave,
}: OwnStartBuilderProps) {
  useCollapsedSidebar();
  const [session, setSession] = useState<Session>(opened);
  const [look, setLook] = useState<{ nodeId: string; fieldId: string } | null>(null);
  const tree = session.tree ?? opened.tree;
  const trees = useMemo(() => [tree], [tree]);
  const { loadedFor, loaders } = useLoadedNames(trees, catalog);
  const names = useThingNames(loadedFor(tree));
  const hasAlertBoxes = (useAlertWidgetNames()?.length ?? 0) > 1;

  const change = (next: Session) => {
    setSession(next);
    if (next.tree !== null && next.tree !== session.tree) {
      onTree?.(next.tree);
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
        leaveLabel={leaveLabel}
        startSettings={startSettings}
        controls={controls(tree)}
        notice={notice}
      />
    </>
  );
}
