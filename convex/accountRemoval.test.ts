import { afterAll, describe, expect, test } from "bun:test";
import type { GenericValidator } from "convex/values";
import { internal } from "./_generated/api";
import type { Id, TableNames } from "./_generated/dataModel";
import { ACCESS_ENTRIES, ACCOUNT_ENTRIES, INSTANCE_ENTRIES, NOT_SWEPT, type SweepEntry } from "./lib/accountRemoval";
import { finishScheduledChain, newBackend, settleBackends } from "./lib/convexTest.testing";
import schema from "./schema";

afterAll(settleBackends);

type Backend = ReturnType<typeof newBackend>;
type Seeded = { table: TableNames; id: string }[];

const OPERATOR = { caller: "backoffice", actor: "ops@example.com", reason: "customer asked" };
const STAMP = "2026-11-01T00:00:00Z";

/** One organization with two engines and a row in each kind of table the removal must reach. */
async function seedOrg(
  t: Backend,
  label: string
): Promise<{ accountId: Id<"accounts">; ownerId: Id<"users">; memberId: Id<"users">; rows: Seeded }> {
  return t.run(async (ctx) => {
    const rows: Seeded = [];
    const add = <T extends TableNames>(table: T, id: Id<T>) => {
      rows.push({ table, id });
      return id;
    };
    const ownerId = await ctx.db.insert("users", { name: `${label} owner`, email: `${label}-owner@example.com` });
    const memberId = await ctx.db.insert("users", { name: `${label} member`, email: `${label}-member@example.com` });
    const accountId = add("accounts", await ctx.db.insert("accounts", { name: label, ownerId, createdAt: 1 }));
    add(
      "accountMembers",
      await ctx.db.insert("accountMembers", { accountId, userId: ownerId, role: "owner", createdAt: 1 })
    );
    add(
      "accountMembers",
      await ctx.db.insert("accountMembers", { accountId, userId: memberId, role: "member", createdAt: 1 })
    );
    add(
      "orgBilling",
      await ctx.db.insert("orgBilling", {
        accountId,
        version: 1,
        tier: "pro",
        addOns: [],
        standing: "active",
        reason: null,
        trialEndsAt: null,
        graceEndsAt: null,
        periodEnd: null,
        interval: null,
        exemptUntil: null,
        spinDownAt: null,
        hasProviderSubscription: false,
        discount: null,
        overrides: { addFeatures: [], removeFeatures: [], limits: [] },
        updatedAt: 1,
      })
    );
    for (const engineName of ["main", "second"]) {
      const instanceId = add(
        "instances",
        await ctx.db.insert("instances", {
          accountId,
          name: engineName,
          url: "https://engine.example.com",
          clientId: "c",
          clientSecret: "s",
          webhookSecret: `${label}-${engineName}-hook`,
          eventsTokenHash: "h",
          hosting: "managed",
          createdAt: 1,
        })
      );
      add(
        "invitations",
        await ctx.db.insert("invitations", {
          accountId,
          email: `${label}-${engineName}@example.com`,
          role: "member",
          instanceId,
          engineRole: "member",
          token: `${label}-${engineName}`,
          invitedByUserId: ownerId,
          status: "pending",
          expiresAt: 9,
          createdAt: 1,
        })
      );
      add("instanceMembers", await ctx.db.insert("instanceMembers", { instanceId, userId: ownerId, role: "owner" }));
      add("instanceMembers", await ctx.db.insert("instanceMembers", { instanceId, userId: memberId, role: "member" }));
      add(
        "engineProvisioning",
        await ctx.db.insert("engineProvisioning", {
          instanceId,
          accountId,
          requestedBy: ownerId,
          maintenanceEngineId: `${label}-${engineName}`,
          slug: `${label}-${engineName}`,
          status: "registered",
          steps: [{ key: "boot", label: "Boot", status: "succeeded" }],
          registrationToken: "r",
          updatedAt: 1,
          createdAt: 1,
        })
      );
      add("engineHeldSlugs", await ctx.db.insert("engineHeldSlugs", { slug: `${label}-${engineName}`, instanceId }));
      add(
        "platformLinks",
        await ctx.db.insert("platformLinks", {
          instanceId,
          platform: "twitch",
          platformUserId: "1",
          platformUsername: "x",
          channelId: "1",
          sealedAccessToken: "a",
          sealedRefreshToken: "r",
          expiresAt: 1,
          scopes: [],
        })
      );
      add(
        "instanceLiveState",
        await ctx.db.insert("instanceLiveState", {
          instanceId,
          isLive: false,
          lastUpdateSource: "poll",
          lastUpdatedAt: 1,
        })
      );
      add(
        "engineAlerts",
        await ctx.db.insert("engineAlerts", { instanceId, engineAlertId: "a1", status: "completed", createdAt: 1 })
      );
      add(
        "workflowRuns",
        await ctx.db.insert("workflowRuns", {
          instanceId,
          engineRunId: `${label}-${engineName}-run`,
          workflowId: "wf",
          status: "completed",
          engineCreatedAt: STAMP,
          engineUpdatedAt: STAMP,
          createdAt: 1,
        })
      );
      add(
        "workflowRunSteps",
        await ctx.db.insert("workflowRunSteps", {
          instanceId,
          engineStepId: "s",
          runId: `${label}-${engineName}-run`,
          taskId: "t",
          status: "completed",
          attempt: 1,
          stepIndex: 0,
          engineCreatedAt: STAMP,
          engineUpdatedAt: STAMP,
          createdAt: 1,
        })
      );
      const sceneId = add(
        "scenes",
        await ctx.db.insert("scenes", { instanceId, name: "Scene", createdAt: 1, updatedAt: 1 })
      );
      add(
        "sceneSlots",
        await ctx.db.insert("sceneSlots", {
          sceneId,
          name: "slot",
          positionX: 0,
          positionY: 0,
          width: 1,
          height: 1,
          queueMode: "stack",
          createdAt: 1,
        })
      );
      const archive = await ctx.storage.store(new Blob([`${label}-${engineName}`]));
      const moduleId = add(
        "moduleRepository",
        await ctx.db.insert("moduleRepository", {
          instanceId,
          name: "mod",
          description: "d",
          version: "1",
          tags: [],
          archiveKey: archive,
        })
      );
      add(
        "moduleAssets",
        await ctx.db.insert("moduleAssets", {
          moduleId,
          engineAssetId: "e",
          canonicalId: "c",
          projectionKey: "p",
          manifestId: "m",
          name: "n",
          repositoryKey: "k",
          manifestPath: "p",
          createdByType: "MODULE",
          createdByRef: "mod",
        })
      );
    }
    await ctx.db.insert("referrals", {
      referredUserId: ownerId,
      referredAccountId: accountId,
      referrerUserId: memberId,
      code: label,
      rewardCents: 1,
      capturedAt: 1,
      status: "org_created",
    });
    return { accountId, ownerId, memberId, rows };
  });
}

