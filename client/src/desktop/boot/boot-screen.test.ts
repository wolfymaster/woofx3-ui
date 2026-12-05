import { describe, expect, test } from "bun:test";
import type { BootView, LocalEngineSession, PortDiagnosis } from "@/desktop/host";
import { type BootScreen, bootIsOver, bootScreen } from "./boot-screen";

const READY: LocalEngineSession = { kind: "ready", apiUrl: "http://127.0.0.1:41000", clientId: "c", clientSecret: "s" };

const DIAGNOSIS: PortDiagnosis = {
  service: "sceneManager",
  port: 8080,
  error: "address already in use",
  errorCode: 98,
  source: "persisted",
  key: null,
  process: { name: "obs64.exe", pid: 4242 },
  reserved: false,
  changePortOffered: true,
};

function conflict(step: Extract<BootView, { kind: "portConflict" }>["step"], engineReady = false): BootView {
  return {
    kind: "portConflict",
    step,
    diagnosis: DIAGNOSIS,
    notice: null,
    portChange: { service: "sceneManager", oldPort: 8080, newPort: 41234 },
    engineReady,
  };
}

const CASES: Array<[string, BootView | undefined, LocalEngineSession | undefined, BootScreen]> = [
  ["before the host answers", undefined, undefined, { screen: "progress", services: [], problem: null }],
  [
    "starting",
    { kind: "starting", services: [{ name: "api", status: "healthy", failed: false }] },
    undefined,
    { screen: "progress", services: [{ name: "api", status: "healthy", failed: false }], problem: null },
  ],
  [
    "deciding a conflict",
    conflict("deciding"),
    undefined,
    { screen: "portConflict", diagnosis: DIAGNOSIS, notice: null, checking: false },
  ],
  [
    "retrying a conflict",
    conflict("retrying"),
    undefined,
    { screen: "portConflict", diagnosis: DIAGNOSIS, notice: null, checking: true },
  ],
  ["confirming a change", conflict("confirmingChange"), READY, { screen: "confirmPortChange", diagnosis: DIAGNOSIS }],
  ["changing the port", conflict("changing"), READY, { screen: "changingPort" }],
  [
    "showing URLs before the engine is ready",
    conflict("showingUrls"),
    READY,
    {
      screen: "newUrls",
      portChange: { service: "sceneManager", oldPort: 8080, newPort: 41234 },
      session: null,
      engineReady: false,
    },
  ],
  [
    "showing URLs once the engine is ready",
    conflict("showingUrls", true),
    READY,
    {
      screen: "newUrls",
      portChange: { service: "sceneManager", oldPort: 8080, newPort: 41234 },
      session: READY as Extract<LocalEngineSession, { kind: "ready" }>,
      engineReady: true,
    },
  ],
  [
    "showing URLs before the host registered",
    conflict("showingUrls", true),
    { kind: "starting", progress: { steps: [], trouble: null } },
    {
      screen: "newUrls",
      portChange: { service: "sceneManager", oldPort: 8080, newPort: 41234 },
      session: null,
      engineReady: true,
    },
  ],
  [
    "ready and registered",
    { kind: "ready" },
    READY,
    { screen: "app", session: READY as Extract<LocalEngineSession, { kind: "ready" }>, downServices: [] },
  ],
  [
    "ready before the host registered",
    { kind: "ready" },
    { kind: "starting", progress: { steps: [], trouble: null } },
    { screen: "progress", services: [], problem: null },
  ],
  [
    "degraded",
    { kind: "degraded", downServices: ["connectors"] },
    READY,
    { screen: "app", session: READY as Extract<LocalEngineSession, { kind: "ready" }>, downServices: ["connectors"] },
  ],
  [
    "failed",
    { kind: "failed", failure: { kind: "startupTimedOut" } },
    READY,
    { screen: "failed", failure: { kind: "startupTimedOut" } },
  ],
  ["stopping", { kind: "stopping" }, READY, { screen: "stopping" }],
  ["stopped", { kind: "stopped" }, READY, { screen: "stopped" }],
];

describe("bootScreen", () => {
  test.each(CASES)("%s", (_name, view, session, expected) => {
    expect(bootScreen(view, session)).toEqual(expected);
  });

  test("ready while registration keeps failing says so", () => {
    const screen = bootScreen({ kind: "ready" }, { kind: "failed", reason: "refused" });
    expect(screen.screen).toBe("progress");
    expect(screen.screen === "progress" && screen.problem).toContain("refused");
  });
});

describe("bootIsOver", () => {
  test.each([
    [undefined, false],
    [{ kind: "starting", services: [] }, false],
    [{ kind: "degraded", downServices: ["connectors"] }, false],
    [{ kind: "ready" }, true],
    [{ kind: "stopped" }, true],
  ] satisfies Array<[BootView | undefined, boolean]>)("%j", (view, over) => {
    expect(bootIsOver(view)).toBe(over);
  });
});
