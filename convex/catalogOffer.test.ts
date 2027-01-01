import { describe, expect, test } from "bun:test";
import { isBuiltInModule } from "@shared/module-key";
import { toWorkflowCatalog } from "../client/src/engine/direct/map/workflows";
import type { Id } from "./_generated/dataModel";
import type { ActionCtx } from "./_generated/server";
import { newBackend } from "./lib/convexTest.testing";
import type { EngineApi } from "./lib/engineInstanceUrl";
import { actionsStep } from "./lib/engineSync/steps/actions";
import { modulesStep } from "./lib/engineSync/steps/modules";
import { triggersStep } from "./lib/engineSync/steps/triggers";
import { applyRegisteredDefinitions } from "./moduleWebhook";

type Backend = ReturnType<typeof newBackend>;
type EngineRow = Record<string, unknown>;

/** What an engine answers its module, trigger and action listings with. */
interface Engine {
  modules: EngineRow[];
  triggers: EngineRow[];
  actions: EngineRow[];
}

const engineModule = (moduleId: string, createdByType: string): EngineRow => ({
  name: moduleId.toUpperCase(),
  version: "1.0.0",
  state: "active",
  createdByType,
  moduleId,
  moduleKey: `${moduleId}:1.0.0:abcdef0`,
  manifest: {},
});

const owned = (moduleId: string, kind: "trigger" | "action", id: string, offer: EngineRow = {}): EngineRow => ({
  id,
  taxonomy: [],
  name: id,
  description: "",
  event: "thing.happened",
  call: "",
  type: "alert",
  configSchema: "[]",
  paramsSchema: "[]",
  allowVariants: false,
  createdByType: "MODULE",
  createdByRef: moduleId,
  projectionKey: `${moduleId}:${kind}:${id}`,
  ...offer,
});

/** An action the engine registers itself, outside any module. */
const native: EngineRow = {
  ...owned("", "action", "native"),
  createdByType: "SYSTEM",
  createdByRef: "woofx3",
  projectionKey: undefined,
};

const modules = [engineModule("core", "SYSTEM"), engineModule("extra", "CLIENT")];

const NEW_ENGINE: Engine = {
  modules,
  triggers: [
    owned("core", "trigger", "followed", { category: "follow.received", icon: "UserPlus", label: "Follow" }),
    owned("core", "trigger", "hidden", { internal: true }),
    owned("extra", "trigger", "shared", { category: "from.a.newer.contract", alsoOutsideApp: true }),
  ],
  actions: [owned("extra", "action", "own", { resourceKind: "core:counter", lookup: true }), native],
};

const OLD_ENGINE: Engine = {
  modules,
  triggers: ["followed", "hidden"]
    .map((id) => owned("core", "trigger", id))
    .concat(owned("extra", "trigger", "shared")),
  actions: [owned("extra", "action", "own"), native],
};

const none = {
  category: undefined,
  resourceKind: undefined,
  internal: undefined,
  lookup: undefined,
  alsoOutsideApp: undefined,
  label: undefined,
};
const TRIGGER_ICON = "Zap";
const ACTION_ICON = "ArrowRight";

const ACTIONS = {
  own: { ...none, icon: ACTION_ICON, builtIn: false },
  native: { ...none, icon: ACTION_ICON, builtIn: true },
};
const FROM_NEW = {
  followed: { ...none, category: "follow.received", label: "Follow", icon: "UserPlus", builtIn: true },
  hidden: { ...none, internal: true, icon: TRIGGER_ICON, builtIn: true },
  shared: { ...none, category: "from.a.newer.contract", alsoOutsideApp: true, icon: TRIGGER_ICON, builtIn: false },
  ...ACTIONS,
  own: { ...ACTIONS.own, resourceKind: "core:counter", lookup: true },
};
const FROM_OLD = {
  followed: { ...none, icon: TRIGGER_ICON, builtIn: true },
  hidden: { ...none, icon: TRIGGER_ICON, builtIn: true },
  shared: { ...none, icon: TRIGGER_ICON, builtIn: false },
  ...ACTIONS,
};

