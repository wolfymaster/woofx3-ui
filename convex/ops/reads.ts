import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { internalQuery, type QueryCtx } from "../_generated/server";
import { accountEntitlements } from "../lib/entitlementAccess";
import {
  type AccountDetailDto,
  type AccountSummaryDto,
  type AuditEntryDto,
  type AwakeHoursDto,
  accountSummaryDto,
  auditEntryDto,
  type EngineDetailDto,
  type EngineEventPathDto,
  type EngineTwitchLinksDto,
  type InstanceDto,
  type InstanceHealthDto,
  type InvitationDto,
  instanceDto,
  invitationDto,
  type ModuleStorageLimitDto,
  type ProvisioningDto,
  planSummaryDto,
  provisioningDto,
  type UserDetailDto,
  type UserDto,
  type UserRefDto,
  userDto,
  userRefDto,
} from "../lib/ops/dto";
import { awakeHoursDto } from "./awakeHours";
import { hostedStorageLimitsDto } from "./storageLimits";

/**
 * The ops API's reads. Only ops/http.ts calls these, after it has
 * authenticated the backoffice; each returns DTOs from lib/ops/dto.ts.
 * Ids arrive as strings from a URL, so each is normalized before use and an
 * unknown id answers null.
 */

const PAGE_SIZE = 25;
const MEMBER_CAP = 500;
/** An instance has one Twitch link today; the cap bounds the read if that ever grows. */
const TWITCH_LINK_CAP = 20;

export interface Page<T> {
  page: T[];
  /** Pass back to get the next page; null when there is none. */
  cursor: string | null;
}

const cursorArg = v.union(v.string(), v.null());

/**
 * Users, newest first; or the users matching `q`: an email address exactly,
 * a Twitch user id exactly, or else words of the user's name. Sign-in keeps
 * a Twitch user's display name and id, not their login.
 */
export const searchUsers = internalQuery({
  args: { q: v.optional(v.string()), cursor: cursorArg },
  handler: async (ctx, { q, cursor }): Promise<Page<UserDto>> => {
    const term = q?.trim() ?? "";
    if (term.includes("@")) {
      const users = await ctx.db
        .query("users")
        .withIndex("email", (index) => index.eq("email", term))
        .take(PAGE_SIZE);
      return { page: await Promise.all(users.map((user) => toUserDto(ctx, user))), cursor: null };
    }
    if (/^\d+$/.test(term)) {
      const accounts = await ctx.db
        .query("authAccounts")
        .withIndex("providerAndAccountId", (index) => index.eq("provider", "twitch").eq("providerAccountId", term))
        .take(PAGE_SIZE);
      const users = (await Promise.all(accounts.map((account) => ctx.db.get(account.userId)))).filter(
        (user): user is Doc<"users"> => user !== null
      );
      return { page: await Promise.all(users.map((user) => toUserDto(ctx, user))), cursor: null };
    }
    const result =
      term === ""
        ? await ctx.db.query("users").order("desc").paginate({ numItems: PAGE_SIZE, cursor })
        : await ctx.db
            .query("users")
            .withSearchIndex("search_name", (index) => index.search("name", term))
            .paginate({ numItems: PAGE_SIZE, cursor });
    return {
      page: await Promise.all(result.page.map((user) => toUserDto(ctx, user))),
      cursor: result.isDone ? null : result.continueCursor,
    };
  },
});

