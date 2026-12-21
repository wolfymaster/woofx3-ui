import { useState } from "react";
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
import { TRY_AGAIN } from "@/lib/copy";
import { useLogger } from "@/lib/logger-context";
import { disconnectHostMode } from "./host";

export type EngineKind = "local" | "hosted";

const BLURB: Record<EngineKind, string> = {
  local:
    "woofx3 will stop running on this computer and take you back to the start, where you can pick again. " +
    "Nothing is deleted: your woofx3 and everything in it stay on this computer, and it only runs again if you choose it.",
  hosted:
    "woofx3 will take you back to the start, where you can pick again. Your hosted woofx3 and your account are " +
    "untouched, and this computer stays linked to it until you remove it from the hosted dashboard.",
};

/**
 * The desktop app's way out of the engine it runs on, shown in the status bar's
 * panel. Confirming restarts the app to its first screen, so this only comes
 * back with an error.
 */
export default function DisconnectEngine({ kind }: { kind: EngineKind }) {
  const logger = useLogger();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const disconnect = () => {
    setBusy(true);
    setError(null);
    disconnectHostMode().catch((reason: unknown) => {
      setBusy(false);
      logger.error("Could not disconnect the engine", { error: reason });
      setError(TRY_AGAIN);
    });
  };

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="mt-1.5"
        onClick={() => setOpen(true)}
        data-testid="button-disconnect-engine"
      >
        Disconnect
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect this woofx3?</AlertDialogTitle>
            <AlertDialogDescription>{BLURB[kind]}</AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <Button onClick={disconnect} disabled={busy} data-testid="button-confirm-disconnect-engine">
              {busy ? "Disconnecting…" : "Disconnect"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
