import { useId } from "react";
import { Button } from "@/components/ui/button";
import type { BootFailure, UserCommand } from "@/desktop/host";
import { BootFrame, usePrimaryFocus } from "./BootFrame";
import { failureText } from "./boot-words";

/** The boot failed: why, in plain words, with the engine's own account for support, and a retry. */
export function FailedScreen({ failure, send }: { failure: BootFailure | null; send: (command: UserCommand) => void }) {
  const titleId = useId();
  const retry = usePrimaryFocus<HTMLButtonElement>();
  const text = failureText(failure);
  return (
    <BootFrame titleId={titleId} testId="boot-failed">
      <h1 id={titleId} className="text-lg font-semibold">
        {text.title}
      </h1>
      <p role="alert" className="text-sm">
        {text.message}
      </p>
      <p className="text-sm text-muted-foreground">
        Retry starts it again. If it keeps failing, open diagnostics and send the report to support.
      </p>
      {text.detail !== null && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">Details for support</summary>
          <p className="mt-1 break-words">{text.detail}</p>
        </details>
      )}
      <div className="flex flex-wrap gap-2 pt-2">
        <Button ref={retry} onClick={() => send("retry")}>
          Retry
        </Button>
        <Button variant="secondary" onClick={() => send("openDiagnostics")}>
          Open diagnostics
        </Button>
        <Button variant="ghost" onClick={() => send("quit")}>
          Quit woofx3
        </Button>
      </div>
    </BootFrame>
  );
}
