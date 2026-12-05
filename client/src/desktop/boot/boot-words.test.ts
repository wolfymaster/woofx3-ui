import { describe, expect, test } from "bun:test";
import type { BootServiceView, PortDiagnosis } from "@/desktop/host";
import { degradedText, failureText, portHolder, portSetting, resolveSteps, serviceState } from "./boot-words";

const BASE: PortDiagnosis = {
  service: "sceneManager",
  port: 8080,
  error: "address already in use",
  errorCode: 98,
  source: null,
  key: null,
  process: null,
  reserved: false,
  changePortOffered: false,
};

describe("portHolder", () => {
  test.each([
    ["a named process", { ...BASE, process: { name: "obs64.exe", pid: 4242 } }, "obs64.exe (process 4242)"],
    ["a process without a pid", { ...BASE, process: { name: "nginx", pid: null } }, "nginx"],
    ["a reserved port", { ...BASE, reserved: true }, "Reserved by Windows (Hyper-V, WSL or Docker)"],
    ["nothing known", BASE, "Could not tell what is using it"],
  ] satisfies Array<[string, PortDiagnosis, string]>)("%s", (_name, diagnosis, expected) => {
    expect(portHolder(diagnosis)).toBe(expected);
  });
});

describe("portSetting", () => {
  test.each([
    ["an env var", { ...BASE, source: "env", key: "WOOFX3_SCENE_PORT" }, "The WOOFX3_SCENE_PORT environment variable"],
    ["a .env entry", { ...BASE, source: "dotenv", key: "SCENE_PORT" }, "SCENE_PORT in the engine's .env file"],
    ["the config file", { ...BASE, source: "file", key: "scenePort" }, "scenePort in the engine's .woofx3.json file"],
    ["the saved port", { ...BASE, source: "persisted" }, "The browser source port woofx3 saved the first time it ran"],
    ["an unknown source with a key", { ...BASE, key: "SOMETHING" }, "SOMETHING"],
    ["nothing", BASE, null],
  ] satisfies Array<[string, PortDiagnosis, string | null]>)("%s", (_name, diagnosis, expected) => {
    expect(portSetting(diagnosis)).toBe(expected);
  });
});

describe("resolveSteps", () => {
  test("names the process to close and offers another port", () => {
    const steps = resolveSteps({ ...BASE, process: { name: "obs64.exe", pid: 1 }, changePortOffered: true });
    expect(steps[0]).toContain("Close obs64.exe");
    expect(steps.some((step) => step.includes("different port"))).toBe(true);
  });

  test("points at the setting that pinned the port when it cannot move", () => {
    const steps = resolveSteps({ ...BASE, source: "env", key: "WOOFX3_SCENE_PORT" });
    expect(steps.at(-1)).toBe("Or change WOOFX3_SCENE_PORT to a port nothing else uses.");
  });

  test("suggests a restart for a reserved port", () => {
    expect(resolveSteps({ ...BASE, reserved: true })[0]).toContain("Restart your computer");
  });
});

describe("serviceState", () => {
  test.each([
    [{ name: "api", status: null, failed: false }, "starting"],
    [{ name: "api", status: "starting", failed: false }, "starting"],
    [{ name: "api", status: "healthy", failed: false }, "healthy"],
    [{ name: "migrate", status: "completed", failed: false }, "healthy"],
    [{ name: "api", status: "unhealthy", failed: false }, "failed"],
    [{ name: "api", status: "starting", failed: true }, "failed"],
  ] satisfies Array<[BootServiceView, string]>)("%j", (service, expected) => {
    expect(serviceState(service)).toBe(expected);
  });
});

describe("failureText", () => {
  test("a port failure names the port and its holder", () => {
    const text = failureText({
      kind: "serviceFailed",
      service: "api",
      message: "bind failed",
      diagnosis: { ...BASE, service: "api", port: 5050, process: { name: "node", pid: 7 } },
    });
    expect(text.message).toBe("Dashboard connection could not use port 5050 (node (process 7)).");
  });

  test("an unknown failure still has words", () => {
    expect(failureText(null).message.length).toBeGreaterThan(0);
  });
});

describe("degradedText", () => {
  test.each([
    [["connectors"], "Chat connections is not running, so parts of woofx3 that need it will not work."],
    [
      ["connectors", "sceneManager"],
      "Chat connections and Alerts and overlays are not running, so parts of woofx3 that need them will not work.",
    ],
  ])("%j", (down, expected) => {
    expect(degradedText(down)).toBe(expected);
  });
});
