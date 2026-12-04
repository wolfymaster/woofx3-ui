import { describe, expect, test } from "bun:test";
import type { LocalEngineSession, StartupStep, StartupTrouble } from "./host";
import { SLOW_STARTUP_MS, startupView } from "./startup-view";

function starting(steps: StartupStep[], trouble: StartupTrouble | null = null): LocalEngineSession {
  return { kind: "starting", progress: { steps, trouble } };
}

const ALL_WAITING: StartupStep[] = [
  { stage: "data", state: "waiting" },
  { stage: "features", state: "waiting" },
  { stage: "dashboard", state: "waiting" },
];

describe("startupView", () => {
  test("before the host has answered, every step waits", () => {
    const view = startupView(undefined, 0);
    expect(view.title).toBe("Starting woofx3…");
    expect(view.steps.map((s) => s.state)).toEqual(["waiting", "waiting", "waiting"]);
    expect(view.busy).toBe(true);
  });

  test("shows each step's state in the order they happen", () => {
    const view = startupView(
      starting([
        { stage: "dashboard", state: "waiting" },
        { stage: "data", state: "done" },
        { stage: "features", state: "working" },
      ]),
      0
    );
    expect(view.steps.map((s) => [s.stage, s.state])).toEqual([
      ["data", "done"],
      ["features", "working"],
      ["dashboard", "waiting"],
    ]);
    expect(view.message).toBeUndefined();
  });

  test("a slow start says so, and not before", () => {
    expect(startupView(starting(ALL_WAITING), SLOW_STARTUP_MS - 1).message).toBeUndefined();
    expect(startupView(starting(ALL_WAITING), SLOW_STARTUP_MS).message).toContain("longer than usual");
  });

  test("a retry names the attempt and keeps the engine's account behind the details", () => {
    const view = startupView(
      starting(ALL_WAITING, { kind: "retrying", attempt: 2, detail: "exited with status 1" }),
      0
    );
    expect(view.title).toContain("trying again");
    expect(view.message).toContain("Attempt 3");
    expect(view.detail).toBe("exited with status 1");
    expect(`${view.title} ${view.message}`).not.toContain("exited with status 1");
  });

  test("a retry already under way has no details to show", () => {
    const view = startupView(starting(ALL_WAITING, { kind: "retrying", attempt: 1, detail: null }), 0);
    expect(view.detail).toBeUndefined();
  });

  test("a registration that failed says the dashboard could not connect and keeps spinning", () => {
    const view = startupView({ kind: "failed", reason: "401" }, 0);
    expect(view.title).toContain("could not connect");
    expect(view.busy).toBe(true);
    expect(view.detail).toBe("401");
  });

  test("a stopped engine says what to do and stops spinning", () => {
    const view = startupView({ kind: "stopped", reason: "migration failed" }, 0);
    expect(view.title).toBe("woofx3 stopped");
    expect(view.message).toContain("open it again");
    expect(view.busy).toBe(false);
    expect(view.detail).toBe("migration failed");
  });
});
