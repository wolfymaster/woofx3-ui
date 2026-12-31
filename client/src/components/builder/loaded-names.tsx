import type { ConfigField } from "@woofx3/api/ui-schema";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { FieldOptionsLoader } from "@/components/triggers/field-options-loader";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import type { ThingNames } from "@/lib/builder/sentence";
import { settingsOf } from "@/lib/builder/settings";
import { stepLists } from "@/lib/builder/tree-reading";
import { fieldOptionsReferenceOf } from "@/lib/field-options-reference";
import { fieldOptionsRequestKey } from "@/lib/field-options-request";
import type { WorkflowTree } from "@/lib/workflow-tree";

type Loaded = NonNullable<ThingNames["loaded"]>;
type Labels = ReadonlyMap<string, string>;

interface ListedAnswer {
  nodeId: string;
  field: ConfigField;
  /** The same for every setting that is answered from the same list. */
  listKey: string;
}

/**
 * The names of answers a service lists, such as rewards, which a saved alert holds only the
 * ids of. Each list is asked for once, however many alerts use it.
 */
export function useLoadedNames(
  trees: readonly WorkflowTree[],
  catalog: BuilderCatalog
): {
  loadedFor: (tree: WorkflowTree) => Loaded | undefined;
  /** Must be rendered for the names to load. Draws nothing. */
  loaders: ReactNode;
} {
  const [lists, setLists] = useState<ReadonlyMap<string, Labels>>(new Map());
  const onLoaded = useCallback((listKey: string, labels: Labels) => {
    setLists((before) => new Map(before).set(listKey, labels));
  }, []);
  const answers = useMemo(() => new Map(trees.map((tree) => [tree, listedAnswers(tree, catalog)])), [trees, catalog]);
  const loaded = useMemo(
    () => new Map([...answers].map(([tree, listed]) => [tree, labelsByNode(listed, lists)])),
    [answers, lists]
  );
  const loadedFor = useCallback((tree: WorkflowTree) => loaded.get(tree), [loaded]);
  const fields = new Map([...answers.values()].flat().map(({ listKey, field }) => [listKey, field]));
  return {
    loadedFor,
    loaders: [...fields].map(([listKey, field]) => (
      <ListNames key={listKey} listKey={listKey} field={field} onLoaded={onLoaded} />
    )),
  };
}

function listedAnswers(tree: WorkflowTree, catalog: BuilderCatalog): ListedAnswer[] {
  const nodeIds = [tree.trigger.id, ...stepLists(tree.steps).flatMap(({ steps }) => steps.map((step) => step.id))];
  return nodeIds.flatMap((nodeId) =>
    settingsOf(tree, nodeId, catalog).flatMap(({ field, value }) => {
      const reference = field.source?.kind === "internal" ? fieldOptionsReferenceOf(field.source) : undefined;
      return reference && value !== undefined ? [{ nodeId, field, listKey: fieldOptionsRequestKey(reference) }] : [];
    })
  );
}

function labelsByNode(answers: readonly ListedAnswer[], lists: ReadonlyMap<string, Labels>): Loaded {
  const byNode = new Map<string, Map<string, Labels>>();
  for (const { nodeId, field, listKey } of answers) {
    const labels = lists.get(listKey);
    if (labels) {
      byNode.set(nodeId, new Map(byNode.get(nodeId)).set(field.id, labels));
    }
  }
  return byNode;
}

function ListNames({
  listKey,
  field,
  onLoaded,
}: {
  listKey: string;
  field: ConfigField;
  onLoaded: (listKey: string, labels: Labels) => void;
}) {
  const report = useCallback<Parameters<typeof FieldOptionsLoader>[0]["onLoaded"]>(
    (_, { options, loading }) => {
      if (!loading) {
        onLoaded(listKey, new Map(options.map((option) => [option.value, option.label])));
      }
    },
    [listKey, onLoaded]
  );
  return <FieldOptionsLoader field={field} onLoaded={report} />;
}
