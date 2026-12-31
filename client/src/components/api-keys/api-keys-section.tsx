import { ENGINE_CAPABILITIES } from "@woofx3/api";
import type { ApiKeySummary } from "@woofx3/api/api-keys";
import { formatDistanceToNow } from "date-fns";
import { Key, RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { ConfirmDialog } from "@/billing/confirm-dialog";
import { ApproveSignInForm } from "@/components/api-keys/approve-sign-in-form";
import { CreateApiKeyDialog } from "@/components/api-keys/create-api-key-dialog";
import { ScopeBadges } from "@/components/api-keys/scope-lists";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { ListItemSkeleton } from "@/components/common/loading-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useEngineScope } from "@/engine/context";
import { useApiKeys } from "@/engine/hooks/use-api-keys";
import { useEngineCapability } from "@/engine/hooks/use-engine-capabilities";
import type { Fetched } from "@/engine/types";
import { toast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";
import { TRY_AGAIN } from "@/lib/copy";
import { useLogger } from "@/lib/logger-context";

/** The Integrations page's Advanced section: API keys, on an engine that has them. */
export function ApiKeysSection() {
  const { instanceId } = useEngineScope();
  const supported = useEngineCapability(ENGINE_CAPABILITIES.clientsApiKeys);
  if (!supported) {
    return null;
  }
  return (
    <details className="mt-6" data-testid="section-advanced">
      <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">Advanced</summary>
      {/* Keyed so that nothing of one engine, a key just created above all, stays on screen for another. */}
      <ApiKeysCard key={instanceId} />
    </details>
  );
}

function ApiKeysCard() {
  const logger = useLogger();
  const { read, create, revoke } = useApiKeys();
  const canApproveSignIns = useEngineCapability(ENGINE_CAPABILITIES.clientsDeviceLogin);

  useEffect(() => {
    if (read.error !== null) {
      logger.warn("Could not list the engine's API keys", { error: read.error });
    }
  }, [logger, read.error]);

  async function revokeKey(apiKey: ApiKeySummary) {
    try {
      await revoke(apiKey.clientId);
      toast({ title: "Key revoked", description: `${apiKey.name} can't use your engine anymore.` });
    } catch (error) {
      logger.error("Could not revoke an API key", { clientId: apiKey.clientId, error: actionErrorMessage(error) });
      toast({ title: "Couldn't revoke the key", description: TRY_AGAIN, variant: "destructive" });
    }
  }

  return (
    <Card className="mt-3">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="text-lg">API keys</CardTitle>
          <CardDescription>Let tools outside woofx3 use your engine.</CardDescription>
        </div>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh the list"
            disabled={read.isLoading}
            onClick={read.refetch}
            data-testid="button-refresh-api-keys"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
          <CreateApiKeyDialog onCreate={create} />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <ApiKeyList read={read} onRevoke={revokeKey} />
        {canApproveSignIns && <ApproveSignInForm />}
      </CardContent>
    </Card>
  );
}

interface ApiKeyListProps {
  read: Fetched<ApiKeySummary[]>;
  onRevoke: (apiKey: ApiKeySummary) => Promise<void>;
}

function ApiKeyList({ read, onRevoke }: ApiKeyListProps) {
  if (read.error !== null) {
    return <ErrorState compact message="Couldn't load your API keys." onRetry={read.refetch} />;
  }
  if (read.data === undefined) {
    return <ListItemSkeleton count={2} />;
  }
  if (read.data.length === 0) {
    return (
      <EmptyState
        icon={Key}
        title="No API keys yet"
        description="Create one when a tool asks for it."
        className="py-6"
      />
    );
  }
  return (
    <ul className="divide-y rounded-md border">
      {read.data.map((apiKey) => (
        <ApiKeyRow key={apiKey.clientId} apiKey={apiKey} onRevoke={() => onRevoke(apiKey)} />
      ))}
    </ul>
  );
}

function ApiKeyRow({ apiKey, onRevoke }: { apiKey: ApiKeySummary; onRevoke: () => Promise<void> }) {
  const created = new Date(apiKey.createdAt).toLocaleDateString();
  const lastUsed =
    apiKey.lastUsedAt === null ? "Never" : formatDistanceToNow(new Date(apiKey.lastUsedAt), { addSuffix: true });
  return (
    <li className="flex items-start justify-between gap-3 p-3" data-testid={`row-api-key-${apiKey.clientId}`}>
      <div className="min-w-0 space-y-1.5">
        <p className="font-medium break-words">{apiKey.name}</p>
        <ScopeBadges scopes={apiKey.scopes} />
        <p className="text-xs text-muted-foreground">{`Created ${created} · Last used: ${lastUsed}`}</p>
      </div>
      <ConfirmDialog
        trigger={
          <Button
            variant="outline"
            size="sm"
            aria-label={`Revoke ${apiKey.name}`}
            data-testid={`button-revoke-${apiKey.clientId}`}
          >
            Revoke
          </Button>
        }
        title={`Revoke ${apiKey.name}?`}
        description="Anything using this key stops working right away. You can't undo this."
        confirmLabel="Revoke key"
        onConfirm={onRevoke}
        destructive
        testId="button-confirm-revoke"
      />
    </li>
  );
}