export const getUser = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, args): Promise<UserDetailDto | null> => {
    const userId = ctx.db.normalizeId("users", args.userId);
    const user = userId ? await ctx.db.get(userId) : null;
    if (!userId || !user) {
      return null;
    }
    const accountMemberships = await ctx.db
      .query("accountMembers")
      .withIndex("by_user", (index) => index.eq("userId", userId))
      .take(MEMBER_CAP);
    const accounts = [];
    for (const membership of accountMemberships) {
      const account = await ctx.db.get(membership.accountId);
      if (account && account.removingAt === undefined) {
        accounts.push({ accountId: account._id, name: account.name, role: membership.role });
      }
    }
    const instanceMemberships = await ctx.db
      .query("instanceMembers")
      .withIndex("by_user", (index) => index.eq("userId", userId))
      .take(MEMBER_CAP);
    const instances = [];
    for (const membership of instanceMemberships) {
      const instance = await ctx.db.get(membership.instanceId);
      if (instance) {
        instances.push({
          instanceId: instance._id,
          accountId: instance.accountId,
          name: instance.name,
          role: membership.role,
        });
      }
    }
    const now = Date.now();
    const sessions = await ctx.db
      .query("authSessions")
      .withIndex("userId", (index) => index.eq("userId", userId))
      .take(MEMBER_CAP);
    return {
      user: await toUserDto(ctx, user),
      accounts,
      instances,
      activeSessionCount: sessions.filter((session) => session.expirationTime > now).length,
    };
  },
});

/** The accounts on one page of self-hosted engines, newest engine first. Rows without a hosting are self-hosted. */
async function selfHostedAccounts(ctx: QueryCtx, cursor: string | null): Promise<Page<Doc<"accounts">>> {
  const result = await ctx.db
    .query("instances")
    .withIndex("by_hosting", (index) => index.lt("hosting", "managed"))
    .order("desc")
    .paginate({ numItems: PAGE_SIZE, cursor });
  const accounts = await Promise.all(
    [...new Set(result.page.map((instance) => instance.accountId))].map((accountId) => ctx.db.get(accountId))
  );
  return {
    page: accounts.filter((account) => account !== null),
    cursor: result.isDone ? null : result.continueCursor,
  };
}

/**
 * Accounts, newest first; or the accounts whose name matches `q`. `selfHosted` keeps those with a self-hosted engine:
 * a search is narrowed to them, and without one the engines are read instead, so no page comes back empty.
 */
export const searchAccounts = internalQuery({
  args: { q: v.optional(v.string()), cursor: cursorArg, selfHosted: v.optional(v.boolean()) },
  handler: async (ctx, { q, cursor, selfHosted }): Promise<Page<AccountSummaryDto>> => {
    const term = q?.trim() ?? "";
    if (selfHosted && term === "") {
      const accounts = await selfHostedAccounts(ctx, cursor);
      const kept = accounts.page.filter((account) => account.removingAt === undefined);
      return {
        page: await Promise.all(kept.map((account) => toAccountSummary(ctx, account))),
        cursor: accounts.cursor,
      };
    }
    const result =
      term === ""
        ? await ctx.db.query("accounts").order("desc").paginate({ numItems: PAGE_SIZE, cursor })
        : await ctx.db
            .query("accounts")
            .withSearchIndex("search_name", (index) => index.search("name", term))
            .paginate({ numItems: PAGE_SIZE, cursor });
    const summaries = await Promise.all(
      result.page.filter((account) => account.removingAt === undefined).map((account) => toAccountSummary(ctx, account))
    );
    return {
      page: selfHosted ? summaries.filter((summary) => summary.selfHostedEngineCount > 0) : summaries,
      cursor: result.isDone ? null : result.continueCursor,
    };
  },
});

