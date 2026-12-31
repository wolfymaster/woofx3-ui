import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { getFunctionName } from "convex/server";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { ACCOUNT_PLANS_PATH } from "@/lib/onboarding-route";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Organization = { can: { manageBilling: boolean }; subscription: { state: string } | null };
const ownSelfHosted = { _id: "own", name: "Box", url: "https://box.example", hosting: undefined, ownedByMe: true };
// stylegate:ignore ANY-LAY-005 reason="the mocked queries read what each test sets"
let organizations: Organization[] | undefined = [];
const calls: string[] = [];

type Reference = Parameters<typeof getFunctionName>[0];
const answer = (reference: Reference): unknown => {
  switch (getFunctionName(reference)) {
    case "provisioning:isAvailable":
      return { available: true };
    case "instances:listForCurrentUser":
      return [ownSelfHosted];
    case "organizations:mine":
      return organizations;
    case "previewEngine:get":
      return null;
    default:
      return undefined;
  }
};
const callables = new Map<string, () => Promise<unknown>>();
/** One function per call name: an effect that depends on it must not run again on every render. */
const callable = (reference: Reference) => {
  const name = getFunctionName(reference);
  const known = callables.get(name);
  if (known) {
    return known;
  }
  const made = async () => {
    calls.push(name);
    return { state: "unavailable", names: {} };
  };
  callables.set(name, made);
  return made;
};

// bun's mock.module is process-wide: capture the real modules now and put them back in afterAll,
// or later test files in the same run see these fakes.
const real = { convex: { ...(await import("convex/react")) } };
mock.module("convex/react", () => ({
  ...real.convex,
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useQuery: answer,
  useMutation: callable,
  useAction: callable,
}));
afterAll(() => {
  mock.module("convex/react", () => real.convex);
});

const { default: Onboarding } = await import("./onboarding");
const { LoggerProvider } = await import("@/lib/logger-context");
const { createAppLogger } = await import("@/lib/logger");

beforeEach(() => {
  calls.length = 0;
});

async function open(): Promise<ReactTestRenderer> {
  const memory = memoryLocation({ path: "/auth/onboarding" });
  let page: ReactTestRenderer = create(<div />);
  await act(async () => {
    page = create(
      <Router hook={memory.hook} searchHook={() => ""}>
        <LoggerProvider logger={createAppLogger([])}>
          <Onboarding />
        </LoggerProvider>
      </Router>
    );
  });
  return page;
}

const madeEngine = () => calls.includes("setup:ensureFirstRun");

test.each([
  { name: "an ended plan", state: "suspended", offers: `"href":"${ACCOUNT_PLANS_PATH}"` },
  { name: "a running plan", state: "active", offers: "button-set-up-hosted" },
  { name: "a trial", state: "trialing", offers: "button-set-up-hosted" },
])("opening onboarding with $name makes no hosted engine by itself", async ({ state, offers }) => {
  organizations = [{ can: { manageBilling: true }, subscription: { state } }];
  const page = await open();
  expect(madeEngine()).toBe(false);
  expect(JSON.stringify(page.toJSON())).toContain(offers);
  await act(async () => page.unmount());
});

test("someone else's plan is not the visitor's: they are offered plans of their own", async () => {
  organizations = [{ can: { manageBilling: false }, subscription: { state: "active" } }];
  const page = await open();
  expect(madeEngine()).toBe(false);
  expect(JSON.stringify(page.toJSON())).toContain("screen-onboarding-plans");
  await act(async () => page.unmount());
});

test("pressing the button makes it", async () => {
  organizations = [{ can: { manageBilling: true }, subscription: { state: "active" } }];
  const page = await open();
  const [button] = page.root.findAll((node) => node.props["data-testid"] === "button-set-up-hosted");
  await act(async () => button?.props.onClick());
  expect(madeEngine()).toBe(true);
  await act(async () => page.unmount());
});
