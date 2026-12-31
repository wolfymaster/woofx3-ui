import { useMemo } from "react";
import { useResourceKinds } from "@/engine/hooks/use-module-resources";
import { useRawWorkflowCatalog } from "@/engine/hooks/use-workflows";
import { type BuilderCatalog, builderCatalog } from "@/lib/builder/catalog";

/** What the builder can offer; null while it loads. */
export function useBuilderCatalog(): BuilderCatalog | null {
  const rows = useRawWorkflowCatalog();
  const kinds = useResourceKinds();
  return useMemo(() => (rows && kinds ? builderCatalog(rows, kinds) : null), [rows, kinds]);
}
