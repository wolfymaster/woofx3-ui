import { afterEach, describe, expect, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { type EngineScope, EngineScopeProvider } from "@/engine/scope";
import type { InstalledModule, LicensedInstall, ModuleDetail, ModuleId } from "@/engine/types";
import { type AvailableUpdate, newAccess, useLibraryUpdates } from "@/hooks/use-library-updates";

const SCOPE = { instanceId: "instance-1" } as unknown as EngineScope;

const installed = (id: string): InstalledModule => ({
  id: id as ModuleId,
  name: id.toUpperCase(),
  description: "",
  version: "1.0.0",
  tags: [],
  status: "installed",
  provenance: "marketplace",
  moduleKey: `${id}:1.0.0:abc`,
  marketplaceListingId: id,
  manifest: null,
});

/** What the marketplace answers for each item: its newest version, or nothing when it cannot be reached. */
const LATEST: Record<string, string | null> = { a: "1.1.0", b: "2.0.0", c: "1.0.1", same: "1.0.0", down: null };

let sent: LicensedInstall[] = [];
/** What sending an install answers: accepted under a key the engine has already refused, or nothing yet. */
let answerFor: (listingId: string) => Promise<{ status: "installed"; moduleKey: string }>;

const requestDetail = async (id: string) => {
  const latestVersion = LATEST[id];
  if (latestVersion === null) {
    throw new Error("unreachable");
  }
  return {
    latestVersion,
    permissions: [],
    latestPermissions: id === "b" ? ["chat.send"] : [],
    localEndpoints: [],
    latestLocalEndpoints: [],
  } as unknown as ModuleDetail;
};
const acquire = async () => ({ status: "licensed", licenseKey: "key" });
const send = (install: LicensedInstall) => {
  sent.push(install);
  return answerFor(install.listingId);
};
const gateway = {
  modules: { useDetailRequest: () => requestDetail, useLicensedInstallRequest: () => send },
  marketplace: {
    useAcquireForInstallRequest: () => acquire,
    usePurchaseCheckoutRequest: () => acquire,
    usePurchaseCheckoutStateRequest: () => acquire,
  },
  session: { useOrganizationAccess: () => ({ manageBilling: true }) },
  requests: { useEvent: () => null },
} as unknown as EngineGateway;

let latest: ReturnType<typeof useLibraryUpdates>;
const ignore = () => {};
function Probe({ modules }: { modules: InstalledModule[] }) {
  latest = useLibraryUpdates(modules, ignore);
  return null;
}

let mounted: ReactTestRenderer | null = null;
async function render(...ids: string[]) {
  const modules = ids.map(installed);
  await act(async () => {
    mounted = create(
      <EngineGatewayProvider gateway={gateway}>
        <EngineScopeProvider scope={SCOPE}>
          <Probe modules={modules} />
        </EngineScopeProvider>
      </EngineGatewayProvider>
    );
  });
}

afterEach(() => {
  act(() => mounted?.unmount());
  mounted = null;
  sent = [];
});

const statuses = () => latest.queue.map(({ listingId, status }) => `${listingId} ${status}`);
const named = (listingId: string) => latest.updates.find((update) => update.listingId === listingId) as AvailableUpdate;

describe("useLibraryUpdates", () => {
  test("lists only what has a newer version and counts what could not be checked", async () => {
    await render("a", "b", "same", "down");
    expect(latest.updates.map(({ listingId, latestVersion }) => [listingId, latestVersion])).toEqual([
      ["a", "1.1.0"],
      ["b", "2.0.0"],
    ]);
    expect(latest.unchecked).toBe(1);
  });

  test("only an update that wants something new has access to approve", async () => {
    await render("a", "b");
    expect(newAccess(named("a"))).toBeNull();
    expect(newAccess(named("b"))?.toApprove).toEqual(["chat.send"]);
  });

  test("goes on after a failure, and sends what was approved without asking again", async () => {
    answerFor = async (listingId) => {
      throw new Error(`${listingId} was refused`);
    };
    await render("a", "b", "c");
    await act(async () => latest.updateAll(latest.updates));
    expect(sent.map(({ listingId }) => listingId)).toEqual(["a", "b", "c"]);
    expect(sent[1].approvedPermissions).toEqual(["chat.send"]);
    expect(statuses()).toEqual(["a failed", "b failed", "c failed"]);
    expect(latest.running).toBe(false);
  });

  test("leaves out an item the streamer unticked", async () => {
    answerFor = async () => {
      throw new Error("refused");
    };
    await render("a", "b");
    await act(async () => latest.updateAll([named("a")]));
    expect(sent.map(({ listingId }) => listingId)).toEqual(["a"]);
  });

  test("starts nothing more once the page is left", async () => {
    let refuse: (error: Error) => void = ignore;
    answerFor = () =>
      new Promise((_, reject) => {
        refuse = reject;
      });
    await render("a", "c");
    await act(async () => latest.updateAll(latest.updates));
    expect(statuses()).toEqual(["a updating", "c waiting"]);
    await act(async () => mounted?.unmount());
    await act(async () => refuse(new Error("late")));
    expect(sent.map(({ listingId }) => listingId)).toEqual(["a"]);
  });
});
