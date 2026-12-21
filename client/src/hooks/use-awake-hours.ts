import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction } from "convex/react";
import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import { type AwakeHoursSnapshot, AwakeHoursSource } from "@/lib/awake-hours-source";
import { useLogger } from "@/lib/logger-context";

// One source per engine for the whole page, so the meter and the banners poll once between them.
const sources = new Map<string, AwakeHoursSource>();

/**
 * The shared, polled awake-hours readings of some engines, in the order given.
 * An entry is null while there is no reading: no meter for that engine, not
 * read yet, or too old to trust.
 */
export function useAwakeHoursOf(instanceIds: readonly Id<"instances">[]): (AwakeHoursSnapshot | null)[] {
  const readHours = useAction(api.awakeHours.read);
  const logger = useLogger();
  const idsKey = instanceIds.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: idsKey stands for instanceIds, which is a fresh array on every render.
  const watched = useMemo(
    () =>
      instanceIds.map((instanceId) => {
        const existing = sources.get(instanceId);
        if (existing !== undefined) {
          return existing;
        }
        const created = new AwakeHoursSource(
          instanceId,
          (id) => readHours({ instanceId: id }),
          (error) => logger.warn("Could not read the engine's awake hours", { error, instanceId })
        );
        sources.set(instanceId, created);
        return created;
      }),
    [idsKey, readHours, logger]
  );
  const subscribe = useCallback(
    (listener: () => void) => {
      const unsubscribes = watched.map((source) => source.subscribe(listener));
      return () => {
        for (const unsubscribe of unsubscribes) {
          unsubscribe();
        }
      };
    },
    [watched]
  );
  // useSyncExternalStore needs the same array back until something changed.
  const last = useRef<(AwakeHoursSnapshot | null)[]>([]);
  const getSnapshot = useCallback(() => {
    const next = watched.map((source) => source.getSnapshot());
    const unchanged = next.length === last.current.length && next.every((snapshot, i) => snapshot === last.current[i]);
    if (!unchanged) {
      last.current = next;
    }
    return last.current;
  }, [watched]);
  return useSyncExternalStore(subscribe, getSnapshot);
}

/** The shared reading of one engine, with the way to show a power change at once. */
export function useAwakeHours(instanceId: Id<"instances">): {
  snapshot: AwakeHoursSnapshot | null;
  setPowerState: AwakeHoursSource["setPowerState"];
  setIdleSleepAt: AwakeHoursSource["setIdleSleepAt"];
} {
  const [snapshot] = useAwakeHoursOf([instanceId]);
  return {
    snapshot: snapshot ?? null,
    setPowerState: (powerState) => sources.get(instanceId)?.setPowerState(powerState),
    setIdleSleepAt: (idleSleepAt) => sources.get(instanceId)?.setIdleSleepAt(idleSleepAt),
  };
}
