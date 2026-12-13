import { type AccessStatus, type ActionId, resolveAccess } from "@woofx3/api/action-access";
import type { PlatformId } from "@woofx3/api/platform-gateway.gen";
import { useEngineGateway } from "@/engine/context";

/**
 * What the caller may do with `action` on `platform` right now, resolved
 * locally from the one cached facts bundle: any number of controls cost no
 * further engine call. Null while the facts load or when the engine cannot
 * report them, which a control reads as "hide".
 */
export function useActionAccess(platform: PlatformId, action: ActionId): AccessStatus | null {
  const facts = useEngineGateway().session.useAccessFacts();
  if (facts === undefined || facts === null) {
    return null;
  }
  return resolveAccess(facts, platform, action);
}
