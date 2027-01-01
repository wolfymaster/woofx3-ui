import { Check, Loader2, XCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { CommandConflictsDialog } from "@/components/modules/command-conflicts-dialog";
import {
  ApproveModulePermissionsDialog,
  ModuleLocalEndpointList,
  ModulePermissionList,
} from "@/components/modules/module-permissions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { InstalledModule } from "@/engine/types";
import { type AvailableUpdate, newAccess, useLibraryUpdates } from "@/hooks/use-library-updates";
import { libraryItemPath } from "@/lib/new-store-route";
import type { QueuedUpdate } from "@/lib/update-queue";

interface LibraryUpdatesProps {
  modules: readonly InstalledModule[] | undefined;
  /** Called with the new module key each time one finishes. */
  onUpdated: (moduleKey: string) => void;
}

/** Every installed item with a newer version, and one button that updates them in turn. */
export function LibraryUpdates({ modules, onUpdated }: LibraryUpdatesProps) {
  const { updates, unchecked, queue, running, updateAll, conflictsDialogProps, approvalDialogProps } =
    useLibraryUpdates(modules, onUpdated);
  const [asking, setAsking] = useState<AvailableUpdate[] | null>(null);
  const finished = queue.filter(({ listingId }) => !updates.some((update) => update.listingId === listingId));
  if (updates.length === 0 && finished.length === 0 && unchecked === 0) {
    return null;
  }

  const start = () => {
    if (updates.some((update) => newAccess(update) !== null)) {
      setAsking(updates);
      return;
    }
    updateAll(updates);
  };

  return (
    <section aria-label="Updates" data-testid="library-updates" className="border-b px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-medium text-muted-foreground">Updates</h2>
        {updates.length > 0 && (
          <Button size="sm" variant="outline" onClick={start} disabled={running} data-testid="button-update-all">
            {updates.length === 1 ? "Update" : `Update all ${updates.length}`}
          </Button>
        )}
      </div>
      <ul className="space-y-2 pt-2 text-sm" aria-live="polite">
        {updates.map((update) => (
          <li key={update.listingId}>
            <Link href={libraryItemPath(update.routeId)} className="block truncate hover:underline">
              {update.name}
            </Link>
            <UpdateProgress
              queued={queue.find(({ listingId }) => listingId === update.listingId)}
              versions={`${update.version} to ${update.latestVersion}`}
            />
          </li>
        ))}
        {finished.map((item) => (
          <li key={item.listingId}>
            <span className="block truncate">{item.name}</span>
            <UpdateProgress queued={item} versions="" />
          </li>
        ))}
      </ul>
      {unchecked > 0 && (
        <p className="pt-2 text-xs text-muted-foreground">
          {unchecked === 1 ? "1 item couldn't be checked" : `${unchecked} items couldn't be checked`} for updates.
          Reload to try again.
        </p>
      )}
      <CommandConflictsDialog {...conflictsDialogProps} />
      <ApproveModulePermissionsDialog {...approvalDialogProps} />
      {asking && (
        <ApproveUpdates
          updates={asking}
          onCancel={() => setAsking(null)}
          onApprove={(chosen) => {
            setAsking(null);
            updateAll(chosen);
          }}
        />
      )}
    </section>
  );
}

function UpdateProgress({ queued, versions }: { queued: QueuedUpdate | undefined; versions: string }) {
  switch (queued?.status) {
    case "waiting":
      return <p className="text-xs text-muted-foreground">Waiting</p>;
    case "updating":
      return (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          Updating
        </p>
      );
    case "updated":
      return (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Check className="h-3 w-3" />
          Updated
        </p>
      );
    case "failed":
      return (
        <p className="flex items-start gap-1 text-xs text-destructive">
          <XCircle className="mt-0.5 h-3 w-3 shrink-0" />
          {queued.message}
        </p>
      );
    default:
      return <p className="text-xs text-muted-foreground">{versions}</p>;
  }
}

interface ApproveUpdatesProps {
  updates: readonly AvailableUpdate[];
  onApprove: (chosen: AvailableUpdate[]) => void;
  onCancel: () => void;
}

/** Asks once for everything the updates newly want. An item left unticked is not updated. */
function ApproveUpdates({ updates, onApprove, onCancel }: ApproveUpdatesProps) {
  const [declined, setDeclined] = useState<ReadonlySet<string>>(new Set());
  const chosen = updates.filter(({ listingId }) => !declined.has(listingId));
  return (
    <AlertDialog open onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>Some updates ask for more</AlertDialogTitle>
          <AlertDialogDescription>
            Their new versions want permissions the ones you have did not. Untick any you would rather not update.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {updates.map((update) => {
          const access = newAccess(update);
          const id = `approve-${update.listingId}`;
          return (
            access && (
              <div key={update.listingId} className="space-y-3 rounded-md border p-3">
                <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
                  <Checkbox
                    id={id}
                    checked={!declined.has(update.listingId)}
                    onCheckedChange={(checked) => {
                      const next = new Set(declined);
                      if (checked === true) {
                        next.delete(update.listingId);
                      } else {
                        next.add(update.listingId);
                      }
                      setDeclined(next);
                    }}
                  />
                  {update.name}
                </label>
                {access.toApprove.length > 0 && <ModulePermissionList permissions={access.toApprove} />}
                {access.endpointsToApprove.length > 0 && (
                  <>
                    <p className="text-xs text-muted-foreground">Connect to devices on your network:</p>
                    <ModuleLocalEndpointList endpoints={access.endpointsToApprove} />
                  </>
                )}
              </div>
            )
          );
        })}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => onApprove(chosen)} disabled={chosen.length === 0}>
            Allow and update
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
