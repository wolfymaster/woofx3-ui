import { Loader2 } from "lucide-react";
import { useId } from "react";
import { BootFrame } from "./BootFrame";

/** The engine is picking and saving a new browser source port. */
export function ChangingPortScreen() {
  const titleId = useId();
  return (
    <BootFrame titleId={titleId} testId="boot-changing-port">
      <output aria-live="polite" className="block text-center space-y-4">
        <Loader2 className="h-8 w-8 mx-auto animate-spin text-muted-foreground" aria-hidden="true" />
        <h1 id={titleId} className="text-sm font-medium">
          Moving your browser sources to a new port…
        </h1>
      </output>
    </BootFrame>
  );
}