export const getAccount = internalQuery({
  args: { accountId: v.string() },
  handler: async (ctx, args): Promise<AccountDetailDto | null> => {
    const accountId = ctx.db.normalizeId("accounts", args.accountId);
    const account = accountId ? await ctx.db.get(accountId) : null;
    if (!accountId || !account || account.removingAt !== undefined) {
      return null;
    }
    const memberRows = await ctx.db
      .query("accountMembers")
      .withIndex("by_account", (index) => index.eq("accountId", accountId))
      .take(MEMBER_CAP);
    const members = [];
    for (const row of memberRows) {
      const user = await ctx.db.get(row.userId);
      if (user) {
        members.push({ user: userRefDto(user), role: row.role });
      }
    }
    const invitations = await ctx.db
      .query("invitations")
      .withIndex("by_account", (index) => index.eq("accountId", accountId))
      .take(MEMBER_CAP);
    const instanceRows = await ctx.db
      .query("instances")
      .withIndex("by_account", (index) => index.eq("accountId", accountId))
      .take(MEMBER_CAP);
    const instances = [];
    for (const instance of instanceRows) {
      const provisioning = await ctx.db
        .query("engineProvisioning")
        .withIndex("by_instance", (index) => index.eq("instanceId", instance._id))
        .first();
      instances.push({
        instance: instanceDto(instance),
        provisioning: provisioning ? provisioningDto(provisioning) : null,
      });
    }
    return {
      account: await toAccountSummary(ctx, account),
      members,
      invitations: invitations.filter((invitation) => invitation.status === "pending").map(invitationDto),
      entitlements: planSummaryDto(await accountEntitlements(ctx, accountId)),
      instances,
    };
  },
});

export const engineByMaintenanceId = internalQuery({
  args: { engineId: v.string() },
  handler: async (ctx, { engineId }): Promise<EngineDetailDto | null> => {
    const row = await ctx.db
      .query("engineProvisioning")
      .withIndex("by_maintenance_engine", (index) => index.eq("maintenanceEngineId", engineId))
      .first();
    if (!row) {
      return null;
    }
    const instance = await ctx.db.get(row.instanceId);
    const account = await ctx.db.get(row.accountId);
    const live = instance
      ? await ctx.db
          .query("instanceLiveState")
          .withIndex("by_instance", (index) => index.eq("instanceId", instance._id))
          .first()
      : null;
    return {
      provisioning: provisioningDto(row),
      instance: instance ? instanceDto(instance) : null,
      account: account ? await toAccountSummary(ctx, account) : null,
      hostedStorage: instance?.hosting === "managed" ? await hostedStorageLimitsDto(ctx, instance) : null,
      isLive: live?.isLive ?? false,
    };
  },
});

/**
 * The Twitch links of the instance a maintenance engine belongs to, or null for an unknown engine. Built field by
 * field so the sealed tokens in the row cannot reach the answer.
 */
export const engineTwitchLinks = internalQuery({
  args: { engineId: v.string() },
  handler: async (ctx, { engineId }): Promise<EngineTwitchLinksDto | null> => {
    const row = await ctx.db
      .query("engineProvisioning")
      .withIndex("by_maintenance_engine", (index) => index.eq("maintenanceEngineId", engineId))
      .first();
    if (!row) {
      return null;
    }
    const links = await ctx.db
      .query("platformLinks")
      .withIndex("by_instance", (index) => index.eq("instanceId", row.instanceId))
      .take(TWITCH_LINK_CAP);
    return {
      links: links
        .filter((link) => link.platform === "twitch")
        .map((link) => ({
          channelId: link.channelId,
          login: link.platformLogin ?? null,
          scopes: link.scopes,
          revoked: link.authFailedAt !== undefined,
        })),
    };
  },
});

/** The awake-hours figures of the managed instance behind a maintenance engine, or null when there is none. */
export const engineAwakeHours = internalQuery({
  args: { engineId: v.string() },
  handler: async (ctx, { engineId }): Promise<AwakeHoursDto | null> => {
    const row = await ctx.db
      .query("engineProvisioning")
      .withIndex("by_maintenance_engine", (index) => index.eq("maintenanceEngineId", engineId))
      .first();
    const instance = row ? await ctx.db.get(row.instanceId) : null;
    return instance?.hosting === "managed" ? awakeHoursDto(ctx, instance) : null;
  },
});

const provisioningStatus = v.union(
  v.literal("requested"),
  v.literal("provisioning"),
  v.literal("ready"),
  v.literal("registering"),
  v.literal("registered"),
  v.literal("upgrading"),
  v.literal("failed"),
  v.literal("deprovisioning"),
  v.literal("deleted"),
  v.literal("stopping"),
  v.literal("stopped"),
  v.literal("starting")
);

