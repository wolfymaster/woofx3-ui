import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import { getFunctionName } from "convex/server";
import { act, create } from "react-test-renderer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const paused = { _id: "paused" };
const working = { _id: "working" };
// stylegate:ignore ANY-LAY-005 reason="the mocked hooks read what each test sets"
let selected = paused;
const asked: unknown[] = [];
const setInstance = mock((id: string) => {
  selected = id === working._id ? working : paused;
});

// bun's mock.module is process-wide: capture the real modules now and put them back in afterAll,
// or later test files in the same run see these fakes.
const real = {
  convex: { ...(await import("convex/react")) },
  instance: { ...(await import("@/hooks/use-instance")) },
  auth: { ...(await import("@/hooks/use-convex-auth")) },
};
mock.module("convex/react", () => ({
  ...real.convex,
  useQuery: (query: Parameters<typeof getFunctionName>[0], args: unknown) => {
    asked.push([getFunctionName(query), args]);
    return { instanceId: working._id };
  },
}));
mock.module("@/hooks/use-instance", () => ({
  ...real.instance,
  useInstance: () => ({ instance: selected, instances: [paused, working], setInstance, isLoading: false }),
}));
mock.module("@/hooks/use-convex-auth", () => ({ ...real.auth, useConvexUser: () => ({ user: { _id: "user" } }) }));
afterAll(() => {
  mock.module("convex/react", () => real.convex);
  mock.module("@/hooks/use-instance", () => real.instance);
  mock.module("@/hooks/use-convex-auth", () => real.auth);
});

const { useDefaultEngineOnSignIn } = await import("./use-default-engine");

const realStorage = globalThis.sessionStorage;
beforeEach(() => {
  const stored = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    writable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    },
  });
});
afterEach(() => {
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, writable: true, value: realStorage });
});

function Probe() {
  useDefaultEngineOnSignIn();
  return null;
}

test("a session that starts on a paused engine moves to the one the server opens, once", async () => {
  let page = create(<div />);
  await act(async () => {
    page = create(<Probe />);
  });
  expect(asked[0]).toEqual(["access:signInEngine", { lastUsedId: "paused" }]);
  expect(setInstance.mock.calls).toEqual([["working"]]);

  // Choosing the paused one afterwards is respected, also across a reload.
  selected = paused;
  await act(async () => page.unmount());
  await act(async () => {
    page = create(<Probe />);
  });
  expect(setInstance).toHaveBeenCalledTimes(1);
  await act(async () => page.unmount());
});
