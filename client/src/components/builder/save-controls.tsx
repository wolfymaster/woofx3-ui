import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Readiness } from "@/lib/builder/save";
import { type FlowSavePhase, flowSaveView } from "@/lib/flow-save";
import { cn } from "@/lib/utils";

interface SaveControlsProps {
  /** Whether it was saved before. */
  isSaved: boolean;
  isOn: boolean;
  changed: boolean;
  readiness: Readiness;
  phase: FlowSavePhase;
  onSave: () => void;
  onTurnOn: () => void;
}

/**
 * Saving is always asked for: an alert that is on runs as it was saved until then. One that
 * is off can be put aside half made.
 */
export function SaveControls({ isSaved, isOn, changed, readiness, phase, onSave, onTurnOn }: SaveControlsProps) {
  const isSaving = phase === "saving";
  const isFinished = readiness === "finished";
  const canSave = changed && (isOn ? isFinished : readiness !== "started");
  const status = flowSaveView({
    changed,
    phase,
    problem: isSaved && changed && !canSave ? "Answer the question first." : null,
    notSavedYet: null,
  });
  return (
    <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
      {(isSaved || isSaving || phase === "failed") && (
        <output
          className={cn(
            "mr-1 flex items-center gap-1.5 text-sm text-muted-foreground",
            status.tone === "failed" && "text-destructive"
          )}
          data-testid="builder-status"
        >
          {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {status.text}
        </output>
      )}
      {isOn && (
        <Button onClick={onSave} disabled={!canSave || isSaving} data-testid="builder-save">
          Save changes
        </Button>
      )}
      {!isOn && canSave && (
        <Button variant="outline" onClick={onSave} disabled={isSaving} data-testid="builder-save">
          {isFinished ? "Save, but keep it off" : "Save for later"}
        </Button>
      )}
      {!isOn && isFinished && (
        <Button onClick={onTurnOn} disabled={isSaving} data-testid="builder-turn-on">
          Turn it on
        </Button>
      )}
    </div>
  );
}
