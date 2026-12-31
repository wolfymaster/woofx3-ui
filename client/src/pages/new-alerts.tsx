import { Loader2 } from "lucide-react";
import { useMemo } from "react";
import { useLocation } from "wouter";
import { AlertList } from "@/components/alerts/alert-list";
import { ALERTS_ACTIVITY_PATH, AlertsTabs } from "@/components/alerts/alerts-tabs";
import { AlertsDashboard } from "@/components/alerts/dashboard/alerts-dashboard";
import { PageHeader } from "@/components/layout/page-header";
import { useRawWorkflowCatalog, useWorkflows } from "@/engine/hooks/use-workflows";
import { useWorkflowCatalog } from "@/hooks/use-workflow-catalog";
import { useNotRunningWorkflows, useWorkflowHealthResyncOnMount } from "@/hooks/use-workflow-health";
import { buildAlertTree, flattenAlertTree } from "@/lib/alert-groups";
import { builderCatalog } from "@/lib/builder/catalog";

export default function NewAlerts() {
  const [location] = useLocation();
  return (
    <div className="flex-1 overflow-auto">
      <div className="mx-auto w-full max-w-[1100px] px-4 pb-8 pt-6 sm:px-6">
        {location === ALERTS_ACTIVITY_PATH ? <Activity /> : <MyAlerts />}
      </div>
    </div>
  );
}

function MyAlerts() {
  useWorkflowHealthResyncOnMount();
  const rows = useWorkflows();
  const { byId: refused } = useNotRunningWorkflows();
  const catalogRows = useRawWorkflowCatalog();
  const catalog = useMemo(() => (catalogRows ? builderCatalog(catalogRows) : null), [catalogRows]);
  if (rows === undefined || catalog === null) {
    return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading your alerts" />;
  }
  return <AlertList rows={rows} catalog={catalog} refused={refused} />;
}

function Activity() {
  const { triggerPresets } = useWorkflowCatalog();
  const sections = useMemo(() => flattenAlertTree(buildAlertTree(triggerPresets)), [triggerPresets]);
  return (
    <>
      <PageHeader title="Alerts" />
      <AlertsTabs current={ALERTS_ACTIVITY_PATH} />
      <AlertsDashboard sections={sections} />
    </>
  );
}
