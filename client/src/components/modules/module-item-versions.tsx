import { ENGINE_CAPABILITIES } from "@woofx3/api/capabilities";
import { useCallback, useEffect, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useEngineCapability } from "@/engine/hooks/use-engine-capabilities";
import { useModuleItemVersionsRequest, useSwapModuleItemVersionRequest } from "@/engine/hooks/use-modules";
import type { ModuleId, ModuleItemVersion } from "@/engine/types";
import { useToast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";
import { useLogger } from "@/lib/logger-context";
import { useMarketplaceMode } from "@/lib/marketplace-mode";

interface ModuleItemVersionsProps {
  moduleId: ModuleId;
  moduleName: string;
}

/** The parts of an installed module where the streamer's own version runs, each with a way back to the module's. */
export function ModuleItemVersions(props: ModuleItemVersionsProps) {
  const isOn = useMarketplaceMode().useKeepOrRemove() ?? false;
  const isSupported = useEngineCapability(ENGINE_CAPABILITIES.modulesRemoval);
  return isOn && isSupported ? <ItemVersionList {...props} /> : null;
}

export function ItemVersionList({ moduleId, moduleName }: ModuleItemVersionsProps) {
  const requestVersions = useModuleItemVersionsRequest();
  const swapVersion = useSwapModuleItemVersionRequest();
  const { toast } = useToast();
  const logger = useLogger();
  const [versions, setVersions] = useState<ModuleItemVersion[]>([]);
  const [asked, setAsked] = useState<ModuleItemVersion | null>(null);
  const [isSwapping, setIsSwapping] = useState(false);

  const reload = useCallback(async () => {
    try {
      setVersions(await requestVersions(moduleId));
    } catch (err) {
      // The page works without this list, so it stays out of the way.
      logger.warn("Failed to list a module's item versions", { error: err });
    }
  }, [requestVersions, moduleId, logger]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const swap = async (version: ModuleItemVersion) => {
    setIsSwapping(true);
    try {
      await swapVersion(moduleId, version);
      setAsked(null);
      await reload();
    } catch (err) {
      toast({ title: `Couldn't change ${version.name}`, description: actionErrorMessage(err), variant: "destructive" });
    } finally {
      setIsSwapping(false);
    }
  };

  if (versions.length === 0) {
    return null;
  }

  return (
    <section aria-label="Your versions" className="rounded-xl border bg-card" data-testid="module-item-versions">
      <p className="px-4 pt-3 text-sm font-medium">
        You changed {versions.length === 1 ? "this" : "these"}, so your version is used
      </p>
      <ul className="divide-y">
        {versions.map((version) => (
          <li key={`${version.type}:${version.id}`} className="flex items-center justify-between gap-3 px-4 py-2">
            <span className="min-w-0 truncate text-sm">{version.name}</span>
            {version.canSwap ? (
              <Button variant="outline" size="sm" className="shrink-0" onClick={() => setAsked(version)}>
                Use the original
                <span className="sr-only"> {version.name}</span>
              </Button>
            ) : (
              <span className="shrink-0 text-xs text-muted-foreground">It also does things of your own</span>
            )}
          </li>
        ))}
      </ul>
      <AlertDialog open={asked !== null} onOpenChange={(open) => !open && setAsked(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Use the original {asked?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes are deleted and {asked?.name} works the way {moduleName} made it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSwapping}>Cancel</AlertDialogCancel>
            <Button variant="destructive" disabled={isSwapping} onClick={() => asked && void swap(asked)}>
              Delete my changes
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
