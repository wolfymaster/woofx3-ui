import { installedListing } from "@convex/lib/marketplaceInstallIdentity";
import { useCallback, useEffect, useRef, useState } from "react";
import { moduleRouteId } from "@/components/modules/installed-module-rail";
import { useModuleDetailRequest } from "@/engine/hooks/use-modules";
import type { InstalledModule } from "@/engine/types";
import { consentFor, type ModulePermissionSets, needsPrompt, useModuleInstall } from "@/hooks/use-module-install";
import { queueRunning, settleRunning, startNext, type UpdateQueue } from "@/lib/update-queue";
import { isNewerVersion } from "@/lib/utils";

export interface AvailableUpdate {
  listingId: string;
  /** What the item's own page is addressed by. */
  routeId: string;
  name: string;
  version: string;
  latestVersion: string;
  permissionSets: ModulePermissionSets;
}

/** What an update newly asks for; null when it asks for nothing the installed version did not have. */
export function newAccess({ permissionSets }: AvailableUpdate) {
  const consent = consentFor({ mode: "update", permissionSets });
  return needsPrompt(consent) ? consent : null;
}

/** An installed version is looked up once: it only gets a new key by being updated. */
const lookupKey = (module: InstalledModule) => `${module.id}@${module.version}`;

/**
 * The installed items the marketplace has a newer version of, and a run that
 * updates several of them one after another. Leaving the page drops what is
 * still waiting; the engine finishes the one it has started.
 */
export function useLibraryUpdates(
  modules: readonly InstalledModule[] | undefined,
  onUpdated: (moduleKey: string) => void
) {
  const requestDetail = useModuleDetailRequest();
  /** By lookup key: the update, null for none, or "failed" when it could not be read. */
  const [found, setFound] = useState<ReadonlyMap<string, AvailableUpdate | null | "failed">>(new Map());
  const asked = useRef(new Set<string>());
  const listed = (modules ?? []).filter((module) => module.status === "installed" && module.marketplaceListingId);

  // shortcut: one detail request per installed item, fine for tens of them; ask for all at once when the API can.
  useEffect(() => {
    for (const module of listed) {
      const key = lookupKey(module);
      const listingId = installedListing(module)?.listingId;
      if (asked.current.has(key) || listingId === undefined) {
        continue;
      }
      asked.current.add(key);
      const record = (result: AvailableUpdate | null | "failed") => setFound((all) => new Map(all).set(key, result));
      requestDetail(module.id).then(
        (detail) => {
          const { latestVersion } = detail;
          // Every item here has a listing, so no latest version means the marketplace could not be read.
          if (latestVersion === undefined) {
            record("failed");
            return;
          }
          record(
            isNewerVersion(latestVersion, module.version)
              ? {
                  listingId,
                  routeId: moduleRouteId(module),
                  name: module.name,
                  version: module.version,
                  latestVersion,
                  permissionSets: detail,
                }
              : null
          );
        },
        () => record("failed")
      );
    }
  });

  const results = listed.map((module) => found.get(lookupKey(module)));
  const updates = results.filter((result) => result !== undefined && result !== null && result !== "failed");

  const install = useModuleInstall(onUpdated);
  const { request, error } = install;
  const { step } = install.licensed;
  const [queue, setQueue] = useState<UpdateQueue>([]);
  const queued = useRef(new Map<string, AvailableUpdate>());

  useEffect(() => {
    const settled = settleRunning(queue, step, error);
    if (settled !== null) {
      setQueue(settled);
      return;
    }
    const next = startNext(queue);
    const update = next && queued.current.get(next.listingId);
    if (next && update) {
      setQueue(next.queue);
      request({
        marketplaceId: update.listingId,
        mode: "update",
        moduleName: update.name,
        permissionSets: update.permissionSets,
        approvedInBatch: true,
      });
    }
  }, [queue, step, error, request]);

  /** Updates `chosen`, whose new access the streamer has approved. */
  const updateAll = useCallback((chosen: readonly AvailableUpdate[]) => {
    queued.current = new Map(chosen.map((update) => [update.listingId, update]));
    setQueue(chosen.map(({ listingId, name }) => ({ listingId, name, status: "waiting" })));
  }, []);

  return {
    updates,
    unchecked: results.filter((result) => result === "failed").length,
    queue,
    running: queueRunning(queue),
    updateAll,
    conflictsDialogProps: install.conflictsDialogProps,
    /** Open when the engine finds the running update wants more than was approved. Cancelling skips that item. */
    approvalDialogProps: install.approvalDialogProps,
  };
}
