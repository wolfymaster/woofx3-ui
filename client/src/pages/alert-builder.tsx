import { Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { BuilderView } from "@/components/builder/builder-view";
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
  const names = useThingNames();
  const [session, setSession] = useState(() => startSession(null));

  if (catalog === null) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return (
    <BuilderView
      session={session}
      catalog={catalog}
      names={names}
      onChange={setSession}
      onLeave={() => navigate(ALERTS_PATH)}
    />
  );
}
