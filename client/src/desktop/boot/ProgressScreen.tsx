import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { BootServiceView } from "@/desktop/host";
import { systemClock } from "@/lib/engine-session/system";
import { BootFrame } from "./BootFrame";
import { type ServiceState, serviceLabel, serviceState } from "./boot-words";

/**
 * How long a start may take before the screen says so. An update migrates the engine's data first, which is the
 * slowest start a person sees.
 */
export const SLOW_STARTUP_MS = 45_000;

/** How often the waiting time is refreshed, so a slow start is noticed without a status change. */
const WAIT_TICK_MS = 1000;

const STATE_WORDS: Record<ServiceState, string> = {
  starting: "starting",
  healthy: "running",
  failed: "failed",
};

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

function StateIcon({ state }: { state: ServiceState }) {
  switch (state) {
    case "healthy":
      return <Check className="h-4 w-4 text-green-600" aria-hidden="true" />;
    case "starting":
      return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />;
    case "failed":
      return <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />;
  }
}

/** The engine is starting: each service as it reports in, and a word when the start is slow or stuck. */
export function ProgressScreen({ services, problem }: { services: BootServiceView[]; problem: string | null }) {
  const titleId = useId();
  const waited = useWaited();
  const message =
    problem ??
    (waited >= SLOW_STARTUP_MS
      ? "This is taking longer than usual. After an update it can take a minute or two."
      : null);
  return (
    <BootFrame titleId={titleId} testId="boot-progress">
      <div className="text-center space-y-4">
        <Loader2 className="h-8 w-8 mx-auto animate-spin text-muted-foreground" aria-hidden="true" />
        <h1 id={titleId} className="text-sm font-medium">
          Starting woofx3…
        </h1>
        {services.length > 0 && (
          <ul aria-label="What is starting" className="inline-block text-left space-y-2">
            {services.map((service) => {
              const state = serviceState(service);
              return (
                <li key={service.name} className="flex items-center gap-2 text-sm" data-state={state}>
                  <StateIcon state={state} />
                  <span>{serviceLabel(service.name)}</span>
                  <span className="sr-only">{STATE_WORDS[state]}</span>
                </li>
              );
            })}
          </ul>
        )}
        <output aria-live="polite" className="block text-xs text-muted-foreground break-words">
          {message}
        </output>
      </div>
    </BootFrame>
  );
}
