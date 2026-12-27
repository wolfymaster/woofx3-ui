import { Bell } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export default function NewAlerts() {
  return (
    <div className="flex-1 overflow-auto">
      <div className="mx-auto w-full max-w-[1200px] px-4 pb-8 pt-6 sm:px-6">
        <PageHeader title="Alerts" description="You're trying out the new Alerts page." />
        <EmptyState
          icon={Bell}
          title="Your alerts will show up here"
          description="The alerts you already set up keep running as usual."
        />
      </div>
    </div>
  );
}
