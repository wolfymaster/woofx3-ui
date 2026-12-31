import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { getFunctionName } from "convex/server";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { reconnectPath } from "@/lib/onboarding-route";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const older = { _id: "older", name: "Studio", url: "https://old.example", hosting: "external", ownedByMe: true };
const newer = { _id: "newer", name: "Laptop", url: "https://new.example", hosting: "external", ownedByMe: true };
const leaving = { _id: "hosted", name: "Hosted", url: "", hosting: "managed", engineRegistered: true, ownedByMe: true };

const answers: Record<string, unknown> = {
  "provisioning:isAvailable": { available: true },
  "previewEngine:get": null,
  "instances:listForCurrentUser": [older, newer, leaving],
  "organizations:mine": [],
};
// stylegate:ignore ANY-LAY-005 reason="the mocked calls are read by each test"
let calls: { name: string; args: unknown }[] = [];

type Reference = Parameters<typeof getFunctionName>[0];
const callable = (reference: Reference) => async (args: unknown) => {
  calls.push({ name: getFunctionName(reference), args });
  return { ok: true };
};

// bun's mock.module is process-wide: capture the real modules now and put them back in afterAll,
// or later test files in the same run see these fakes.
const real = { convex: { ...(await import("convex/react")) }, desktop: { ...(await import("@/lib/desktop")) } };
mock.module("convex/react", () => ({
  ...real.convex,
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useQuery: (reference: Reference) => answers[getFunctionName(reference)],
  useMutation: callable,
  useAction: callable,
}));
mock.module("@/lib/desktop", () => ({ ...real.desktop, IS_DESKTOP: true }));
afterAll(() => {
  mock.module("convex/react", () => real.convex);
  mock.module("@/lib/desktop", () => real.desktop);
});

const { default: Onboarding } = await import("./onboarding");
const { LoggerProvider } = await import("@/lib/logger-context");
const { createAppLogger } = await import("@/lib/logger");

beforeEach(() => {
  calls = [];
});

async function open(instanceId: string) {
  const memory = memoryLocation({ path: reconnectPath({ instanceId, hasAccountPortal: false }), record: true });
  const useMemorySearch = () => memory.hook()[0].replace(/^[^?]*\??/, "");
  const usePath = (): [string, typeof memory.navigate] => {
    const [location, navigate] = memory.hook();
    return [location.replace(/\?.*$/, ""), navigate];
  };
  let page: ReactTestRenderer = create(<div />);
  await act(async () => {
    page = create(
      <Router hook={usePath} searchHook={useMemorySearch}>
        <LoggerProvider logger={createAppLogger([])}>
          <Route path="/auth/onboarding" component={Onboarding} />
        </LoggerProvider>
      </Router>
    );
  });
  return { page, memory };
}

const addressField = (page: ReactTestRenderer) =>
  page.root.find((node) => node.type === "input" && node.props.id === "instance-url");
const submit = (page: ReactTestRenderer) =>
  act(async () => page.root.findByType("form").props.onSubmit({ preventDefault: () => {} }));

test("with two disconnected engines, the one asked for gets the new address and no other is touched", async () => {
  const { page, memory } = await open("newer");
  expect(JSON.stringify(page.toJSON())).toContain("Reconnect Laptop");
  expect(addressField(page).props.value).toBe(newer.url);
  await act(async () => addressField(page).props.onChange({ target: { value: "https://moved.example" } }));
  await submit(page);
  expect(calls).toEqual([
    { name: "instances:update", args: { instanceId: "newer", url: "https://moved.example" } },
    { name: "registration:registerInstance", args: { instanceId: "newer" } },
  ]);
  expect(memory.history.at(-1)).toBe("/");
  await act(async () => page.unmount());
});

test("an unchanged address is only registered again", async () => {
  const { page } = await open("older");
  await submit(page);
  expect(calls).toEqual([{ name: "registration:registerInstance", args: { instanceId: "older" } }]);
  await act(async () => page.unmount());
});
