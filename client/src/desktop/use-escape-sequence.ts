import { useEffect } from "react";
import { systemClock } from "@/lib/engine-session/system";
import { pressEscape, SEQUENCE_START, type SequenceState } from "./secret-sequence";

/**
 * Calls `onComplete` when Escape is pressed the sequence's number of times in a row, from anywhere in the
 * window. Any other key starts the count over, and a key held down counts once.
 */
export function useEscapeSequence(onComplete: () => void): void {
  useEffect(() => {
    let state: SequenceState = SEQUENCE_START;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      if (event.key !== "Escape") {
        state = SEQUENCE_START;
        return;
      }
      const step = pressEscape(state, systemClock.now());
      state = step.state;
      if (step.complete) {
        onComplete();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onComplete]);
}
