import { AlertTriangle, Check, Circle, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { systemClock } from "@/lib/engine-session/system";
import type { LocalEngineSession, StepState } from "./host";
import { startupView } from "./startup-view";

/** How often the waiting time is refreshed, so a slow start is noticed without a status change. */
const WAIT_TICK_MS = 1000;

/** Milliseconds since this screen appeared. */
function useWaited(): number {
  const [startedAt] = useState(() => systemClock.now());
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    let cancel: () => void = () => {};
    const tick = () => {
      setWaited(systemClock.now() - startedAt);
      cancel = systemClock.schedule(WAIT_TICK_MS, tick);
    };
    cancel = systemClock.schedule(WAIT_TICK_MS, tick);
    return () => cancel();
  }, [startedAt]);
  return waited;
}

function StepIcon({ state }: { state: StepState }) {
  switch (state) {
    case "done":
      return <Check className="h-4 w-4 text-green-600" aria-label="Done" />;
    case "working":
      return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="In progress" />;
    case "problem":
      return <AlertTriangle className="h-4 w-4 text-amber-600" aria-label="Problem" />;
    case "waiting":
      return <Circle className="h-4 w-4 text-muted-foreground/40" aria-label="Waiting" />;
  }
}

/**
 * What the desktop app shows while the engine it runs is not ready, and why if it is having trouble.
 * It sits on the sign-in screens' background (`auth-brand` pins the marketing palette and its glow), not on the
 * person's chosen theme, which only applies once the dashboard is up.
 */
export function EngineStartup({ session }: { session: LocalEngineSession | undefined }) {
  const view = startupView(session, useWaited());
  return (
    <div className="auth-brand dark h-screen w-full flex items-center justify-center text-foreground p-6">
      <div className="text-center max-w-md space-y-4" data-testid="local-engine-startup">
        {view.busy && view.steps.length === 0 && (
          <Loader2 className="h-8 w-8 mx-auto animate-spin text-muted-foreground" />
        )}
        <p className="text-sm font-medium">{view.title}</p>
        {view.steps.length > 0 && (
          <ul className="inline-block text-left space-y-2" data-testid="local-engine-steps">
            {view.steps.map((step) => (
              <li key={step.stage} className="flex items-center gap-2 text-sm" data-state={step.state}>
                <StepIcon state={step.state} />
                <span className={step.state === "waiting" ? "text-muted-foreground" : undefined}>{step.label}</span>
              </li>
            ))}
          </ul>
        )}
        {view.message && <p className="text-xs text-muted-foreground break-words">{view.message}</p>}
        {view.detail && (
          <details className="text-xs text-muted-foreground text-left">
            <summary className="cursor-pointer text-center">Details for support</summary>
            <p className="mt-1 break-words">{view.detail}</p>
          </details>
        )}
      </div>
    </div>
  );
}
