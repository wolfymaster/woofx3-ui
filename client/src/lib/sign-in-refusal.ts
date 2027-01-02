import type { DecidePairingResponse, LookupPairingResponse } from "@woofx3/api/pairing";
import { scopeLabel } from "@/lib/engine-scopes";

/** Why the engine would not find, approve or deny a sign-in. */
export type SignInRefusal = Extract<LookupPairingResponse | DecidePairingResponse, { ok: false }>;

const SENTENCES: Record<Exclude<SignInRefusal["code"], "scope_not_held">, string> = {
  not_found: "No sign-in is waiting with that code. Check the code, or start again to get a new one.",
  invalid_code: "That isn't a sign-in code. It has 8 letters and numbers, like BCDF-2345.",
  expired: "That code has expired. Start again to get a new one.",
  already_decided: "That sign-in was already approved or denied.",
  not_available: "Your engine can't approve sign-ins with a code.",
};

/** The sentence to show for a refusal. */
export function signInRefusalMessage(refusal: SignInRefusal): string {
  if (refusal.code === "scope_not_held") {
    const missing = refusal.missingScopes.map(scopeLabel).join(", ");
    return `You can't approve this. It asks for access you don't have: ${missing}. You can still deny it.`;
  }
  return SENTENCES[refusal.code];
}
