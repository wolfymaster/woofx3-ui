import { afterEach, beforeEach, expect, test } from "bun:test";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import { act, create } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { createAppLogger } from "@/lib/logger";
import { LoggerProvider } from "@/lib/logger-context";

// The page reads its site key as it loads, so it is imported after the key is set.
const savedSiteKey = process.env.VITE_TURNSTILE_SITE_KEY;
process.env.VITE_TURNSTILE_SITE_KEY = "site-key";
const { default: Register } = await import("./register");
if (savedSiteKey === undefined) {
  delete process.env.VITE_TURNSTILE_SITE_KEY;
} else {
  process.env.VITE_TURNSTILE_SITE_KEY = savedSiteKey;
}

const realWindow = globalThis.window;

beforeEach(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    // The bot check counts as loaded; without a DOM it draws nothing.
    value: { turnstile: {}, location: { search: "", href: "https://app.test/auth/register" } },
  });
});

afterEach(() => {
  Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: realWindow });
});

test("Register self-hosted changes the page and where signing in leads, without a reload", async () => {
  const memory = memoryLocation({ path: "/auth/register" });
  const useMemorySearch = () => memory.hook()[0].replace(/^[^?]*\??/, "");
  const client = new ConvexReactClient("https://convex.test", { skipConvexDeploymentUrlCheck: true });
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  let page = create(<div />);
  await act(async () => {
    page = create(
      <ConvexAuthProvider client={client} storage={storage}>
        <Router hook={memory.hook} searchHook={useMemorySearch}>
          <LoggerProvider logger={createAppLogger([])}>
            <Register />
          </LoggerProvider>
        </Router>
      </ConvexAuthProvider>
    );
  });
  expect(JSON.stringify(page.toJSON())).toContain("Create account");
  expect(JSON.stringify(page.toJSON())).not.toContain('"id":"password"');

  await act(async () => memory.navigate("/auth/register?next=/auth/onboarding?self-hosted=1"));

  const html = JSON.stringify(page.toJSON());
  expect(html).toContain("No plan or trial needed.");
  expect(html).toContain("link-hosted-instead");
  expect(html).toContain('"id":"password"');
  expect(html).toContain(`/auth/login?next=${encodeURIComponent("/auth/onboarding?self-hosted=1")}`);
  await act(async () => page.unmount());
  await client.close();
});
