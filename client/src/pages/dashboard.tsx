import { useStore } from "@nanostores/react";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { DashboardCatalogProvider } from "@/lib/dashboard-widgets/catalog";
import { hostedDashboardCatalog } from "@/lib/dashboard-widgets/hosted-catalog";
import { $stageLayout } from "@/lib/stage-layout";

/** The hosted app's dashboard, with every widget. */
export default function Dashboard() {
  return (
    <DashboardCatalogProvider catalog={hostedDashboardCatalog}>
      <DashboardView tabsOnTop={useStore($stageLayout) === true} />
    </DashboardCatalogProvider>
  );
}