/** Every engineProvisioning row, or those in one status, for drift checks against the maintenance API. */
export const listEngines = internalQuery({
  args: { status: v.optional(provisioningStatus), cursor: cursorArg },
  handler: async (ctx, { status, cursor }): Promise<Page<ProvisioningDto>> => {
    const result =
      status === undefined
        ? await ctx.db.query("engineProvisioning").paginate({ numItems: PAGE_SIZE * 4, cursor })
        : await ctx.db
            .query("engineProvisioning")
            .withIndex("by_status", (index) => index.eq("status", status))
            .paginate({ numItems: PAGE_SIZE * 4, cursor });
    return { page: result.page.map(provisioningDto), cursor: result.isDone ? null : result.continueCursor };
  },
});

/**
 * Every managed engine's module storage limit, a page at a time, so the
 * backoffice can flag the engines whose replica has grown past theirs. Rows
 * without a maintenance engine yet, and engines someone else hosts, have no
 * module storage of ours and are skipped, so a page may hold fewer rows than
 * it read.
 */
export const moduleStorageLimits = internalQuery({
  args: { cursor: cursorArg },
  handler: async (ctx, { cursor }): Promise<Page<ModuleStorageLimitDto>> => {
    const result = await ctx.db.query("engineProvisioning").paginate({ numItems: PAGE_SIZE, cursor });
    const page: ModuleStorageLimitDto[] = [];
    for (const row of result.page) {
      if (row.maintenanceEngineId === undefined) {
        continue;
      }
      const instance = await ctx.db.get(row.instanceId);
      if (instance?.hosting !== "managed") {
        continue;
      }
      const limits = await hostedStorageLimitsDto(ctx, instance);
      page.push({
        engineId: row.maintenanceEngineId,
        instanceId: instance._id,
        limitBytes: limits.effective.moduleStorageBytes,
      });
    }
    return { page, cursor: result.isDone ? null : result.continueCursor };
  },
});

export const instanceHealth = internalQuery({
  args: { instanceId: v.string() },
  handler: async (ctx, args): Promise<InstanceHealthDto | null> => {
    const instanceId = ctx.db.normalizeId("instances", args.instanceId);
    const instance = instanceId ? await ctx.db.get(instanceId) : null;
    if (!instanceId || !instance) {
      return null;
    }
    const live = await ctx.db
      .query("instanceLiveState")
      .withIndex("by_instance", (index) => index.eq("instanceId", instanceId))
      .first();
    const sync = await ctx.db
      .query("instanceSync")
      .withIndex("by_instance", (index) => index.eq("instanceId", instanceId))
      .first();
    const alerts = await ctx.db
      .query("engineAlerts")
      .withIndex("by_instance", (index) => index.eq("instanceId", instanceId))
      .order("desc")
      .take(20);
    const failing = await ctx.db
      .query("workflowHealth")
      .withIndex("by_instance_status", (index) => index.eq("instanceId", instanceId).eq("status", "error"))
      .take(50);
    return {
      instance: instanceDto(instance),
      live: live
        ? {
            isLive: live.isLive,
            startedAt: live.startedAt ?? null,
            lastUpdatedAt: live.lastUpdatedAt,
            lastUpdateSource: live.lastUpdateSource,
          }
        : null,
      sync: sync
        ? {
            status: sync.status,
            lastSyncedAt: sync.lastSyncedAt,
            lastError: sync.lastError,
            consecutiveErrorCount: sync.consecutiveErrorCount,
            lastDurationMs: sync.lastDurationMs,
          }
        : null,
      recentAlerts: alerts.map((alert) => ({
        engineAlertId: alert.engineAlertId,
        status: alert.status,
        error: alert.error ?? null,
        createdAt: alert.createdAt,
      })),
      failingWorkflows: failing.map((row) => ({
        engineWorkflowId: row.engineWorkflowId,
        reason: row.reason ?? null,
        since: row.since,
      })),
    };
  },
});

