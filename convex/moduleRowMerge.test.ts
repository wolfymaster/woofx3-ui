import { describe, expect, test } from "bun:test";
import { EngineEventType } from "@woofx3/api/webhooks";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { newBackend } from "./lib/convexTest.testing";
import { REPOINTED_TABLES } from "./lib/moduleRowMerge";

const TOKEN_HASH = "a".repeat(64);
const NOW = "2026-12-29T16:36:53.000Z";
const OLD_KEY = "spotify:0.4.7:aaaaaaa";
const NEW_KEY = "spotify:0.5.0:bbbbbbb";

type Backend = ReturnType<typeof newBackend>;
type Status = "pending" | "installed" | "failed";

async function seedInstance(t: Backend) {
  return t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name: "Owner" });
    const accountId = await ctx.db.insert("accounts", { name: "Acct", ownerId: userId, createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", {
      accountId,
      name: "Main",
      url: "https://engine.example",
      hosting: "managed",
      createdAt: 1,
      eventsTokenHash: TOKEN_HASH,
    });
    return { instanceId };
  });
}

function asset(moduleId: Id<"moduleRepository">, manifestId: string, repositoryKey: string) {
  return {
    moduleId,
    engineAssetId: `${repositoryKey}-id`,
    canonicalId: `spotify:asset:${manifestId}`,
    projectionKey: `spotify:asset:${manifestId}`,
    manifestId,
    name: manifestId,
    repositoryKey,
    manifestPath: `assets/${manifestId}`,
    createdByType: "MODULE",
    createdByRef: "spotify",
  };
}

async function insertModule(t: Backend, instanceId: Id<"instances">, moduleKey: string, status: Status) {
  const version = moduleKey.split(":")[1];
  return t.run(async (ctx) => {
    const archiveKey = await ctx.storage.store(new Blob([moduleKey]));
    const moduleId = await ctx.db.insert("moduleRepository", {
      instanceId,
      moduleKey,
      name: "Spotify",
      description: "",
      version,
      tags: [],
      manifest: { id: "spotify", version },
      archiveKey,
      status,
    });
    return { moduleId, archiveKey };
  });
}

/** One row in every table that points at a module. */
async function insertOwnedRows(t: Backend, instanceId: Id<"instances">, moduleId: Id<"moduleRepository">) {
  await t.run(async (ctx) => {
    const definition = { name: "n", description: "", category: "c", color: "", icon: "", moduleId };
    await ctx.db.insert("triggerDefinitions", { ...definition, slug: "spotify:trigger:t" });
    await ctx.db.insert("actionDefinitions", { ...definition, slug: "spotify:action:a" });
    await ctx.db.insert("moduleWidgets", {
      moduleId,
      widgetId: "spotify:widget:w",
      name: "w",
      directory: "w",
      alertTypes: [],
      settings: [],
      createdAt: 1,
    });
    await ctx.db.insert("moduleFunctions", {
      moduleId,
      engineFunctionId: "fn-1",
      moduleName: "Spotify",
      functionName: "f",
      qualifiedName: "spotify:function:f",
      fileName: "f.js",
      entryPoint: "main",
      runtime: "js",
    });
    await ctx.db.insert("moduleResourceInstances", {
      instanceId,
      moduleId,
      engineInstanceId: "ri-1",
      resourceInstanceId: "queue",
      moduleName: "spotify",
      kind: "queue",
      displayName: "Queue",
      canonicalId: "spotify:queue:queue",
    });
    await ctx.db.insert("moduleAssets", asset(moduleId, "logo", "old-logo"));
    await ctx.db.insert("moduleAssets", asset(moduleId, "sound", "old-sound"));
  });
}

async function applyInstalled(t: Backend, instanceId: Id<"instances">, moduleKey: string) {
  const data = {
    type: EngineEventType.MODULE_INSTALLED,
    moduleKey,
    moduleName: "Spotify",
    version: moduleKey.split(":")[1],
  };
  const envelope = { specversion: "1.0", id: moduleKey, source: "engine", type: data.type, time: NOW, data };
  const [result] = await t.mutation(internal.engineEvents.applyBatch, {
    events: [{ queueId: "1", instanceId, tokenHash: TOKEN_HASH, envelopeJson: JSON.stringify(envelope) }],
  });
  expect(result.outcome).toBe("applied");
}

function snapshot(moduleKey: string, name = "Spotify") {
  const [moduleId, version] = moduleKey.split(":");
  return {
    name,
    version,
    moduleId,
    moduleKey,
    builtIn: false,
    manifest: {},
    description: "",
    author: "",
    category: "",
    tags: [],
  };
}

function moduleRows(t: Backend) {
  return t.run((ctx) => ctx.db.query("moduleRepository").collect());
}

async function expectOwnedBy(t: Backend, moduleId: Id<"moduleRepository">) {
  const owners = await t.run(async (ctx) => {
    const found: Record<string, unknown[]> = {};
    for (const table of REPOINTED_TABLES) {
      found[table] = (await ctx.db.query(table).collect()).map((row) => row.moduleId);
    }
    return found;
  });
  expect(owners).toEqual(Object.fromEntries(REPOINTED_TABLES.map((table) => [table, [moduleId]])));
}

