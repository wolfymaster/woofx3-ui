import { type AccessStatus, type ActionId, resolveAccess } from "@woofx3/api/action-access";
import type { PlatformId } from "@woofx3/api/platform-gateway.gen";
import { useEngineGateway } from "@/engine/context";

/**
 * What the caller may do with `action` on `platform` right now, resolved
 * locally from the one cached facts bundle: any number of controls cost no
 * further engine call. Undefined while the facts load; null when the engine
 * cannot report them. A control hides on either; a screen that shows a
 * loading state tells them apart.
 */
export function useActionAccess(platform: PlatformId, action: ActionId): AccessStatus | null | undefined {
  const facts = useEngineGateway().session.useAccessFacts();
  if (facts === undefined || facts === null) {
    return facts;
  }
  return resolveAccess(facts, platform, action);
}
