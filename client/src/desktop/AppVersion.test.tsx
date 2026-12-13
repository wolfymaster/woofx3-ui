import { afterAll, describe, expect, mock, test } from "bun:test";
import { act, create } from "react-test-renderer";
import { LoggerProvider } from "@/lib/logger-context";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let getVersion: () => Promise<string> = async () => "1.2.3";

// mock.module is process-wide: keep the real module and restore it, or later test files see the fake.
const realApp = { ...(await import("@tauri-apps/api/app")) };
mock.module("@tauri-apps/api/app", () => ({ ...realApp, getVersion: () => getVersion() }));
afterAll(() => {
  mock.module("@tauri-apps/api/app", () => realApp);
});

const { default: AppVersion } = await import("@/desktop/AppVersion");

const errors: unknown[][] = [];
const logger = { error: (...args: unknown[]) => errors.push(args) } as unknown as Parameters<
  typeof LoggerProvider
>[0]["logger"];

async function render() {
  let renderer: ReturnType<typeof create> | undefined;
  await act(async () => {
    renderer = create(
      <LoggerProvider logger={logger}>
        <AppVersion />
      </LoggerProvider>
    );
  });
  return JSON.stringify(renderer?.toJSON());
}

describe("AppVersion", () => {
  test("shows the version the host reports", async () => {
    getVersion = async () => "1.2.3";
    expect(await render()).toContain("1.2.3");
  });

  test("renders nothing and logs when the host cannot say", async () => {
    getVersion = async () => {
      throw new Error("denied");
    };
    expect(await render()).toBe("null");
    expect(errors).toHaveLength(1);
  });
});