describe("an uploaded upgrade", () => {
  test("leaves one row, holding the upload and everything the replaced version owned", async () => {
    const t = newBackend();
    const { instanceId } = await seedInstance(t);
    const old = await insertModule(t, instanceId, OLD_KEY, "installed");
    await insertOwnedRows(t, instanceId, old.moduleId);

    // The row uploadAndDeliver records before the engine answers.
    const upload = await insertModule(t, instanceId, NEW_KEY, "pending");
    // The engine registers the new version's assets before it reports the install.
    await t.run((ctx) => ctx.db.insert("moduleAssets", asset(upload.moduleId, "logo", "new-logo")));

    await applyInstalled(t, instanceId, NEW_KEY);

    const rows = await moduleRows(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      moduleKey: NEW_KEY,
      version: "0.5.0",
      status: "installed",
      manifest: { id: "spotify", version: "0.5.0" },
      archiveKey: upload.archiveKey,
    });
    await expectOwnedBy(t, rows[0]._id);

    const { assets, oldArchive, newArchive } = await t.run(async (ctx) => ({
      assets: await ctx.db.query("moduleAssets").collect(),
      oldArchive: await ctx.db.system.get(old.archiveKey),
      newArchive: await ctx.db.system.get(upload.archiveKey),
    }));
    expect(assets.map((a) => [a.moduleId, a.repositoryKey]).sort()).toEqual([
      [rows[0]._id, "new-logo"],
      [rows[0]._id, "old-sound"],
    ]);
    expect(oldArchive).toBeNull();
    expect(newArchive).not.toBeNull();
  });

  test("clears an earlier failed attempt but not an upload still in flight, another module or another instance", async () => {
    const t = newBackend();
    const { instanceId } = await seedInstance(t);
    const other = await seedInstance(t);
    await insertModule(t, instanceId, "spotify:0.4.9:ccccccc", "failed");
    await insertModule(t, instanceId, NEW_KEY, "pending");
    const inFlight = await insertModule(t, instanceId, "spotify:0.6.0:ddddddd", "pending");
    const otherModule = await insertModule(t, instanceId, "spotify_extra:1.0.0:eeeeeee", "installed");
    const otherInstance = await insertModule(t, other.instanceId, OLD_KEY, "installed");

    await applyInstalled(t, instanceId, NEW_KEY);

    const rows = await moduleRows(t);
    expect(rows.map((row) => row.moduleKey).sort()).toEqual(
      [OLD_KEY, NEW_KEY, "spotify:0.6.0:ddddddd", "spotify_extra:1.0.0:eeeeeee"].sort()
    );
    const ids = rows.map((row) => row._id);
    expect(ids).toContain(inFlight.moduleId);
    expect(ids).toContain(otherModule.moduleId);
    expect(ids).toContain(otherInstance.moduleId);
  });
});

describe("reconcileModules", () => {
  test("folds a replaced version's leftover row into the installed one", async () => {
    const t = newBackend();
    const { instanceId } = await seedInstance(t);
    const old = await insertModule(t, instanceId, OLD_KEY, "installed");
    await insertOwnedRows(t, instanceId, old.moduleId);
    const current = await insertModule(t, instanceId, NEW_KEY, "installed");

    await t.mutation(internal.engineSyncInternal.reconcileModules, { instanceId, snapshots: [snapshot(NEW_KEY)] });

    const rows = await moduleRows(t);
    expect(rows.map((row) => row._id)).toEqual([current.moduleId]);
    await expectOwnedBy(t, current.moduleId);
  });

  test("keeps a failed or in-flight upload beside the version still installed", async () => {
    const t = newBackend();
    const { instanceId } = await seedInstance(t);
    await insertModule(t, instanceId, OLD_KEY, "installed");
    await insertModule(t, instanceId, NEW_KEY, "failed");
    await insertModule(t, instanceId, "spotify:0.6.0:ddddddd", "pending");

    await t.mutation(internal.engineSyncInternal.reconcileModules, { instanceId, snapshots: [snapshot(OLD_KEY)] });

    expect((await moduleRows(t)).map((row) => row.status)).toEqual(["installed", "failed", "pending"]);
  });

  test("keeps both rows when the engine reports both", async () => {
    const t = newBackend();
    const { instanceId } = await seedInstance(t);
    await insertModule(t, instanceId, OLD_KEY, "installed");
    await insertModule(t, instanceId, NEW_KEY, "installed");

    await t.mutation(internal.engineSyncInternal.reconcileModules, {
      instanceId,
      snapshots: [snapshot(OLD_KEY), snapshot(NEW_KEY, "Spotify Next")],
    });

    expect((await moduleRows(t)).map((row) => row.moduleKey)).toEqual([OLD_KEY, NEW_KEY]);
  });
});
