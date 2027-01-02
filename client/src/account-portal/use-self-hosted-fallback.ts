import { SELF_HOSTED_FALLBACK_FLAG } from "@convex/lib/selfHostedFallback";
import { useFeatureFlag } from "@/hooks/use-feature-flag";

/** Whether this viewer's pages keep self-hosted engines apart from a plan that is over. */
export function useSelfHostedFallback(): boolean {
  return useFeatureFlag(SELF_HOSTED_FALLBACK_FLAG) === true;
}
