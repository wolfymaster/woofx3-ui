import type { CreateApiKeyRequest } from "@woofx3/api/api-keys";
import type { DecidePairingRequest } from "@woofx3/api/pairing";
import type { ApiKeysGateway } from "@/engine/gateway";
import { useEngineRequest } from "./query";
import type { DirectRuntime } from "./runtime";

/** API keys and waiting sign-ins, straight from the engine. Never cached: a new key's answer holds its secret. */
export function directApiKeysGateway(runtime: DirectRuntime): ApiKeysGateway {
  const list = () => runtime.call("listApiKeys", (api) => api.listApiKeys());
  const create = (request: CreateApiKeyRequest) => runtime.call("createApiKey", (api) => api.createApiKey(request));
  const revoke = (clientId: string) => runtime.call("revokeApiKey", (api) => api.revokeApiKey(clientId));
  const lookup = (userCode: string) => runtime.call("lookupPairing", (api) => api.lookupPairing({ userCode }));
  const decide = (request: DecidePairingRequest) => runtime.call("decidePairing", (api) => api.decidePairing(request));

  return {
    useListRequest: () => useEngineRequest(list),
    useCreateRequest: () => useEngineRequest(create),
    useRevokeRequest: () => useEngineRequest(revoke),
    useLookupSignInRequest: () => useEngineRequest(lookup),
    useDecideSignInRequest: () => useEngineRequest(decide),
  };
}
