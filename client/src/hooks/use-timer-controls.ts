import { useEffect, useState } from "react";
import type { ResourceDetailProps } from "@/components/resources/resource-kind-page";
import { useResourceAction } from "@/hooks/use-resource-action";
import { useTimerState } from "@/hooks/use-timer-state";
import { nextTimerValue, type TimerActionId, type TimerState } from "@/lib/resource-values";

/**
 * How long a value shown ahead of the engine is kept when the engine's own
 * never replaces it, such as an action that changed nothing. Longer than the
 * event queue's flush plus a retry, so a slow answer does not flicker back.
 */
const OPTIMISTIC_HOLD_MS = 30_000;

interface Shown {
  /** What the engine's value was when the change was made; the change is dropped once it differs. */
  base: string;
  value: Record<string, unknown>;
}

/**
 * A timer's state and the actions that change it. A change shows at once, as
 * the value the timer module will store, and gives way to the engine's value
 * when that arrives, which can take seconds through the event queue. The
 * action itself still runs through the engine, so a chat command or a workflow
 * changing the timer meanwhile wins by arriving later.
 */
export function useTimerControls(
  props: Pick<ResourceDetailProps, "instance" | "moduleName">,
  serverValue: unknown,
  settings: Record<string, unknown>
): { state: TimerState; run: (actionId: TimerActionId, seconds?: number) => Promise<boolean>; pending: string | null } {
  const { run: runAction, pending } = useResourceAction(props);
  const [shown, setShown] = useState<Shown | null>(null);

  const serverKey = JSON.stringify(serverValue ?? null);
  const current = shown !== null && shown.base === serverKey ? shown.value : serverValue;
  const state = useTimerState(current, settings);

  useEffect(() => {
    if (shown === null) {
      return;
    }
    const timer = setTimeout(() => setShown(null), OPTIMISTIC_HOLD_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  async function run(actionId: TimerActionId, seconds?: number): Promise<boolean> {
    const value = nextTimerValue(actionId, current, settings, Date.now(), seconds);
    setShown((previous) => ({ base: previous?.base ?? serverKey, value }));
    const sent = await runAction(actionId, seconds === undefined ? {} : { seconds });
    if (!sent) {
      setShown(null);
    }
    return sent;
  }

  return { state, run, pending };
}