async function seed(t: Backend) {
  return t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name: "Owner" });
    const accountId = await ctx.db.insert("accounts", { name: "Acct", ownerId: userId, createdAt: 1 });
    const instanceId = await ctx.db.insert("instances", {
      accountId,
      name: "Main",
      url: "https://engine.example",
      hosting: "managed",
      createdAt: 1,
    });
    await ctx.db.insert("instanceMembers", { instanceId, userId, role: "owner" });
    return { instanceId, userId };
  });
}

async function sync(t: Backend, instanceId: Id<"instances">, engine: Engine) {
  const ctx = { runMutation: t.mutation.bind(t) } as unknown as ActionCtx;
  const newApi = () =>
    ({
      listEngineModules: async () => engine.modules,
      getTriggers: async () => engine.triggers,
      getActions: async () => engine.actions,
    }) as unknown as EngineApi;
  for (const step of [modulesStep, triggersStep, actionsStep]) {
    await step.run({ ctx, newApi, instanceId } as Parameters<typeof step.run>[0]);
  }
}

interface OfferedRow {
  id: string;
  category?: string;
  resourceKind?: string;
  internal?: boolean;
  lookup?: boolean;
  alsoOutsideApp?: boolean;
  label?: string;
  icon: string;
  builtIn: boolean;
}

/** How each entry of a catalog is offered, by its id. */
function offers(catalog: { triggers: OfferedRow[]; actions: OfferedRow[] } | null) {
  const rows = [...(catalog?.triggers ?? []), ...(catalog?.actions ?? [])];
  return Object.fromEntries(
    rows.map(({ id, category, resourceKind, internal, lookup, alsoOutsideApp, label, icon, builtIn }) => [
      id,
      { category, resourceKind, internal, lookup, alsoOutsideApp, label, icon, builtIn },
    ])
  );
}

async function convexOffers(t: Backend, { instanceId, userId }: Awaited<ReturnType<typeof seed>>) {
  const { api } = await import("./_generated/api");
  return offers(await t.withIdentity({ subject: `${userId}|session` }).query(api.workflowCatalog.get, { instanceId }));
}

function directOffers(engine: Engine) {
  const owners = new Map(
    engine.modules.map((module) => [
      module.moduleId as string,
      { name: module.name as string, builtIn: isBuiltInModule(module as { createdByType: string }) },
    ])
  );
  const catalog = { triggers: engine.triggers, actions: engine.actions, functions: [] };
  return offers(toWorkflowCatalog(catalog as unknown as Parameters<typeof toWorkflowCatalog>[0], owners, "Built-in"));
}

describe("how the catalog's entries are offered", () => {
  test.each([
    ["an engine that sends offers", NEW_ENGINE, FROM_NEW],
    ["an engine older than offers", OLD_ENGINE, FROM_OLD],
  ])("both gateways read %s alike", async (_name, engine, want) => {
    const t = newBackend();
    const seeded = await seed(t);
    await sync(t, seeded.instanceId, engine);
    expect(await convexOffers(t, seeded)).toEqual(want);
    expect(directOffers(engine)).toEqual(want);
  });

  test("an offer a module drops is cleared by the next sync", async () => {
    const t = newBackend();
    const seeded = await seed(t);
    await sync(t, seeded.instanceId, NEW_ENGINE);
    await sync(t, seeded.instanceId, OLD_ENGINE);
    expect(await convexOffers(t, seeded)).toEqual(FROM_OLD);
  });

  test("a registration event stores the same offers a sync does", async () => {
    const t = newBackend();
    const seeded = await seed(t);
    await sync(t, seeded.instanceId, OLD_ENGINE);
    for (const moduleId of ["core", "extra"]) {
      await t.run((ctx) =>
        applyRegisteredDefinitions(ctx, {
          instanceId: seeded.instanceId,
          moduleName: moduleId.toUpperCase(),
          moduleVersion: "1.0.0",
          triggers: NEW_ENGINE.triggers.filter((row) => row.createdByRef === moduleId) as never,
          actions: NEW_ENGINE.actions.filter((row) => row.createdByRef === moduleId) as never,
        })
      );
    }
    expect(await convexOffers(t, seeded)).toEqual(FROM_NEW);
  });
});
