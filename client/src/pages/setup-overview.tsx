import { ListChecks, Loader2 } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { GettingStartedChecklist, useGettingStarted } from "@/components/dashboard/getting-started-checklist";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { useInstance } from "@/hooks/use-instance";

/** Setup's first page: the getting started checklist, kept in view once it is finished. */
export default function SetupOverview() {
  const { instance } = useInstance();
  const state = useGettingStarted(instance?._id ?? null);

  return (
    <div className="container mx-auto max-w-3xl p-6">
      <PageHeader title="Overview" description="What is set up, and what is left to do." />
      {state.status === "loading" && (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}
      {state.status === "dismissed" && (
        <EmptyState
          icon={ListChecks}
          title="Getting started was dismissed"
          description="Someone in this account closed the checklist for everyone. Everything it covered is in the menu."
        />
      )}
      {(state.status === "open" || state.status === "finished") && (
        <Card className="overflow-hidden">
          <GettingStartedChecklist gettingStarted={state.gettingStarted} />
        </Card>
      )}
    </div>
  );
}