const begin = (t: Backend, accountId: string) => t.mutation(internal.accountRemoval.begin, { accountId, ...OPERATOR });

async function surviving(t: Backend, rows: Seeded): Promise<Seeded> {
  return t.run(async (ctx) => {
    const found: Seeded = [];
    for (const row of rows) {
      if ((await ctx.db.get(row.id as Id<TableNames>)) !== null) {
        found.push(row);
      }
    }
    return found;
  });
}

describe("removing an organization", () => {
  test("deletes everything of the removed organization and none of the other's", async () => {
    const t = newBackend();
    const gone = await seedOrg(t, "gone");
    const kept = await seedOrg(t, "kept");
    const files = await t.run((ctx) => ctx.db.system.query("_storage").collect());
    expect(files).toHaveLength(4);
    await t.run(async (ctx) => {
      await ctx.db.insert("userSettings", {
        updatedAt: 1,
        userId: gone.memberId,
        defaultInstanceId: (await ctx.db.query("instances").first())?._id,
      });
      await ctx.db.insert("featureFlags", {
        key: "scenes.flag",
        description: "d",
        owner: "o",
        removeBy: "2026-12-31",
        state: "rules",
        updatedAt: 1,
        updatedBy: "x",
        rules: { accounts: [gone.accountId, kept.accountId], users: [gone.ownerId] },
      });
    });

    expect(await begin(t, gone.accountId)).toEqual({ removed: true });
    await finishScheduledChain(t);

    expect(await surviving(t, gone.rows)).toEqual([]);
    expect(await surviving(t, kept.rows)).toEqual(kept.rows);
    const after = await t.run(async (ctx) => ({
      users: (await ctx.db.query("users").collect()).map((user) => user._id).sort(),
      files: (await ctx.db.system.query("_storage").collect()).length,
      settings: (await ctx.db.query("userSettings").collect()).map((row) => row.defaultInstanceId ?? null),
      referrals: await ctx.db.query("referrals").collect(),
      flag: (await ctx.db.query("featureFlags").first())?.rules,
      audit: (await ctx.db.query("opsAuditLog").collect()).map((row) => [
        row.action,
        row.result,
        row.actor,
        row.reason,
      ]),
    }));
    expect(after.users).toEqual([gone.ownerId, gone.memberId, kept.ownerId, kept.memberId].sort());
    expect(after.files).toBe(2);
    expect(after.referrals.map((row) => row.referredAccountId ?? null).sort()).toEqual([kept.accountId, null].sort());
    expect(after.settings).toEqual([null]);
    expect(after.flag).toEqual({ accounts: [kept.accountId], users: [gone.ownerId] });
    expect(after.audit).toEqual([["accounts.remove", "ok", "ops@example.com", "customer asked"]]);
  });

  test("a repeat succeeds with removed false and is audited", async () => {
    const t = newBackend();
    const org = await seedOrg(t, "once");
    await begin(t, org.accountId);
    await finishScheduledChain(t);
    expect(await begin(t, org.accountId)).toEqual({ removed: false });
    expect(await begin(t, "not-an-id")).toEqual({ removed: false });
    const audit = await t.run(async (ctx) => (await ctx.db.query("opsAuditLog").collect()).map((row) => row.result));
    expect(audit).toEqual(["ok", "absent", "absent"]);
  });

  test("finishes over many passes, resumes after a repeat, and leaves nothing behind", async () => {
    const t = newBackend();
    const org = await seedOrg(t, "big");
    const instanceId = (await t.run((ctx) => ctx.db.query("instances").first()))?._id;
    expect(instanceId).toBeDefined();
    await t.run(async (ctx) => {
      for (let n = 0; n < 250; n++) {
        await ctx.db.insert("engineAlerts", {
          instanceId: instanceId as Id<"instances">,
          engineAlertId: `n${n}`,
          status: "completed",
          createdAt: 1,
        });
      }
    });
    expect(await begin(t, org.accountId)).toEqual({ removed: true });
    expect(await t.run((ctx) => ctx.db.get(org.accountId))).not.toBeNull();
    expect(await begin(t, org.accountId)).toEqual({ removed: true });
    await finishScheduledChain(t);
    const left = await t.run(async (ctx) => ({
      alerts: (await ctx.db.query("engineAlerts").collect()).length,
      account: await ctx.db.get(org.accountId),
    }));
    expect(left).toEqual({ alerts: 0, account: null });
  }, 30_000);

  test("takes access away at once, before the sweep ends", async () => {
    const t = newBackend();
    const org = await seedOrg(t, "cut");
    const instanceId = (await t.run((ctx) => ctx.db.query("instances").first()))?._id as Id<"instances">;
    await t.run(async (ctx) => {
      for (let n = 0; n < 250; n++) {
        await ctx.db.insert("engineAlerts", { instanceId, engineAlertId: `n${n}`, status: "completed", createdAt: 1 });
      }
    });
    const asOwner = t.withIdentity({ subject: `${org.ownerId}|session` });
    const asMember = t.withIdentity({ subject: `${org.memberId}|session` });
    expect(await asOwner.query(internal.organizations.mine as never, {} as never)).not.toEqual([]);

    await begin(t, org.accountId);

    expect(await t.run((ctx) => ctx.db.get(org.accountId))).toMatchObject({ removingAt: expect.any(Number) });
    expect(await asOwner.query(internal.organizations.mine as never, {} as never)).toEqual([]);
    expect(await asMember.query(internal.organizations.mine as never, {} as never)).toEqual([]);
    const engine = await t.run((ctx) => ctx.db.get(instanceId));
    expect(engine?.webhookSecret).toBeUndefined();
    expect(engine?.clientSecret).toBeUndefined();
  }, 30_000);
});

