import { api } from "@convex/_generated/api";
import type { CreateApiKeyRequest } from "@woofx3/api/api-keys";
import type { DecidePairingRequest } from "@woofx3/api/pairing";
import { useCallback } from "react";
import type { ApiKeysGateway } from "@/engine/gateway";
import { withPlainError } from "./errors";
import { useInstanceAction } from "./scope";

// The engine holds the keys; Convex checks the caller's role, relays each call and keeps nothing.

function useListRequest() {
  const list = useInstanceAction(api.apiKeys.list);
  return useCallback(() => list({}).catch(withPlainError), [list]);
}

function useCreateRequest() {
  const create = useInstanceAction(api.apiKeys.create);
  return useCallback(
    ({ name, scopes }: CreateApiKeyRequest) => create({ name, scopes }).catch(withPlainError),
    [create]
  );
}

function useRevokeRequest() {
  const revoke = useInstanceAction(api.apiKeys.revoke);
  return useCallback((clientId: string) => revoke({ clientId }).catch(withPlainError), [revoke]);
}

function useLookupSignInRequest() {
  const lookup = useInstanceAction(api.apiKeys.lookupSignIn);
  return useCallback((userCode: string) => lookup({ userCode }).catch(withPlainError), [lookup]);
}

function useDecideSignInRequest() {
  const decide = useInstanceAction(api.apiKeys.decideSignIn);
  return useCallback(
    ({ pairingId, decision }: DecidePairingRequest) => decide({ pairingId, decision }).catch(withPlainError),
    [decide]
  );
}

export const convexApiKeysGateway: ApiKeysGateway = {
  useListRequest,
  useCreateRequest,
  useRevokeRequest,
  useLookupSignInRequest,
  useDecideSignInRequest,
};
