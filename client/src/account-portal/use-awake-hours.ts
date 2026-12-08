import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction } from "convex/react";
import { useMemo, useSyncExternalStore } from "react";
import { useLogger } from "@/lib/logger-context";
import { type AwakeHoursSnapshot, AwakeHoursSource } from "./awake-hours-source";

const sources = new Map<string, AwakeHoursSource>();

/**
 * The shared, polled awake-hours reading of one engine; null while there is
 * none: no meter for this engine, not read yet, or too old to trust.
 */
export function useAwakeHours(instanceId: Id<"instances">): {
  snapshot: AwakeHoursSnapshot | null;
  setPowerState: AwakeHoursSource["setPowerState"];
} {
  const readHours = useAction(api.awakeHours.read);
  const logger = useLogger();
  const source = useMemo(() => {
    const existing = sources.get(instanceId);
    if (existing !== undefined) {
      return existing;
    }
    const created = new AwakeHoursSource(
      instanceId,
      (id) => readHours({ instanceId: id }),
      (error) => logger.warn("Could not read the engine's awake hours", { error, instanceId }),
      // Dropped when nobody watches, so a later visit never starts from an old reading.
      () => sources.delete(instanceId)
    );
    sources.set(instanceId, created);
    return created;
  }, [instanceId, readHours, logger]);
  const snapshot = useSyncExternalStore(source.subscribe, source.getSnapshot);
  return { snapshot, setPowerState: source.setPowerState.bind(source) };
}
