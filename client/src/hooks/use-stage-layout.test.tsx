import { afterAll, afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// stylegate:ignore ANY-LAY-005 reason="the mocked hooks read what each test sets"
let flags: Record<string, boolean> | undefined;
// stylegate:ignore ANY-LAY-005 reason="the mocked hooks read what each test sets"
let instanceId = "engine-1";
// stylegate:ignore ANY-LAY-005 reason="the mocked hooks read what each test sets"
let loadingEngines = false;

const stored = new Map<string, string>();
const pages: ReactTestRenderer[] = [];
const browser = globalThis as { window?: unknown; localStorage?: unknown };
const realBrowser = { window: browser.window, localStorage: browser.localStorage };

// bun's mock.module is process-wide: capture the real modules now and put them back in afterAll,
// or later test files in the same run see these fakes.
const real = {
  convex: { ...(await import("convex/react")) },
  instance: { ...(await import("@/hooks/use-instance")) },
};
mock.module("convex/react", () => ({
  ...real.convex,
  useQuery: (_query: unknown, args: unknown) => (args === "skip" ? undefined : flags),
}));
mock.module("@/hooks/use-instance", () => ({
  ...real.instance,
  useInstance: () => ({ instance: loadingEngines ? null : { _id: instanceId }, isLoading: loadingEngines }),
}));

const { useStageLayout } = await import("@/hooks/use-stage-layout");
const { $stageLayout } = await import("@/lib/stage-layout");
const { $currentInstanceId } = await import("@/lib/stores");

afterAll(() => {
  mock.module("convex/react", () => real.convex);
  mock.module("@/hooks/use-instance", () => real.instance);
});

function Layout() {
  return String(useStageLayout());
}

/** Shows the hook's answer to `answer`, in the page load `page` or a new one. */
async function show(answer: typeof flags, page?: ReactTestRenderer): Promise<ReactTestRenderer> {
  flags = answer;
  let next = page;
  await act(async () => {
    if (next) {
      next.update(<Layout />);
      return;
    }
    $stageLayout.set(null);
    $currentInstanceId.set(instanceId);
    next = create(<Layout />);
    pages.push(next);
  });
  if (!next) {
    throw new Error("nothing rendered");
  }
  return next;
}

const ON = { "layout.stages": true };

// Only while a test runs: the modules it loads read more of a window than storage when they start.
beforeEach(() => {
  browser.window = globalThis;
  browser.localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  };
  stored.clear();
  instanceId = "engine-1";
  loadingEngines = false;
});

afterEach(() => {
  act(() => {
    for (const page of pages.splice(0)) {
      page.unmount();
    }
  });
  $stageLayout.set(null);
  $currentInstanceId.set(null);
  browser.window = realBrowser.window;
  browser.localStorage = realBrowser.localStorage;
});

describe("useStageLayout", () => {
  test("waits for the flag on an engine's first page load", async () => {
    const page = await show(undefined);
    expect(page.toJSON()).toBe("undefined");
    expect((await show(ON, page)).toJSON()).toBe("true");
  });

  test("reads a missing flag as off", async () => {
    expect((await show({})).toJSON()).toBe("false");
  });

  test("keeps the open page's layout when the flag changes, and follows it on the next load", async () => {
    const page = await show({});
    expect((await show(ON, page)).toJSON()).toBe("false");
    expect((await show(undefined)).toJSON()).toBe("true");
  });

  test("answers at once from the last load, before the engines have loaded", async () => {
    await show(ON);
    loadingEngines = true;
    expect((await show(undefined)).toJSON()).toBe("true");
  });

  test("does not use another engine's answer", async () => {
    await show(ON);
    instanceId = "engine-2";
    const page = await show(undefined);
    expect(page.toJSON()).toBe("undefined");
    expect((await show({}, page)).toJSON()).toBe("false");
  });
});
