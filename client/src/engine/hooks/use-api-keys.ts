import type { ApiKeySummary, CreateApiKeyRequest, CreatedApiKey } from "@woofx3/api/api-keys";
import { useCallback } from "react";
import { useEngineGateway, useEngineScope } from "@/engine/context";
import type { Fetched } from "@/engine/types";
import { useFetched } from "./use-fetched";

export interface ApiKeysState {
  read: Fetched<ApiKeySummary[]>;
  /** Creates a key and reads the list again. The answer is the only copy of the key. */
  create: (request: CreateApiKeyRequest) => Promise<CreatedApiKey>;
  /** Revokes a key, or finds it already gone, and reads the list again. */
  revoke: (clientId: string) => Promise<void>;
}

/** The engine's API keys, oldest first. */
export function useApiKeys(): ApiKeysState {
  const gateway = useEngineGateway().apiKeys;
  const list = gateway.useListRequest();
  const createKey = gateway.useCreateRequest();
  const revokeKey = gateway.useRevokeRequest();
  const { instanceId } = useEngineScope();
  const read = useFetched(list, instanceId === null ? "skip" : { instanceId });
  const { refetch } = read;
  const create = useCallback(
    async (request: CreateApiKeyRequest) => {
      const created = await createKey(request);
      refetch();
      return created;
    },
    [createKey, refetch]
  );
  const revoke = useCallback(
    async (clientId: string) => {
      await revokeKey(clientId);
      refetch();
    },
    [revokeKey, refetch]
  );
  return { read, create, revoke };
}

export function useLookupSignInRequest() {
  return useEngineGateway().apiKeys.useLookupSignInRequest();
}

export function useDecideSignInRequest() {
  return useEngineGateway().apiKeys.useDecideSignInRequest();
}
