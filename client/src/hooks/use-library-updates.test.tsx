import { afterEach, describe, expect, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { type EngineScope, EngineScopeProvider } from "@/engine/scope";
import type { InstalledModule, LicensedInstall, LicensedInstallOutcome, ModuleDetail, ModuleId } from "@/engine/types";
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

/** Each item's newest version. Null refuses the request; undefined answers it without the marketplace's part. */
const LATEST: Record<string, string | null | undefined> = {
  a: "1.1.0",
  b: "2.0.0",
  c: "1.0.1",
  same: "1.0.0",
  down: null,
  unread: undefined,
};

type Answer = (listingId: string) => Promise<LicensedInstallOutcome>;
const refuse: Answer = async (listingId) => {
  throw new Error(`${listingId} was refused`);
};

const detailOf = async (id: string): Promise<ModuleDetail> => {
  const latestVersion = LATEST[id];
  if (latestVersion === null) {
    throw new Error("unreachable");
  }
  return {
    id,
    name: id,
    description: "",
    version: "1.0.0",
    latestVersion,
    author: "",
    category: "",
    tags: [],
    isInstalled: true,
    triggers: [],
    actions: [],
    functions: [],
    widgets: [],
    workflows: [],
    manifestSettings: [],
    manifestResourceKinds: [],
    permissions: [],
    latestPermissions: id === "b" ? ["chat.send"] : [],
    localEndpoints: [],
    latestLocalEndpoints: [],
  };
};

const mounted = new Set<ReactTestRenderer>();
afterEach(() => {
  for (const renderer of mounted) {
    act(() => renderer.unmount());
  }
  mounted.clear();
});

/** The hook over these installed items, on an engine that answers each install with `answer`. */
async function render(ids: string[], answer: Answer = refuse) {
  const sent: LicensedInstall[] = [];
  const unused = async () => {
    throw new Error("an update never pays");
  };
  const asked: string[] = [];
  const requests = {
    detail: (id: string) => {
      asked.push(id);
      return detailOf(id);
    },
    acquire: async () => ({ status: "licensed" as const, licenseKey: "key" }),
    send: (install: LicensedInstall) => {
      sent.push(install);
      return answer(install.listingId);
    },
  };
  const gateway = {
    modules: { useDetailRequest: () => requests.detail, useLicensedInstallRequest: () => requests.send },
    marketplace: {
      useAcquireForInstallRequest: () => requests.acquire,
      usePurchaseCheckoutRequest: () => unused,
      usePurchaseCheckoutStateRequest: () => unused,
    },
    session: { useOrganizationAccess: () => null },
    requests: { useEvent: () => null },
  } as unknown as EngineGateway;

  const shown: { current: ReturnType<typeof useLibraryUpdates> | null } = { current: null };
  const ignore = () => {};
  const modules = ids.map(installed);
  function Probe() {
    shown.current = useLibraryUpdates(modules, ignore);
    return null;
  }
  const unmount = await act(async () => {
    const renderer = create(
      <EngineGatewayProvider gateway={gateway}>
        <EngineScopeProvider scope={SCOPE}>
          <Probe />
        </EngineScopeProvider>
      </EngineGatewayProvider>
    );
    mounted.add(renderer);
    return () => {
      mounted.delete(renderer);
      renderer.unmount();
    };
  });
  const latest = () => {
    if (shown.current === null) {
      throw new Error("the hook was never drawn");
    }
    return shown.current;
  };
  return {
    latest,
    unmount,
    asked,
    sentIds: () => sent.map(({ listingId }) => listingId),
    sent,
    statuses: () => latest().queue.map(({ listingId, status }) => `${listingId} ${status}`),
    named: (id: string): AvailableUpdate => {
      const update = latest().updates.find(({ listingId }) => listingId === id);
      if (!update) {
        throw new Error(`${id} has no update`);
      }
      return update;
    },
  };
}

describe("useLibraryUpdates", () => {
  test("lists only what has a newer version and counts what could not be checked", async () => {
    const { latest } = await render(["a", "b", "same", "down", "unread"]);
    expect(latest().updates.map(({ listingId, latestVersion }) => [listingId, latestVersion])).toEqual([
      ["a", "1.1.0"],
      ["b", "2.0.0"],
    ]);
    expect(latest().unchecked).toBe(2);
  });

  test("only an update that wants something new has access to approve", async () => {
    const { named } = await render(["a", "b"]);
    expect(newAccess(named("a"))).toBeNull();
    expect(newAccess(named("b"))?.toApprove).toEqual(["chat.send"]);
  });

  test("goes on after a failure, and sends what was approved without asking again", async () => {
    const { latest, asked, sent, sentIds, statuses } = await render(["a", "b", "c"]);
    asked.length = 0;
    await act(async () => latest().updateAll(latest().updates));
    expect(sentIds()).toEqual(["a", "b", "c"]);
    expect(sent[1].approvedPermissions).toEqual(["chat.send"]);
    expect(statuses()).toEqual(["a failed", "b failed", "c failed"]);
    expect(latest().running).toBe(false);
    // Each is looked up afresh, for what its newest version asks for.
    expect(asked).toEqual(["a", "b", "c"]);
    expect(latest().updates).toHaveLength(3);
  });

  test("asks when the engine finds more to approve, and goes on when that is refused", async () => {
    const { latest, statuses } = await render(["a", "c"], async (listingId) => {
      if (listingId === "a") {
        return { status: "needs_approval", unapproved: ["chat.send"], unapprovedLocalEndpoints: [] };
      }
      throw new Error("refused");
    });
    await act(async () => latest().updateAll(latest().updates));
    expect(latest().approvalDialogProps).toMatchObject({ open: true, moduleName: "A", permissions: ["chat.send"] });
    expect(statuses()).toEqual(["a updating", "c waiting"]);
    await act(async () => latest().approvalDialogProps.onCancel());
    expect(statuses()).toEqual(["a skipped", "c failed"]);
    expect(latest().running).toBe(false);
  });

  test("leaves out an item the streamer unticked", async () => {
    const { latest, named, sentIds } = await render(["a", "b"]);
    await act(async () => latest().updateAll([named("a")]));
    expect(sentIds()).toEqual(["a"]);
  });

  test("starts nothing more once the page is left", async () => {
    const answers: ((error: Error) => void)[] = [];
    const { latest, unmount, sentIds, statuses } = await render(
      ["a", "c"],
      () => new Promise((_, reject) => answers.push(reject))
    );
    await act(async () => latest().updateAll(latest().updates));
    expect(statuses()).toEqual(["a updating", "c waiting"]);
    await act(async () => unmount());
    await act(async () => answers[0](new Error("late")));
    expect(sentIds()).toEqual(["a"]);
  });
});
