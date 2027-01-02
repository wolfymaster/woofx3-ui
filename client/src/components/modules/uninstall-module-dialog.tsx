import { ENGINE_CAPABILITIES } from "@woofx3/api/capabilities";
import { AlertTriangle, Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { TechnicalDetails } from "@/components/common/technical-details";
import { RemoveModuleDialog } from "@/components/modules/remove-module-dialog";
import { UninstallUsageRow } from "@/components/modules/uninstall-usage-row";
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
import { useEngineCapability } from "@/engine/hooks/use-engine-capabilities";
import type { ModuleId } from "@/engine/types";
import { useModuleUninstall } from "@/hooks/use-module-uninstall";
import { useMarketplaceMode } from "@/lib/marketplace-mode";
import { type ConflictResource, usageRows } from "@/lib/uninstall-conflicts";

const NO_CONFLICTS: ConflictResource[] = [];

type UninstallDialogModule = {
  id: ModuleId;
  name: string;
  version: string;
  moduleKey?: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  module: UninstallDialogModule | null;
  onSuccess?: () => void;
};

export function UninstallModuleDialog(props: Props) {
  const asks = useMarketplaceMode().useKeepOrRemove() ?? false;
  const canAsk = useEngineCapability(ENGINE_CAPABILITIES.modulesRemoval);
  return asks && canAsk ? <RemoveModuleDialog {...props} /> : <TodaysUninstallDialog {...props} />;
}

function TodaysUninstallDialog({ open, onOpenChange, module, onSuccess }: Props) {
  const [removedKeys, setRemovedKeys] = useState<ReadonlySet<string>>(new Set());
  const handleRemoved = useCallback(() => {
    onOpenChange(false);
    onSuccess?.();
  }, [onOpenChange, onSuccess]);
  const { uninstall, start, reset } = useModuleUninstall(module?.id ?? null, handleRemoved);

  useEffect(() => {
    if (!open) {
      reset();
      setRemovedKeys(new Set());
    }
  }, [open, reset]);

  const handleConfirm = () => {
    setRemovedKeys(new Set());
    void start();
  };

  const conflicts = uninstall.phase === "failed" ? uninstall.conflicts : NO_CONFLICTS;
  const usage = useMemo(() => usageRows(conflicts), [conflicts]);
  const hasFixes = usage.some((row) => row.fix !== "none");
  const allClear = usage.length > 0 && usage.every((row) => removedKeys.has(row.key));
  const markRemoved = useCallback((key: string) => {
    setRemovedKeys((keys) => (keys.has(key) ? keys : new Set(keys).add(key)));
  }, []);

  if (!module) {
    return null;
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-xl">
        {uninstall.phase === "idle" && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove {module.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                Anything that uses this module (workflows, scenes, commands) has to be removed first. We'll show you
                what.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={(e) => {
                  e.preventDefault();
                  handleConfirm();
                }}
              >
                Uninstall
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}

        {uninstall.phase === "running" && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Uninstalling {module.name}</AlertDialogTitle>
              <AlertDialogDescription>Removing {module.name}…</AlertDialogDescription>
            </AlertDialogHeader>
            <div className="flex items-center gap-3 py-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Removing…
            </div>
          </>
        )}

        {uninstall.phase === "failed" && conflicts.length > 0 && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-destructive" />
                Can&apos;t remove {module.name} yet
              </AlertDialogTitle>
              <AlertDialogDescription>
                {usage.length === 1 ? "This still uses it." : `These ${usage.length} still use it.`}{" "}
                {hasFixes ? "Remove" : "Clear"} {usage.length === 1 ? "it" : "them"}{" "}
                {hasFixes ? "here, then uninstall." : "first, then try again."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <ul className="-mr-1 flex max-h-96 flex-col gap-2 overflow-y-auto pr-1">
              {usage.map((row) => (
                <UninstallUsageRow
                  key={row.key}
                  row={row}
                  isRemoved={removedKeys.has(row.key)}
                  onRemoved={markRemoved}
                />
              ))}
            </ul>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => onOpenChange(false)}>Close</AlertDialogCancel>
              <Button variant={allClear ? "destructive" : "outline"} onClick={handleConfirm}>
                {allClear ? `Uninstall ${module.name}` : "Try again"}
              </Button>
            </AlertDialogFooter>
          </>
        )}

        {uninstall.phase === "failed" && conflicts.length === 0 && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-destructive" />
                Uninstall failed
              </AlertDialogTitle>
              <AlertDialogDescription>
                {uninstall.message ?? "Something went wrong while uninstalling the module."}
              </AlertDialogDescription>
              {uninstall.detail && <TechnicalDetails text={uninstall.detail} />}
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => onOpenChange(false)}>Close</AlertDialogCancel>
              <Button variant="outline" onClick={reset}>
                Try again
              </Button>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