/**
 * The provisioning row an operator action works on, with every field: only
 * ops/engines.ts reads it, and nothing of it is returned over HTTP.
 */
export const provisioningForInstance = internalQuery({
  args: { instanceId: v.string() },
  handler: async (ctx, args): Promise<Doc<"engineProvisioning"> | null> => {
    const instanceId = ctx.db.normalizeId("instances", args.instanceId);
    if (!instanceId) {
      return null;
    }
    return ctx.db
      .query("engineProvisioning")
      .withIndex("by_instance", (index) => index.eq("instanceId", instanceId))
      .first();
  },
});

/** The ops audit log, newest first, optionally for one operator or one target. */
export const listAudit = internalQuery({
  args: { actor: v.optional(v.string()), target: v.optional(v.string()), cursor: cursorArg },
  handler: async (ctx, { actor, target, cursor }): Promise<Page<AuditEntryDto>> => {
    if (actor !== undefined && target !== undefined) {
      throw new Error("Filter by actor or by target, not both");
    }
    const base = ctx.db.query("opsAuditLog");
    const ordered =
      actor !== undefined
        ? base.withIndex("by_actor", (index) => index.eq("actor", actor)).order("desc")
        : target !== undefined
          ? base.withIndex("by_target", (index) => index.eq("target", target)).order("desc")
          : base.withIndex("by_at").order("desc");
    const result = await ordered.paginate({ numItems: PAGE_SIZE * 2, cursor });
    return { page: result.page.map(auditEntryDto), cursor: result.isDone ? null : result.continueCursor };
  },
});

async function toUserDto(ctx: QueryCtx, user: Doc<"users">): Promise<UserDto> {
  const authAccounts = await ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (index) => index.eq("userId", user._id))
    .take(10);
  const lastSession = await ctx.db
    .query("authSessions")
    .withIndex("userId", (index) => index.eq("userId", user._id))
    .order("desc")
    .first();
  return userDto(user, authAccounts, lastSession);
}

async function toAccountSummary(ctx: QueryCtx, account: Doc<"accounts">): Promise<AccountSummaryDto> {
  const owner = await ctx.db.get(account.ownerId);
  const members = await ctx.db
    .query("accountMembers")
    .withIndex("by_account", (index) => index.eq("accountId", account._id))
    .take(MEMBER_CAP);
  const engines = await ctx.db
    .query("engineProvisioning")
    .withIndex("by_account", (index) => index.eq("accountId", account._id))
    .take(MEMBER_CAP);
  const instances = await ctx.db
    .query("instances")
    .withIndex("by_account", (index) => index.eq("accountId", account._id))
    .take(MEMBER_CAP);
  return accountSummaryDto(account, owner, members.length, await accountEntitlements(ctx, account._id), {
    managedEngineCount: engines.filter((engine) => engine.status !== "deleted").length,
    selfHostedEngineCount: instances.filter((instance) => instance.hosting !== "managed").length,
  });
}

export const engineEventPaths = internalQuery({
  args: { cursor: cursorArg },
  handler: async (ctx, { cursor }): Promise<Page<EngineEventPathDto>> => {
    const result = await ctx.db.query("instances").paginate({ numItems: PAGE_SIZE, cursor });
    const page: EngineEventPathDto[] = [];
    for (const instance of result.page) {
      if (!instance.clientId) {
        continue;
      }
      page.push({
        instanceId: instance._id,
        name: instance.name,
        path: instance.eventsTargetSetAt === undefined ? "webhook" : "queue",
        eventsTargetSetAt: instance.eventsTargetSetAt ?? null,
      });
    }
    return { page, cursor: result.isDone ? null : result.continueCursor };
  },
});
