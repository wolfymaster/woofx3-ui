import { describe, expect, test } from "bun:test";
import { engineOpenAction } from "./engine-open-action";

const hosted = { hosting: "managed", status: "registered", canOpen: true, opens: true } as const;
const selfHosted = { hosting: "external", status: null, canOpen: true, opens: true } as const;

describe("engineOpenAction", () => {
  test.each([
    { name: "a registered hosted engine launches", engine: hosted, action: "launch" },
    { name: "one being built launches", engine: { ...hosted, status: "provisioning" }, action: "launch" },
    { name: "a connected self-hosted engine launches", engine: selfHosted, action: "launch" },
    { name: "a disconnected one connects", engine: { ...selfHosted, opens: false }, action: "connect" },
    { name: "a failed one is fixed", engine: { ...hosted, status: "failed", opens: false }, action: "fix" },
    { name: "one never built continues setup", engine: { ...hosted, status: null, opens: false }, action: "setup" },
    {
      name: "a stalled request continues setup",
      engine: { ...hosted, status: "requested", opens: false },
      action: "setup",
    },
    { name: "a deleted one is set up again", engine: { ...hosted, status: "deleted", opens: false }, action: "setup" },
    {
      name: "one being deleted offers nothing",
      engine: { ...hosted, status: "deprovisioning", opens: false },
      action: null,
    },
    { name: "someone not on the engine gets nothing", engine: { ...hosted, canOpen: false }, action: null },
  ] as const)("$name", ({ engine, action }) => {
    expect(engineOpenAction(engine)).toBe(action);
  });
});
