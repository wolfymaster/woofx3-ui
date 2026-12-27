import { useFeatureFlag } from "@/hooks/use-feature-flag";

/** The one flag for the new Alerts page and every screen that replaces an older trigger or action picker. */
const NEW_ALERTS_FLAG = "alerts.newBuilder";

/** Whether this viewer gets the new alert screens: undefined while loading, so a screen never shows one and then the other. */
export function useNewAlerts(): boolean | undefined {
  return useFeatureFlag(NEW_ALERTS_FLAG);
}
