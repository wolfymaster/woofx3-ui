import { DashboardView } from "@/components/dashboard/dashboard-view";
import { useStageLayout } from "@/hooks/use-stage-layout";
import { DashboardCatalogProvider } from "@/lib/dashboard-widgets/catalog";
import { hostedDashboardCatalog } from "@/lib/dashboard-widgets/hosted-catalog";

/** The hosted app's dashboard, with every widget. */
export default function Dashboard() {
  const stages = useStageLayout() === true;
  return (
    <DashboardCatalogProvider catalog={hostedDashboardCatalog}>
      <DashboardView tabsOnTop={stages} />
    </DashboardCatalogProvider>
  );
}
