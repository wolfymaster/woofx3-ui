import { Loader2 } from "lucide-react";
import { lazy } from "react";
import { Redirect } from "wouter";
import { AdminOnly } from "@/components/layout/admin-only";
import { useApiKeysEnabled } from "@/hooks/use-api-keys-enabled";

const AdminApiKeys = lazy(() => import("@/pages/admin/api-keys"));

/** `/admin/api-keys`: the page for a viewer with the flag, and on to the Admin section's first page without it. */
export function ApiKeysRoute() {
  const enabled = useApiKeysEnabled();
  if (enabled === undefined) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!enabled) {
    return <Redirect to="/admin" replace />;
  }
  return (
    <AdminOnly>
      <AdminApiKeys />
    </AdminOnly>
  );
}
