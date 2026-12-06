import { AlertTriangle } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import type { PortDiagnosis, UserCommand } from "@/desktop/host";
import { BootFrame, usePrimaryFocus } from "./BootFrame";

/** Asks before the browser source port moves, since every browser source already in OBS stops working. */
export function ConfirmPortChangeScreen({
  diagnosis,
  send,
}: {
  diagnosis: PortDiagnosis | null;
  send: (command: UserCommand) => void;
}) {
  const titleId = useId();
  const proceed = usePrimaryFocus<HTMLButtonElement>();
  return (
    <BootFrame titleId={titleId} testId="boot-confirm-port-change">
      <h1 id={titleId} className="text-lg font-semibold">
        Use a different port?
      </h1>
      <div role="alert" className="flex gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
        <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
        <p>
          Every browser source you already added to OBS will stop working until you give it its new address. woofx3
          shows you the new addresses next, ready to copy.
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        {diagnosis === null
          ? "woofx3 picks a free port and keeps using it from now on."
          : `woofx3 picks a free port instead of ${diagnosis.port} and keeps using it from now on.`}
      </p>
      <div className="flex flex-wrap gap-2 pt-2">
        <Button ref={proceed} onClick={() => send("confirmChange")}>
          Continue
        </Button>
        <Button variant="secondary" onClick={() => send("back")}>
          Go back
        </Button>
      </div>
    </BootFrame>
  );
}
