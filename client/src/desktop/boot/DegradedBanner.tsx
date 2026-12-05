import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { UserCommand } from "@/desktop/host";
import { degradedText } from "./boot-words";

/** Stays over the open app while an optional service is down, naming it, with a way into diagnostics. */
export function DegradedBanner({
  downServices,
  send,
}: {
  downServices: string[];
  send: (command: UserCommand) => void;
}) {
  return (
    <output
      className="fixed inset-x-0 bottom-0 z-50 flex flex-wrap items-center justify-center gap-3 border-t border-amber-500/40 bg-amber-950/95 px-4 py-2 text-sm text-amber-100"
      data-testid="boot-degraded-banner"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
      <span>{degradedText(downServices)}</span>
      <Button size="sm" variant="outline" onClick={() => send("openDiagnostics")}>
        Open diagnostics
      </Button>
    </output>
  );
}
