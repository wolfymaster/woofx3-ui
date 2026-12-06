import { Loader2 } from "lucide-react";
import { useId } from "react";
import { BootFrame } from "./BootFrame";

/** The engine is stopping, or has stopped, after the person quit. */
export function StoppingScreen({ stopped }: { stopped: boolean }) {
  const titleId = useId();
  return (
    <BootFrame titleId={titleId} testId="boot-stopping">
      <output aria-live="polite" className="block text-center space-y-4">
        {!stopped && <Loader2 className="h-8 w-8 mx-auto animate-spin text-muted-foreground" aria-hidden="true" />}
        <h1 id={titleId} className="text-sm font-medium">
          {stopped ? "woofx3 has stopped." : "Stopping woofx3…"}
        </h1>
      </output>
    </BootFrame>
  );
}
