import { API_KEYS_FLAG } from "@shared/api-keys-flag";
import { useFeatureFlag } from "@/hooks/use-feature-flag";

/** Whether this viewer gets API keys: undefined while loading. */
export function useApiKeysEnabled(): boolean | undefined {
  return useFeatureFlag(API_KEYS_FLAG);
}
