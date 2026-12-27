import { beforeEach, describe, expect, mock, test } from "bun:test";
import { getFunctionName } from "convex/server";
import { renderInScope, TEST_INSTANCE_ID } from "./render-in-scope";

// The Convex hooks are replaced so each call can be checked: the marketplace
// install hook and listing page reach these through the gateway, and must
// send what they sent when they called Convex themselves.

const calls: Array<{ name: string; args: unknown }> = [];
let result: unknown = null;

// Bun runs every test file in one process and a module mock is not undone,
// so the rest of convex/react stays real for the files loaded after this one.
const convexReact = await import("convex/react");

mock.module("convex/react", () => ({
  ...convexReact,
  useAction: (action: Parameters<typeof getFunctionName>[0]) => (args: unknown) => {
    calls.push({ name: getFunctionName(action), args });
    return Promise.resolve(result);
  },
  useMutation: (mutation: Parameters<typeof getFunctionName>[0]) => (args: unknown) => {
    const name = getFunctionName(mutation);
    calls.push({ name, args });
    if (name === "moduleRepository:generateUploadUrl") {
      return Promise.resolve(UPLOAD_URL);
    }
    return Promise.resolve(delivery);
  },
}));

const UPLOAD_URL = "https://storage.test/upload";
let delivery: { delivered: true } | { delivered: false; refusal: string } = { delivered: true };

const { convexModulesGateway } = await import("./modules");

const instanceId = TEST_INSTANCE_ID;

beforeEach(() => {
  calls.length = 0;
  result = null;
  delivery = { delivered: true };
});

describe("modules.useLicensedInstallRequest", () => {
  test("installs the listing with its key and approvals, and passes the engine's answer on", async () => {
    result = { status: "installed", moduleKey: "obs:1.2.0:abcdef1" };
    const install = renderInScope(() => convexModulesGateway.useLicensedInstallRequest());
    const answer = await install({
      listingId: "listing-1",
      licenseKey: "W3X-AAAA",
      approvedPermissions: ["obs.control"],
      approvedLocalEndpoints: ["obs"],
      commandDecisions: [],
    });
    expect(calls).toEqual([
      {
        name: "marketplace:installWithLicense",
        args: {
          instanceId,
          listingId: "listing-1",
          licenseKey: "W3X-AAAA",
          approvedPermissions: ["obs.control"],
          approvedLocalEndpoints: ["obs"],
          commandDecisions: [],
        },
      },
    ]);
    expect(answer).toEqual({ status: "installed", moduleKey: "obs:1.2.0:abcdef1" });
  });

  test("a build asking for more comes back as what it asks for", async () => {
    result = {
      status: "needs_approval",
      name: "OBS",
      version: "2.0.0",
      unapproved: ["x"],
      unapprovedLocalEndpoints: [],
    };
    const install = renderInScope(() => convexModulesGateway.useLicensedInstallRequest());
    const answer = await install({
      listingId: "listing-1",
      licenseKey: "W3X-AAAA",
      approvedPermissions: [],
      approvedLocalEndpoints: [],
    });
    expect(answer).toEqual({ status: "needs_approval", unapproved: ["x"], unapprovedLocalEndpoints: [] });
  });

  test("refuses to install through the account without a key", async () => {
    const install = renderInScope(() => convexModulesGateway.useLicensedInstallRequest());
    const failure = await install({
      listingId: "listing-1",
      licenseKey: null,
      approvedPermissions: [],
      approvedLocalEndpoints: [],
    }).catch((err: Error) => err.message);
    expect(failure).toBe("An install through the account needs the listing's license key");
    expect(calls).toEqual([]);
  });
});

describe("modules.useLicenseKeyRequest", () => {
  test("reads the account's key for the module's listing", async () => {
    result = "W3X-AAAA";
    const read = renderInScope(() => convexModulesGateway.useLicenseKeyRequest());
    expect(await read({ moduleId: "obs", listingId: "obs-v2" })).toBe("W3X-AAAA");
    expect(calls).toEqual([{ name: "marketplaceCatalog:licenseKey", args: { instanceId, listingId: "obs-v2" } }]);
  });
});

