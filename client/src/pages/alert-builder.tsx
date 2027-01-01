import { unescapeDollarKeys } from "@shared/dollar-keys";
import type { WorkflowDefinition } from "@woofx3/api";
import { Bell, Loader2 } from "lucide-react";
import { useMemo, useRef } from "react";
import { useLocation, useParams, useSearch } from "wouter";
import { AlertBuilder, type OpenedFrom } from "@/components/builder/alert-builder";
import { EmptyState } from "@/components/common/empty-state";
import { useEngineScope } from "@/engine/context";
import { useResourceInstances } from "@/engine/hooks/use-module-resources";
import { useWorkflow } from "@/engine/hooks/use-workflows";
import { useBuilderCatalog } from "@/hooks/use-builder-catalog";
import { useCollapsedSidebar } from "@/hooks/use-collapsed-sidebar";
import { ALERT_FROM_PARAM, ALERT_TOPIC_PARAM, ALERT_WITH_PARAM } from "@/lib/alert-editor-route";
import { openSaved } from "@/lib/builder/saved";
import { beginningAbout } from "@/lib/resource-alerts";
import { resourceName } from "@/lib/resource-instance";
import { resourceInstancePath } from "@/lib/resource-kind-route";
import { sessionStorageOrNull } from "@/lib/twitch-scope-banner";

export default function AlertBuilderPage() {
  useCollapsedSidebar();
  const [, navigate] = useLocation();
  const { workflowId = null } = useParams<{ workflowId?: string }>();
  const { instanceId } = useEngineScope();
  const catalog = useBuilderCatalog();
  const search = new URLSearchParams(useSearch());
  const topicId = search.get(ALERT_TOPIC_PARAM);
  const fromId = search.get(ALERT_FROM_PARAM);
  const ref = search.get(ALERT_WITH_PARAM);
  const instances = useResourceInstances();
  const from = fromId === null ? undefined : instances?.find(({ canonicalId }) => canonicalId === fromId);
  const startOn = catalog?.shelves.find(({ id, kind }) => id === topicId && kind === "trigger");
  const saved = useWorkflow(workflowId);
  const storage = useMemo(sessionStorageOrNull, []);
  // An alert made here gets its own address while it stays open, so that must not open it again. A ref, because
  // React draws a new address before state set along with it, and for that one draw it would look like another alert.
  const createdId = useRef<string | null>(null);
  const isNew = workflowId === null || workflowId === createdId.current;

  const definition = saved?.definition;
  const opened = useMemo(
    () => (definition === undefined ? null : openSaved(unescapeDollarKeys(definition) as WorkflowDefinition)),
    [definition]
  );

  if (
    catalog === null ||
    instanceId === null ||
    (fromId !== null && instances === undefined) ||
    (!isNew && saved === undefined)
  ) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const openedFrom: OpenedFrom | undefined = from && {
    id: from.canonicalId,
    returnTo: { path: resourceInstancePath(from), label: resourceName(from) },
    beginning: ref === null ? undefined : beginningAbout(from, ref, catalog),
  };
  const shared = {
    openedFrom,
    instanceId,
    catalog,
    storage,
    isOn: saved?.isEnabled ?? false,
    savedRevision: saved?.revision,
    onCreated: (id: string) => {
      createdId.current = id;
    },
  };
  if (isNew) {
    return <AlertBuilder key="new" {...shared} opened={null} startOn={startOn?.id} />;
  }
  if (!saved || !opened?.editable) {
    return (
      <div className="p-8">
        <EmptyState
          icon={Bell}
          title={saved ? "This alert can't be changed here" : "This alert isn't here anymore"}
          description={opened && !opened.editable ? opened.reason : "It may have been deleted."}
          action={{ label: "Back to alerts", onClick: () => navigate("/stream/alerts") }}
        />
      </div>
    );
  }
  const { engineWorkflowId, revision } = saved;
  const { name, description } = opened.tree.workflow ?? {};
  const words = { name: String(name ?? ""), ...(typeof description === "string" ? { description } : {}) };
  return (
    <AlertBuilder
      key={engineWorkflowId}
      {...shared}
      opened={{ engineWorkflowId, ...words, tree: opened.tree, revision }}
    />
  );
}
