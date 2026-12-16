import { describe, expect, test } from "bun:test";
import { errorCount, formatReport, isErrorLine, isProblemStatus, probeView, visibleLines } from "./debug-view";
import type { DebugLogFile, DebugLogLine, DebugProbe, DebugServiceStatus, DebugSnapshot } from "./host";

const line = (overrides: Partial<DebugLogLine>): DebugLogLine => ({
  time: null,
  level: null,
  message: "",
  fields: null,
  ...overrides,
});

const file = (lines: DebugLogLine[]): DebugLogFile => ({
  service: "api",
  file: "api_20261204_0542.log",
  earlierOmitted: false,
  problem: null,
  lines,
});

const snapshot = (overrides: Partial<DebugSnapshot> = {}): DebugSnapshot => ({
  takenAtMs: Date.UTC(2026, 11, 4, 6, 0, 0),
  app: { product: "woofx3", version: "0.34.0", os: "windows", arch: "x86_64", mode: "local", modeChosen: true },
  engine: {
    phase: "restarting",
    detail: "Starting again in 4000 ms. Why it stopped: exit status 1",
    attempt: 2,
    services: [
      { name: "api", status: "unhealthy" },
      { name: "db-proxy", status: "healthy" },
    ],
    killFailure: null,
  },
  probe: {
    kind: "failed",
    url: "http://127.0.0.1:9000/ready",
    reason: "Connection refused: nothing is listening on port 9000 yet.",
  },
  paths: {
    dataDir: "C:/data/engine",
    logsDir: "C:/data/engine/logs",
    apiUrl: "http://127.0.0.1:9000/api",
    apiPort: 9000,
  },
  session: { kind: "starting", detail: "steps data=done" },
  logs: [file([line({ level: "error", message: "Migration failed", time: "t1", fields: '{"id":"0083"}' })])],
  logsProblem: null,
  ...overrides,
});

describe("isProblemStatus", () => {
  test.each<[DebugServiceStatus, boolean]>([
    ["unhealthy", true],
    ["stopped", true],
    ["skipped", true],
    ["healthy", false],
    ["completed", false],
    ["starting", false],
  ])("%s", (status, problem) => {
    expect(isProblemStatus(status)).toBe(problem);
  });
});

describe("isErrorLine", () => {
  test.each([
    [line({ level: "error", message: "x" }), true],
    [line({ level: "fatal", message: "x" }), true],
    [line({ level: "info", message: "failed to connect" }), false],
    [line({ level: "warn", message: "slow" }), false],
    [line({ message: "panic: runtime error" }), true],
    [line({ message: "listening on :9000" }), false],
  ])("%j", (entry, expected) => {
    expect(isErrorLine(entry)).toBe(expected);
  });

  test("the errors-only view keeps just the error lines", () => {
    const entries = file([line({ level: "info", message: "up" }), line({ level: "error", message: "boom" })]);
    expect(visibleLines(entries, true).map((entry) => entry.message)).toEqual(["boom"]);
    expect(visibleLines(entries, false)).toHaveLength(2);
    expect(errorCount(entries)).toBe(1);
  });
});

describe("probeView", () => {
  const ready = (
    overrides: Partial<NonNullable<Extract<DebugProbe, { kind: "answered" }>["ready"]>> = {}
  ): DebugProbe => ({
    kind: "answered",
    url: "http://127.0.0.1:9000/ready",
    httpStatus: 503,
    body: null,
    ready: {
      ready: false,
      version: "v0.90.1",
      migrationsApplied: "0082_x",
      migrationsLatest: "0089_y",
      migrationsPending: 7,
      dbProxy: true,
      barkloader: false,
      ...overrides,
    },
  });

  test("a refused connection is a problem that says why", () => {
    const view = probeView({ kind: "failed", url: "u", reason: "Connection refused" });
    expect(view.tone).toBe("bad");
    expect(view.headline).toBe("Connection refused");
  });

  test("a ready engine is ok", () => {
    expect(probeView(ready({ ready: true, migrationsPending: 0 })).tone).toBe("ok");
  });

  test("an engine that is not ready shows its migrations and services", () => {
    const view = probeView(ready());
    expect(view.tone).toBe("bad");
    const rows = Object.fromEntries(view.rows);
    expect(rows["migrations pending"]).toBe("7");
    expect(rows["barkloader heartbeat"]).toBe("no");
    expect(rows["migrations applied"]).toBe("0082_x");
  });

  test("a body that is not a readiness report is shown as it came", () => {
    const view = probeView({ kind: "answered", url: "u", httpStatus: 502, ready: null, body: "bad gateway" });
    expect(view.tone).toBe("bad");
    expect(Object.fromEntries(view.rows).body).toBe("bad gateway");
  });

  test("a host with no engine is neutral", () => {
    expect(probeView({ kind: "notLocal" }).tone).toBe("neutral");
  });
});

describe("formatReport", () => {
  test("carries every section a bug report needs", () => {
    const report = formatReport(snapshot());
    for (const expected of [
      "woofx3 debug report, 2026-12-04T06:00:00.000Z",
      "== App ==",
      "mode: local (chosen)",
      "phase: restarting",
      "restarts since last stable run: 2",
      "api: unhealthy",
      "Connection refused: nothing is listening on port 9000 yet.",
      "starting: steps data=done",
      "logs: C:/data/engine/logs",
      "-- api (api_20261204_0542.log)",
      'ERROR Migration failed {"id":"0083"}',
    ]) {
      expect(report).toContain(expected);
    }
  });

  test("says why a section is empty instead of leaving it blank", () => {
    const report = formatReport(
      snapshot({
        engine: null,
        paths: null,
        probe: { kind: "notLocal" },
        logs: [],
        logsProblem: "This host runs no local engine, so it writes no logs here.",
      })
    );
    expect(report).toContain("none: this app runs no local engine");
    expect(report).toContain("Not asked: this app runs no local engine.");
    expect(report).toContain("writes no logs here");
  });

  test("notes a log file that could not be read", () => {
    const report = formatReport(snapshot({ logs: [{ ...file([]), problem: "Cannot read this file: busy" }] }));
    expect(report).toContain("Cannot read this file: busy");
  });
});
