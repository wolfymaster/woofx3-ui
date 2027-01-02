import { internal } from "../_generated/api";
import { httpAction } from "../_generated/server";
import { authenticateOps } from "../lib/ops/auth";
import { callerMayUse, nextSecretEnv, OPS_CALLERS } from "../lib/ops/callers";
import {
  awakeHoursRequestSchema,
  billingProjectionRequestSchema,
  featureFlagKeyRequestSchema,
  featureFlagRequestSchema,
  issueReferralCodeRequestSchema,
  notificationRequestSchema,
  provisioningStatusSchema,
  revokeReferralCodeRequestSchema,
  storageLimitsRequestSchema,
  updateReferralCodeRequestSchema,
} from "../lib/ops/contract";
import { parseRequestBody } from "../lib/ops/request";
import { matchOpsRoute } from "../lib/ops/routes";
import { logger } from "../logger";

/**
 * The ops API: what the internal backoffice reads about users, accounts and
 * engines, and what the maintenance billing process pushes. Servers call it
 * with a per-caller secret no browser holds, and each caller may use only the
 * routes in its scope; see lib/ops/callers.ts and lib/ops/auth.ts. It sends no CORS headers, so no page can call
 * it from a browser. Every route authenticates before anything else, so an
 * unauthenticated caller cannot even tell which routes exist.
 */
