import { Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { BuilderView } from "@/components/builder/builder-view";
import { LoadedNames, useLoadedNames } from "@/components/builder/loaded-names";
import { useAlertWidgetNames } from "@/engine/hooks/use-scenes";
import { useRawWorkflowCatalog } from "@/engine/hooks/use-workflows";
import { useCollapsedSidebar } from "@/hooks/use-collapsed-sidebar";
import { useThingNames } from "@/hooks/use-thing-names";
import { builderCatalog } from "@/lib/builder/catalog";
import { startSession } from "@/lib/builder/session";

const ALERTS_PATH = "/stream/alerts";

export default function AlertBuilderPage() {
  useCollapsedSidebar();
  const [, navigate] = useLocation();
  const rows = useRawWorkflowCatalog();
  const catalog = useMemo(() => (rows ? builderCatalog(rows) : null), [rows]);
  const { loaded, onLoaded } = useLoadedNames();
  const names = useThingNames(loaded);
  // With one alert box there is nothing to choose, so where an alert plays is only asked once there are more.
  const hasAlertBoxes = (useAlertWidgetNames()?.length ?? 0) > 1;
  const [session, setSession] = useState(() => startSession(null));

  if (catalog === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return (
    <>
      {session.tree && <LoadedNames tree={session.tree} catalog={catalog} onLoaded={onLoaded} />}
      <BuilderView
        session={session}
        catalog={catalog}
        names={names}
        isWorthAsking={(field) => hasAlertBoxes && field.source?.kind === "alertWidgets"}
        onChange={setSession}
        onLeave={() => navigate(ALERTS_PATH)}
      />
    </>
  );
}