describe("modules.useDetailRequest", () => {
  test("asks for the detail of a marketplace id", async () => {
    result = { id: "listing-1", name: "OBS" };
    const getDetail = renderInScope(() => convexModulesGateway.useDetailRequest());
    const detail = await getDetail("listing-1");
    expect(calls).toEqual([{ name: "moduleDetail:getModuleDetail", args: { instanceId, moduleId: "listing-1" } }]);
    expect(detail).toEqual({ id: "listing-1", name: "OBS" } as unknown as typeof detail);
  });

  test("passes an installed module's id through", async () => {
    result = { id: "obs", moduleDbId: "module-row-1" };
    const getDetail = renderInScope(() => convexModulesGateway.useDetailRequest());
    const detail = await getDetail("obs");
    expect(detail.moduleDbId).toBe("module-row-1" as typeof detail.moduleDbId);
  });
});

describe("modules.useStorageUsageRequest", () => {
  test("asks about the scope's instance and maps the usage field by field", async () => {
    result = { usedBytes: 600, limitBytes: 500, over: true, internalNote: "cloud only" };
    const readUsage = renderInScope(() => convexModulesGateway.useStorageUsageRequest());
    const usage = await readUsage();
    expect(calls).toEqual([{ name: "moduleStorage:usage", args: { instanceId } }]);
    expect(usage).toEqual({ usedBytes: 600, limitBytes: 500, over: true });
  });

  test("passes no limit through as null", async () => {
    result = null;
    const readUsage = renderInScope(() => convexModulesGateway.useStorageUsageRequest());
    expect(await readUsage()).toBeNull();
  });
});

describe("modules.useArchiveInstallRequest", () => {
  const archive = new Uint8Array([80, 75, 3, 4]);
  const install = {
    archive,
    moduleKey: "obs:1.2.0:abcdef1",
    name: "OBS",
    description: "Scenes",
    version: "1.2.0",
    tags: ["obs"],
    manifest: { id: "obs" },
  };
  const realFetch = globalThis.fetch;
  const uploads: Array<{ url: string; init: RequestInit | undefined }> = [];

  function answerUploadsWith(response: Response) {
    uploads.length = 0;
    globalThis.fetch = ((url: string, init?: RequestInit) => {
      uploads.push({ url, init });
      return Promise.resolve(response);
    }) as typeof fetch;
  }

  test("stores the archive, then hands its storage key to the engine delivery", async () => {
    answerUploadsWith(Response.json({ storageId: "storage-1" }));
    try {
      const installArchive = renderInScope(() => convexModulesGateway.useArchiveInstallRequest());
      expect(await installArchive(install)).toEqual({ moduleKey: "obs:1.2.0:abcdef1" });
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(uploads.map(({ url, init }) => ({ url, method: init?.method }))).toEqual([
      { url: UPLOAD_URL, method: "POST" },
    ]);
    expect(calls).toEqual([
      { name: "moduleRepository:generateUploadUrl", args: undefined },
      {
        name: "moduleRepository:uploadAndDeliver",
        args: {
          instanceId,
          moduleKey: "obs:1.2.0:abcdef1",
          name: "OBS",
          description: "Scenes",
          version: "1.2.0",
          tags: ["obs"],
          manifest: { id: "obs" },
          archiveKey: "storage-1",
        },
      },
    ]);
  });

  test("a refused upload rejects before anything reaches the engine", async () => {
    answerUploadsWith(new Response("no", { status: 500 }));
    try {
      const installArchive = renderInScope(() => convexModulesGateway.useArchiveInstallRequest());
      await expect(installArchive(install)).rejects.toThrow("Upload failed");
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(calls.map((call) => call.name)).toEqual(["moduleRepository:generateUploadUrl"]);
  });

  test("an archive over the size cap is refused before it is uploaded", async () => {
    answerUploadsWith(Response.json({ storageId: "storage-1" }));
    try {
      const installArchive = renderInScope(() => convexModulesGateway.useArchiveInstallRequest());
      const huge = { byteLength: 100 * 1024 * 1024 * 1024 } as Uint8Array;
      await expect(installArchive({ ...install, archive: huge })).rejects.toThrow("limited to 50 MB");
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(calls).toEqual([]);
    expect(uploads).toEqual([]);
  });

  test("an archive the server refuses surfaces its message", async () => {
    answerUploadsWith(Response.json({ storageId: "storage-1" }));
    delivery = { delivered: false, refusal: "too big" };
    try {
      const installArchive = renderInScope(() => convexModulesGateway.useArchiveInstallRequest());
      await expect(installArchive(install)).rejects.toThrow("too big");
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
