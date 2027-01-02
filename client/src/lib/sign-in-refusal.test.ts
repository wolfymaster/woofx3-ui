import { describe, expect, test } from "bun:test";
import { type SignInRefusal, signInRefusalMessage } from "./sign-in-refusal";

describe("signInRefusalMessage", () => {
  const cases: Array<{ refusal: SignInRefusal; says: string }> = [
    { refusal: { ok: false, code: "not_found" }, says: "No sign-in is waiting with that code." },
    { refusal: { ok: false, code: "invalid_code" }, says: "That isn't a sign-in code." },
    { refusal: { ok: false, code: "expired" }, says: "That code has expired." },
    { refusal: { ok: false, code: "already_decided" }, says: "already approved or denied" },
    { refusal: { ok: false, code: "not_available" }, says: "Your engine can't approve sign-ins" },
    {
      refusal: { ok: false, code: "scope_not_held", missingScopes: ["stream:control", "clients:admin"] },
      says: "Stream: change, Keys and sign-ins: full access",
    },
    { refusal: { ok: false, code: "scope_not_held", missingScopes: ["tea:brew"] }, says: "tea:brew" },
  ];
  for (const { refusal, says } of cases) {
    test(`${refusal.code} says "${says}"`, () => {
      expect(signInRefusalMessage(refusal)).toContain(says);
    });
  }
});