export const opsHandler = httpAction(async (ctx, request) => {
  const configured = OPS_CALLERS.map((caller) => ({
    caller,
    secrets: [process.env[caller.envPrefix], process.env[nextSecretEnv(caller.envPrefix)]],
  }));
  if (!configured.some((entry) => entry.secrets.some((secret) => secret))) {
    logger.warn("ops api: no caller secret is configured; refusing");
  }
  const auth = await authenticateOps(request.headers, configured, { requireReason: request.method !== "GET" });
  if (!auth.ok) {
    return error(auth.status, auth.code, auth.message);
  }

  const url = new URL(request.url);
  const route = matchOpsRoute(request.method, url.pathname);
  if (route === null) {
    return error(404, "not_found", "No such ops route");
  }
  if (!callerMayUse(auth.caller, route.name)) {
    return error(403, "forbidden_route", `Caller "${auth.caller.name}" may not use ${route.name}`);
  }
  if (auth.caller.deprecated) {
    logger.warn(`ops api: deprecated caller "${auth.caller.name}" used ${route.name}; give it its own secret`);
  }
  const cursor = url.searchParams.get("cursor");
  const q = url.searchParams.get("q") ?? undefined;

  switch (route.name) {
    case "users.list":
      return ok(await ctx.runQuery(internal.ops.reads.searchUsers, { q, cursor }));
    case "users.get": {
      const user = await ctx.runQuery(internal.ops.reads.getUser, { userId: route.userId });
      if (user === null) {
        return error(404, "not_found", "No such user");
      }
      await ctx.runMutation(internal.ops.audit.recordRead, {
        caller: auth.caller.name,
        actor: auth.actor,
        action: "users.get",
        target: route.userId,
        reason: auth.reason,
      });
      return ok(user);
    }
    case "users.passwordReset":
    case "users.resendVerification":
    case "users.signOut": {
      const outcome = await ctx.runAction(userWrites[route.name], {
        userId: route.userId,
        caller: auth.caller.name,
        actor: auth.actor,
        // authenticateOps required a reason for this write.
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "users.delete": {
      const outcome = await ctx.runMutation(internal.ops.users.remove, {
        userId: route.userId,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "accounts.list":
      return ok(
        await ctx.runQuery(internal.ops.reads.searchAccounts, {
          q,
          cursor,
          selfHosted: url.searchParams.get("selfHosted") === "true",
        })
      );
    case "accounts.get": {
      const account = await ctx.runQuery(internal.ops.reads.getAccount, {
        accountId: route.accountId,
      });
      if (account === null) {
        return error(404, "not_found", "No such account");
      }
      await ctx.runMutation(internal.ops.audit.recordRead, {
        caller: auth.caller.name,
        actor: auth.actor,
        action: "accounts.get",
        target: route.accountId,
        reason: auth.reason,
      });
      return ok(account);
    }
    case "accounts.referral": {
      const referral = await ctx.runQuery(internal.ops.referrals.forAccount, { accountId: route.accountId });
      await ctx.runMutation(internal.ops.audit.recordRead, {
        caller: auth.caller.name,
        actor: auth.actor,
        action: "accounts.referral",
        target: route.accountId,
        reason: auth.reason,
      });
      return referral === null ? error(404, "not_found", "No referral for this account") : ok(referral);
    }
    case "engines.list": {
      const requested = url.searchParams.get("status") ?? undefined;
      const status = requested === undefined ? undefined : provisioningStatusSchema.safeParse(requested);
      if (status !== undefined && !status.success) {
        return error(400, "invalid_status", `Unknown status "${requested}"`);
      }
      return ok(await ctx.runQuery(internal.ops.reads.listEngines, { status: status?.data, cursor }));
    }
    case "engines.moduleStorageLimits": {
      return ok(await ctx.runQuery(internal.ops.reads.moduleStorageLimits, { cursor }));
    }
    case "engines.eventPath": {
      return ok(await ctx.runQuery(internal.ops.reads.engineEventPaths, { cursor }));
    }
    case "engines.byMaintenanceId": {
      const engine = await ctx.runQuery(internal.ops.reads.engineByMaintenanceId, {
        engineId: route.engineId,
      });
      return engine === null ? error(404, "not_found", "No such engine") : ok(engine);
    }
    case "engines.twitchLinks": {
      const twitch = await ctx.runQuery(internal.ops.reads.engineTwitchLinks, { engineId: route.engineId });
      if (twitch === null) {
        return error(404, "not_found", "No such engine");
      }
      await ctx.runMutation(internal.ops.audit.recordRead, {
        caller: auth.caller.name,
        actor: auth.actor,
        action: "engines.twitchLinks",
        target: route.engineId,
        reason: auth.reason,
      });
      return ok(twitch);
    }
    case "engines.awakeHours": {
      const hours = await ctx.runQuery(internal.ops.reads.engineAwakeHours, { engineId: route.engineId });
      if (hours === null) {
        return error(404, "not_found", "No managed engine with this id");
      }
      await ctx.runMutation(internal.ops.audit.recordRead, {
        caller: auth.caller.name,
        actor: auth.actor,
        action: "engines.awakeHours",
        target: route.engineId,
        reason: auth.reason,
      });
      return ok(hours);
    }
    case "instances.health": {
      const health = await ctx.runQuery(internal.ops.reads.instanceHealth, { instanceId: route.instanceId });
      return health === null ? error(404, "not_found", "No such instance") : ok(health);
    }
    case "engines.act": {
      // authenticateOps required a reason for this write.
      const outcome = await ctx.runAction(internal.ops.engines.act, {
        instanceId: route.instanceId,
        action: route.action,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "instances.setStorageLimits": {
      const body = await request.json().catch(() => null);
      const parsed = parseRequestBody(storageLimitsRequestSchema, body);
      if (!parsed.ok) {
        return error(400, "invalid_storage_limits", parsed.message);
      }
      // authenticateOps required a reason for this write.
      const outcome = await ctx.runMutation(internal.ops.storageLimits.set, {
        instanceId: route.instanceId,
        limits: parsed.value,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "instances.setAwakeHours": {
      const body = await request.json().catch(() => null);
      const parsed = parseRequestBody(awakeHoursRequestSchema, body);
      if (!parsed.ok) {
        return error(400, "invalid_awake_hours", parsed.message);
      }
      // authenticateOps required a reason for this write.
      const outcome = await ctx.runMutation(internal.ops.awakeHours.set, {
        instanceId: route.instanceId,
        hours: parsed.value.hours,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "notifications.list":
      return ok(await ctx.runQuery(internal.ops.notifications.list, { cursor }));
    case "notifications.create": {
      const body = await request.json().catch(() => null);
      const parsed = parseRequestBody(notificationRequestSchema, body);
      if (!parsed.ok) {
        return error(400, "invalid_notification", parsed.message);
      }
      // authenticateOps required a reason for this write.
      const outcome = await ctx.runMutation(internal.ops.notifications.create, {
        ...parsed.value,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "notifications.delete": {
      const outcome = await ctx.runMutation(internal.ops.notifications.remove, {
        notificationId: route.notificationId,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "featureFlags.list":
      return ok(await ctx.runQuery(internal.ops.featureFlags.list, { today: new Date().toISOString().slice(0, 10) }));
    case "featureFlags.create": {
      const parsed = parseRequestBody(featureFlagRequestSchema, await request.json().catch(() => null));
      if (!parsed.ok) {
        return error(400, "invalid_feature_flag", parsed.message);
      }
      // authenticateOps required a reason for this write.
      const outcome = await ctx.runMutation(internal.ops.featureFlags.create, {
        flag: parsed.value,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "featureFlags.update": {
      const parsed = parseRequestBody(featureFlagRequestSchema, await request.json().catch(() => null));
      if (!parsed.ok) {
        return error(400, "invalid_feature_flag", parsed.message);
      }
      // authenticateOps required a reason for this write.
      const outcome = await ctx.runMutation(internal.ops.featureFlags.update, {
        flag: parsed.value,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "featureFlags.remove": {
      const parsed = parseRequestBody(featureFlagKeyRequestSchema, await request.json().catch(() => null));
      if (!parsed.ok) {
        return error(400, "invalid_feature_flag", parsed.message);
      }
      // authenticateOps required a reason for this write.
      const outcome = await ctx.runMutation(internal.ops.featureFlags.remove, {
        key: parsed.value.key,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "referralCodes.list":
      return ok(await ctx.runQuery(internal.ops.referralCodes.list, { cursor }));
    case "referralCodes.issue": {
      const parsed = parseRequestBody(issueReferralCodeRequestSchema, await request.json().catch(() => null));
      if (!parsed.ok) {
        return error(400, "validation_failed", parsed.message);
      }
      const outcome = await ctx.runMutation(internal.ops.referralCodes.issue, {
        email: parsed.value.email,
        rewardCents: parsed.value.rewardCents,
        issuedBy: parsed.value.actor,
        caller: auth.caller.name,
        actor: auth.actor,
        // authenticateOps required a reason for this write.
        reason: auth.reason ?? "",
      });
      return outcome.ok ? json(201, { data: outcome.result }) : error(outcome.status, outcome.code, outcome.message);
    }
    case "referralCodes.update": {
      const parsed = parseRequestBody(updateReferralCodeRequestSchema, await request.json().catch(() => null));
      if (!parsed.ok) {
        return error(400, "validation_failed", parsed.message);
      }
      const outcome = await ctx.runMutation(internal.ops.referralCodes.update, {
        code: route.code,
        rewardCents: parsed.value.rewardCents,
        updatedBy: parsed.value.actor,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "referralCodes.revoke": {
      const parsed = parseRequestBody(revokeReferralCodeRequestSchema, await request.json().catch(() => null));
      if (!parsed.ok) {
        return error(400, "validation_failed", parsed.message);
      }
      const outcome = await ctx.runMutation(internal.ops.referralCodes.revoke, {
        code: route.code,
        revokedBy: parsed.value.actor,
        caller: auth.caller.name,
        actor: auth.actor,
        reason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "accounts.billingProjection": {
      const parsed = parseRequestBody(billingProjectionRequestSchema, await request.json().catch(() => null));
      if (!parsed.ok) {
        return error(400, "invalid_billing_projection", parsed.message);
      }
      if (parsed.value.accountId !== route.accountId) {
        return error(400, "invalid_billing_projection", "accountId must match the account in the path");
      }
      const outcome = await ctx.runMutation(internal.ops.billingProjection.applyBillingProjection, {
        ...parsed.value,
        caller: auth.caller.name,
        actor: auth.actor,
        // authenticateOps required a reason for this write.
        auditReason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "accounts.billingProjectionReset": {
      const outcome = await ctx.runMutation(internal.ops.billingProjection.resetBillingProjection, {
        accountId: route.accountId,
        caller: auth.caller.name,
        actor: auth.actor,
        // authenticateOps required a reason for this write.
        auditReason: auth.reason ?? "",
      });
      return outcome.ok ? ok(outcome.result) : error(outcome.status, outcome.code, outcome.message);
    }
    case "accounts.remove": {
      // authenticateOps required a reason for this write.
      return ok(
        await ctx.runMutation(internal.accountRemoval.begin, {
          accountId: route.accountId,
          caller: auth.caller.name,
          actor: auth.actor,
          reason: auth.reason ?? "",
        })
      );
    }
    case "audit.list": {
      const actor = url.searchParams.get("actor") ?? undefined;
      const target = url.searchParams.get("target") ?? undefined;
      if (actor !== undefined && target !== undefined) {
        return error(400, "one_filter", "Filter by actor or by target, not both");
      }
      return ok(await ctx.runQuery(internal.ops.reads.listAudit, { actor, target, cursor }));
    }
  }
});

const userWrites = {
  "users.passwordReset": internal.ops.users.requestPasswordReset,
  "users.resendVerification": internal.ops.users.resendVerification,
  "users.signOut": internal.ops.users.signOut,
} as const;

function ok(data: unknown): Response {
  return json(200, { data });
}

function error(status: number, code: string, message: string): Response {
  return json(status, { error: { code, message } });
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
