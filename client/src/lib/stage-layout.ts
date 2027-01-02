import { atom } from "nanostores";
import { getStoredValue, persistValue } from "@/lib/stores";

const STORAGE_KEY = "woofx3-stage-layout";

interface RememberedLayout {
  instanceId: string | null;
  stages: boolean;
}

/**
 * Whether this page load shows the stage layout; null until it is decided.
 * Decided once and never changed afterwards, so the app cannot rearrange itself
 * while someone is streaming.
 */
export const $stageLayout = atom<boolean | null>(null);

/** The answer the last page load got for this engine, or undefined without one. */
export function rememberedStageLayout(instanceId: string | null): boolean | undefined {
  const remembered = getStoredValue<Partial<RememberedLayout> | null>(STORAGE_KEY, null);
  if (remembered?.instanceId !== instanceId || typeof remembered.stages !== "boolean") {
    return undefined;
  }
  return remembered.stages;
}

/** Keeps this engine's answer for the next page load. */
export function rememberStageLayout(instanceId: string | null, stages: boolean): void {
  persistValue<RememberedLayout>(STORAGE_KEY, { instanceId, stages });
}