function idTables(validator: GenericValidator): string[] {
  const v = validator as unknown as {
    kind: string;
    tableName?: string;
    fields?: Record<string, GenericValidator>;
    members?: GenericValidator[];
    element?: GenericValidator;
    value?: GenericValidator;
  };
  if (v.kind === "id") {
    return [v.tableName ?? ""];
  }
  return [
    ...Object.values(v.fields ?? {}).flatMap(idTables),
    ...(v.members ?? []).flatMap(idTables),
    ...(v.element ? idTables(v.element) : []),
    ...(v.value ? idTables(v.value) : []),
  ];
}

const ENTRIES: readonly SweepEntry[] = [...ACCESS_ENTRIES, ...INSTANCE_ENTRIES, ...ACCOUNT_ENTRIES];

describe("the removal registry", () => {
  const handled = new Set<string>(
    ENTRIES.flatMap((entry) => [
      entry.table,
      ...(entry.children ?? []).map((child) => child.table),
      ...(entry.alsoDeletes ?? []),
    ])
  );
  const tables = schema.tables as unknown as Record<
    string,
    {
      validator: GenericValidator & { fields?: Record<string, GenericValidator> };
      indexes: { indexDescriptor: string; fields: string[] }[];
    }
  >;

  test("covers every table that references an account, an engine or a table it deletes from", () => {
    const owners = new Set<string>(["accounts", "instances", ...handled]);
    const unhandled: string[] = [];
    for (const [name, table] of Object.entries(tables)) {
      if (handled.has(name) || name in NOT_SWEPT) {
        continue;
      }
      const fields = Object.entries(table.validator.fields ?? {});
      const referencesOwner = fields.some(
        ([field, validator]) =>
          idTables(validator).some((target) => owners.has(target)) ||
          (["accountId", "instanceId", "maintenanceEngineId"].includes(field) && idTables(validator).length === 0)
      );
      if (referencesOwner) {
        unhandled.push(name);
      }
    }
    expect(unhandled, "add each to the registry in lib/accountRemoval.ts, or to NOT_SWEPT with the reason").toEqual([]);
  });

  test("never lists a table that is not in the schema, as handled and not swept at once, or a user's own data", () => {
    for (const name of [...handled, ...Object.keys(NOT_SWEPT)]) {
      expect(tables[name], name).toBeDefined();
    }
    expect([...handled].filter((name) => name in NOT_SWEPT)).toEqual([]);
    const people = [
      "users",
      "authAccounts",
      "authSessions",
      "authRefreshTokens",
      "authVerificationCodes",
      "authVerifiers",
    ];
    expect([...handled].filter((name) => people.includes(name))).toEqual([]);
  });

  test("reads each table through an index that starts with the fields it names", () => {
    for (const entry of ENTRIES) {
      const index = tables[entry.table]?.indexes.find((candidate) => candidate.indexDescriptor === entry.index);
      expect(index, `${entry.table}.${entry.index}`).toBeDefined();
      const fields = entry.prefix("x").map(([field]) => field);
      expect(index?.fields.slice(0, fields.length), `${entry.table}.${entry.index}`).toEqual(fields);
    }
    for (const entry of ENTRIES) {
      for (const child of entry.children ?? []) {
        const index = tables[child.table]?.indexes.find((candidate) => candidate.indexDescriptor === child.index);
        expect(index?.fields[0], `${child.table}.${child.index}`).toBe(child.field);
      }
    }
  });
});
