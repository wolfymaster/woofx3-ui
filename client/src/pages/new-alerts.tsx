import { Loader2 } from "lucide-react";
import { useMemo } from "react";
import { AlertList } from "@/components/alerts/alert-list";
import { useRawWorkflowCatalog, useWorkflows } from "@/engine/hooks/use-workflows";
import { builderCatalog } from "@/lib/builder/catalog";

export default function NewAlerts() {
  const rows = useWorkflows();
  const catalogRows = useRawWorkflowCatalog();
  const catalog = useMemo(() => (catalogRows ? builderCatalog(catalogRows) : null), [catalogRows]);
  return (
    <div className="flex-1 overflow-auto">
      <div className="mx-auto w-full max-w-[1100px] px-4 pb-8 pt-6 sm:px-6">
        {rows === undefined || catalog === null ? (
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading your alerts" />
        ) : (
          <AlertList rows={rows} catalog={catalog} />
        )}
      </div>
    </div>
  );
}
