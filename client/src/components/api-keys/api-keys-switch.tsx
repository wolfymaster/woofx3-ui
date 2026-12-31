import { ApiKeysPlaceholder } from "@/components/api-keys/api-keys-placeholder";
import { ApiKeysSection } from "@/components/api-keys/api-keys-section";
import { useApiKeysEnabled } from "@/hooks/use-api-keys-enabled";

/**
 * The Advanced section this viewer gets. Hosted only: the flag is a Convex query, so local mode keeps the
 * placeholder. It also stands while the flag loads, so nothing asks the engine about keys before the answer.
 */
export function ApiKeysSwitch() {
  return useApiKeysEnabled() ? <ApiKeysSection /> : <ApiKeysPlaceholder />;
}
