import { bareModuleKey } from "@shared/module-key";
import { AlertTriangle, Loader2 } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { TechnicalDetails } from "@/components/common/technical-details";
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
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useInstalledModules, useModuleRemovalPlanRequest } from "@/engine/hooks/use-modules";
import type { InstalledModule, ModuleId, ModuleRemovalAnswers, ModuleRemovalPlan } from "@/engine/types";
import { useModuleUninstall } from "@/hooks/use-module-uninstall";
import { actionErrorMessage } from "@/lib/action-error";
import {
  choiceFor,
  itemKey,
  outcomeText,
  type RemovalChoices,
  removalAnswers,
  removalOptions,
  removalSummary,
  savedDataText,
} from "@/lib/module-removal";

interface RemoveModuleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  module: { id: ModuleId; name: string } | null;
  onSuccess?: () => void;
}

type PlanLoad =
  | { status: "loading" }
  | { status: "ready"; plan: ModuleRemovalPlan }
  | { status: "error"; detail: string };

/** Removes a module, asking what to keep of what the streamer changed or built with it. */
export function RemoveModuleDialog({ open, onOpenChange, module, onSuccess }: RemoveModuleDialogProps) {
  const requestPlan = useModuleRemovalPlanRequest();
  const [load, setLoad] = useState<PlanLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const handleRemoved = useCallback(() => {
    onOpenChange(false);
    onSuccess?.();
  }, [onOpenChange, onSuccess]);
  const moduleId = module?.id ?? null;
  const { uninstall, start, reset } = useModuleUninstall(moduleId, handleRemoved);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` asks again after a failure.
  useEffect(() => {
    if (!open || moduleId === null) {
      return;
    }
    let current = true;
    setLoad({ status: "loading" });
    reset();
    requestPlan(moduleId).then(
      (plan) => current && setLoad({ status: "ready", plan }),
      (err) => current && setLoad({ status: "error", detail: actionErrorMessage(err) })
    );
    return () => {
      current = false;
    };
  }, [open, moduleId, requestPlan, reset, attempt]);

  if (!module) {
    return null;
  }

  const failure =
    uninstall.phase === "failed"
      ? uninstall
      : load.status === "error"
        ? { message: "Couldn't check what you changed.", detail: load.detail }
        : null;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-2xl">
        {failure !== null ? (
          <>
            <DialogText title={`${module.name} wasn't removed`}>
              {failure.message ?? "Something went wrong. Everything is still here."}
            </DialogText>
            {failure.detail && <TechnicalDetails text={failure.detail} />}
            <AlertDialogFooter>
              <AlertDialogCancel>Close</AlertDialogCancel>
              <Button variant="outline" onClick={() => setAttempt((count) => count + 1)}>
                Try again
              </Button>
            </AlertDialogFooter>
          </>
        ) : uninstall.phase === "running" ? (
          <DialogText title={`Removing ${module.name}`}>
            <Busy>This takes a moment.</Busy>
          </DialogText>
        ) : load.status === "ready" ? (
          <RemovalForm
            moduleName={module.name}
            plan={load.plan}
            onRemove={start}
            cancel={(label) => <AlertDialogCancel>{label}</AlertDialogCancel>}
          />
        ) : (
          <>
            <DialogText title={`Remove ${module.name}?`}>
              <Busy>Checking what you changed…</Busy>
            </DialogText>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DialogText({ title, children }: { title: string; children: ReactNode }) {
  return (
    <AlertDialogHeader>
      <AlertDialogTitle>{title}</AlertDialogTitle>
      <AlertDialogDescription>{children}</AlertDialogDescription>
    </AlertDialogHeader>
  );
}

function Busy({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {children}
    </span>
  );
}

function moduleNames(ids: readonly string[], installed: readonly InstalledModule[] | undefined): string {
  return ids.map((id) => installed?.find((module) => bareModuleKey(module.moduleKey) === id)?.name ?? id).join(", ");
}

/** The questions of one plan. */
export function RemovalForm({
  moduleName,
  plan,
  onRemove,
  cancel,
}: {
  moduleName: string;
  plan: ModuleRemovalPlan;
  onRemove: (answers: ModuleRemovalAnswers) => void;
  cancel?: (label: string) => ReactNode;
}) {
  const installed = useInstalledModules();
  const [choices, setChoices] = useState<RemovalChoices>(new Map());
  const [deleteSavedData, setDeleteSavedData] = useState(false);
  const savedData = savedDataText(plan);

  if (plan.usedByModules.length > 0) {
    return (
      <>
        <DialogText title={`Can't remove ${moduleName} yet`}>
          {moduleNames(plan.usedByModules, installed)} {plan.usedByModules.length === 1 ? "needs" : "need"} it. Remove{" "}
          {plan.usedByModules.length === 1 ? "that" : "those"} first.
        </DialogText>
        <AlertDialogFooter>{cancel?.("Close")}</AlertDialogFooter>
      </>
    );
  }

  return (
    <>
      <DialogText title={`Remove ${moduleName}?`}>{removalSummary(plan)}</DialogText>
      {(plan.items.length > 0 || plan.overlays.length > 0) && (
        <ul className="-mx-1 flex max-h-[50vh] flex-col gap-2 overflow-y-auto px-1">
          {plan.items.map((item) => {
            const action = choiceFor(item, choices);
            return (
              <RemovalRow
                key={itemKey(item)}
                name={item.name}
                origin={item.fromModule ? "You changed this" : "You made this"}
                outcome={outcomeText(item, action, moduleName)}
                isRemoved={action === "remove"}
              >
                <ToggleGroup
                  type="single"
                  aria-label={`What to do with ${item.name}`}
                  value={action}
                  onValueChange={(next) => {
                    const option = removalOptions(item).find((candidate) => candidate.action === next);
                    // Pressing the chosen option again reports "", which keeps the choice.
                    if (option) {
                      setChoices((picked) => new Map(picked).set(itemKey(item), option.action));
                    }
                  }}
                  className="shrink-0 gap-0 self-start rounded-md border border-input bg-background sm:self-center"
                >
                  {removalOptions(item).map((option) => (
                    <ToggleGroupItem
                      key={option.action}
                      value={option.action}
                      className="h-11 rounded-none px-3 text-[13px] first:rounded-l-md last:rounded-r-md hover:text-foreground focus-visible:z-10 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground sm:h-9"
                    >
                      {option.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </RemovalRow>
            );
          })}
          {plan.overlays.map((overlay) => (
            <RemovalRow
              key={overlay.id}
              name={overlay.name}
              origin="Your overlay"
              outcome={`What ${moduleName} shows disappears from it. The rest stays.`}
            >
              <span className="shrink-0 text-[13px] text-muted-foreground">Always kept</span>
            </RemovalRow>
          ))}
        </ul>
      )}
      {savedData !== null && (
        <label className="flex cursor-pointer items-start gap-3 text-sm" htmlFor="delete-saved-data">
          <Checkbox
            id="delete-saved-data"
            className="mt-0.5"
            checked={deleteSavedData}
            onCheckedChange={(checked) => setDeleteSavedData(checked === true)}
          />
          <span>
            Delete its saved data too ({savedData})
            <span className="block text-[13px] text-muted-foreground">
              {deleteSavedData ? "It's gone for good." : "Otherwise it's here again if you reinstall."}
            </span>
          </span>
        </label>
      )}
      <AlertDialogFooter>
        {cancel?.("Cancel")}
        <Button variant="destructive" onClick={() => onRemove(removalAnswers(plan, choices, deleteSavedData))}>
          Remove {moduleName}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

function RemovalRow({
  name,
  origin,
  outcome,
  isRemoved = false,
  children,
}: {
  name: string;
  origin: string;
  outcome: string;
  isRemoved?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="min-w-0 truncate font-medium">{name}</span>
          <span className="text-xs text-muted-foreground">{origin}</span>
        </p>
        <p className="flex items-start gap-1.5 text-[13px] text-muted-foreground" aria-live="polite">
          {isRemoved && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden />}
          {outcome}
        </p>
      </div>
      {children}
    </li>
  );
}
