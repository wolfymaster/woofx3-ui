import type { ConfigField } from "@woofx3/api/ui-schema";
import { useCallback, useMemo, useState } from "react";
import { FieldOptionsLoader } from "@/components/triggers/field-options-loader";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import type { ThingNames } from "@/lib/builder/sentence";
import { settingsOf } from "@/lib/builder/settings";
import { stepLists } from "@/lib/builder/tree-reading";
import type { WorkflowTree } from "@/lib/workflow-tree";

type Loaded = NonNullable<ThingNames["loaded"]>;

/** The names of answers a service lists, such as rewards, which a saved alert holds only the ids of. */
export function useLoadedNames(): {
  loaded: Loaded;
  onLoaded: (nodeId: string, field: ConfigField, names: ReadonlyMap<string, string>) => void;
} {
  const [loaded, setLoaded] = useState<Loaded>(new Map());
  const onLoaded = useCallback((nodeId: string, field: ConfigField, names: ReadonlyMap<string, string>) => {
    setLoaded((before) => new Map(before).set(nodeId, new Map(before.get(nodeId)).set(field.id, names)));
  }, []);
  return { loaded, onLoaded };
}

/** Asks for the names of every chosen answer that a service lists. Draws nothing. */
export function LoadedNames({
  tree,
  catalog,
  onLoaded,
}: {
  tree: WorkflowTree;
  catalog: BuilderCatalog;
  onLoaded: ReturnType<typeof useLoadedNames>["onLoaded"];
}) {
  const chosen = useMemo(() => {
    const nodeIds = [tree.trigger.id, ...stepLists(tree.steps).flatMap(({ steps }) => steps.map((step) => step.id))];
    return nodeIds.flatMap((nodeId) =>
      settingsOf(tree, nodeId, catalog)
        .filter(({ field, value }) => field.source?.kind === "internal" && value !== undefined)
        .map(({ field }) => ({ nodeId, field }))
    );
  }, [tree, catalog]);
  return chosen.map(({ nodeId, field }) => (
    <NodeNames key={`${nodeId} ${field.id}`} nodeId={nodeId} field={field} onLoaded={onLoaded} />
  ));
}

function NodeNames({
  nodeId,
  field,
  onLoaded,
}: {
  nodeId: string;
  field: ConfigField;
  onLoaded: ReturnType<typeof useLoadedNames>["onLoaded"];
}) {
  const report = useCallback<Parameters<typeof FieldOptionsLoader>[0]["onLoaded"]>(
    (_, { options, loading }) => {
      if (!loading) {
        onLoaded(nodeId, field, new Map(options.map((option) => [option.value, option.label])));
      }
    },
    [nodeId, field, onLoaded]
  );
  return <FieldOptionsLoader field={field} onLoaded={report} />;
}
