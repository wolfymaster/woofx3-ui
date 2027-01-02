import { Link } from "wouter";
import { ApiKeysPlaceholder } from "@/components/api-keys/api-keys-placeholder";
import { API_KEYS_PATH } from "@/components/layout/nav-config";
import { useApiKeysEnabled } from "@/hooks/use-api-keys-enabled";

/**
 * What the Integrations page shows about API keys: with the flag, the way to their page. Hosted only: the flag
 * is a Convex query, so local mode keeps the placeholder, which also stands while the flag loads.
 */
export function ApiKeysSwitch() {
  if (!useApiKeysEnabled()) {
    return <ApiKeysPlaceholder />;
  }
  return (
    <p className="mt-6 text-sm text-muted-foreground" data-testid="api-keys-pointer">
      API keys have{" "}
      <Link href={API_KEYS_PATH} className="underline hover:text-foreground">
        their own page
      </Link>
      .
    </p>
  );
}
