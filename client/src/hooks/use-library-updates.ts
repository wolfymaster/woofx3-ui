import { installedListing } from "@convex/lib/marketplaceInstallIdentity";
import { useStore } from "@nanostores/react";
import { map } from "nanostores";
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

/** A tab can stay open for days, so an answer is asked for again after this long. */
const CHECK_TTL_MS = 60 * 60 * 1000;

interface UpdateCheck {
  askedAt: number;
  /** Undefined while asking, null for no update, "failed" when it could not be read. */
  result: AvailableUpdate | null | "failed" | undefined;
}

/** By lookup key, shared by everything that shows updates so each item is asked about once. */
const $updateChecks = map<Record<string, UpdateCheck>>({});

/** Has the matching checks asked again. Each keeps its answer until the new one is in. */
function askAgain(matches: (result: UpdateCheck["result"]) => boolean) {
  for (const [key, check] of Object.entries($updateChecks.get())) {
    if (matches(check.result)) {
      $updateChecks.setKey(key, { ...check, askedAt: 0 });
    }
  }
}

/** The installed items the marketplace has a newer version of, and how many could not be checked. */
export function useAvailableUpdates(modules: readonly InstalledModule[] | undefined) {
  const requestDetail = useModuleDetailRequest();
  const checks = useStore($updateChecks);
  const listed = (modules ?? []).filter((module) => module.status === "installed" && module.marketplaceListingId);

  // Only on opening: asking again whenever a check fails would never stop while the marketplace is down.
  useEffect(() => askAgain((result) => result === "failed"), []);

  // shortcut: one detail request per installed item, fine for tens of them; ask for all at once when the API can.
  useEffect(() => {
    for (const module of listed) {
      const key = lookupKey(module);
      const listingId = installedListing(module)?.listingId;
      const last = $updateChecks.get()[key];
      if (listingId === undefined || (last && Date.now() - last.askedAt < CHECK_TTL_MS)) {
        continue;
      }
      const askedAt = Date.now();
      const record = (result: UpdateCheck["result"]) => $updateChecks.setKey(key, { askedAt, result });
      record(last?.result);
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

  const results = listed.map((module) => checks[lookupKey(module)]?.result);
  return {
    updates: results.filter((result) => result !== undefined && result !== null && result !== "failed"),
    unchecked: results.filter((result) => result === "failed").length,
  };
}

/**
 * The available updates, and a run that installs several of them one after
 * another. Leaving the page drops what is still waiting; the engine finishes
 * the one it has started.
 */
export function useLibraryUpdates(
  modules: readonly InstalledModule[] | undefined,
  onUpdated: (moduleKey: string) => void
) {
  const { updates, unchecked } = useAvailableUpdates(modules);
  const install = useModuleInstall(onUpdated);
  const { request, error } = install;
  const { step } = install.licensed;
  const [queue, setQueue] = useState<UpdateQueue>([]);
  const queued = useRef(new Map<string, AvailableUpdate>());

  useEffect(() => {
    const settled = settleRunning(queue, step, error);
    if (settled !== null) {
      // What it was approved with may be out of date, which can be why it was not updated.
      const ended = queue.find(({ status }) => status === "updating")?.listingId;
      if (settled.some(({ listingId, status }) => listingId === ended && status !== "updated")) {
        askAgain((result) => typeof result === "object" && result?.listingId === ended);
      }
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
    unchecked,
    queue,
    running: queueRunning(queue),
    updateAll,
    conflictsDialogProps: install.conflictsDialogProps,
    /** Open when the engine finds the running update wants more than was approved. Cancelling skips that item. */
    approvalDialogProps: install.approvalDialogProps,
  };
}
