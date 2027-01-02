import { describe, expect, test } from "bun:test";
import { ENGINE_SCOPES } from "@woofx3/api/api-keys";
import { DEFAULT_SCOPES, grantsFullAccess, SCOPE_AREAS, scopeLabel } from "./engine-scopes";

describe("engine scopes", () => {
  test("every scope is offered once", () => {
    const offered = SCOPE_AREAS.flatMap(({ scopes }) => scopes.map(({ scope }) => scope));
    expect(offered.sort()).toEqual(Object.values(ENGINE_SCOPES).sort());
  });

  test("a new key starts with exactly the read scopes", () => {
    const readScopes = Object.values(ENGINE_SCOPES).filter((scope) => scope.endsWith(":read"));
    expect([...DEFAULT_SCOPES].sort()).toEqual(readScopes.sort());
  });

  test("only managing keys counts as full access", () => {
    expect(Object.values(ENGINE_SCOPES).filter((scope) => grantsFullAccess([scope]))).toEqual(["clients:admin"]);
  });

  test("a scope from a newer engine reads as its own name", () => {
    expect(scopeLabel("stream:read")).toBe("Stream: view");
    expect(scopeLabel("tea:brew")).toBe("tea:brew");
    expect(grantsFullAccess(["tea:brew"])).toBe(false);
  });
});
