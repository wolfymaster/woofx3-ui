import { Loader2 } from "lucide-react";
import { useUpdateActivity } from "./use-ready-update";

/**
 * Covers the app while it hands over to the installer: the engine stops first,
 * which can take a while, and then the app closes and opens again by itself.
 */
export function UpdateInstalling() {
  const activity = useUpdateActivity();
  if (activity.kind !== "installing") {
    return null;
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background p-6"
      role="alert"
      data-testid="update-installing"
    >
      <div className="max-w-md space-y-3 text-center">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-muted-foreground" />
        <p className="text-sm font-medium">Updating woofx3 to {activity.version}…</p>
        <p className="text-xs text-muted-foreground">
          woofx3 will close for a moment and open again by itself. Please keep this computer on until it does.
        </p>
      </div>
    </div>
  );
}
