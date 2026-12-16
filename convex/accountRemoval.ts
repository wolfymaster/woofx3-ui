import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id, TableNames } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import {
  ACCESS_ENTRIES,
  ACCOUNT_ENTRIES,
  INSTANCE_ENTRIES,
  type LooseRow,
  type SweepEntry,
} from "./lib/accountRemoval";
import { recordOpsAudit } from "./lib/ops/audit";

/**
 * Hard-deletes an organization an operator removed. Convex bounds what one
 * mutation may read and write, so the work runs as a chain of passes, each
 * deleting at most `ACCOUNT_REMOVAL.rowsPerPass` rows and scheduling the next.
 *
 * `accounts.removingAt` is the whole state: a pass finds what is left from the
 * data itself, so a pass can run twice or be started again by a repeated
 * request, and the chain ends when nothing is left. Users are never touched:
 * only their membership in the organization goes.
 */
export const ACCOUNT_REMOVAL = {
  rowsPerPass: 100,
  /** An organization has a handful of engines; a larger one is finished over several passes. */
  enginesPerPass: 50,
};

type RemovalResult = { removed: boolean };

interface IndexRange {
  eq(field: string, value: string): IndexRange;
}

/** The database as the registry uses it: tables and indexes chosen at run time, which the generated types cannot express. */
interface LooseDb {
  query(table: string): {
    withIndex(index: string, range: (q: IndexRange) => IndexRange): { take(n: number): Promise<LooseRow[]> };
  };
  delete(id: Id<TableNames>): Promise<void>;
}

/** Marks the organization as being removed, cuts access at once and starts the sweep. */
export const begin = internalMutation({
  args: { accountId: v.string(), caller: v.string(), actor: v.string(), reason: v.string() },
  handler: async (ctx, { accountId: rawId, caller, actor, reason }): Promise<RemovalResult> => {
    const accountId = ctx.db.normalizeId("accounts", rawId);
    const account = accountId === null ? null : await ctx.db.get(accountId);
    const audit = (result: string) =>
      recordOpsAudit(ctx, { caller, actor, action: "accounts.remove", target: rawId, reason, result });
    if (accountId === null || account === null) {
      await audit("absent");
      return { removed: false };
    }
    if (account.removingAt === undefined) {
      await ctx.db.patch(accountId, { removingAt: Date.now() });
      const engines = await ctx.db
        .query("instances")
        .withIndex("by_account", (q) => q.eq("accountId", accountId))
        .take(ACCOUNT_REMOVAL.enginesPerPass);
      for (const engine of engines) {
        // An engine still running keeps posting events and callbacks; without its credentials they are refused.
        await ctx.db.patch(engine._id, {
          clientSecret: undefined,
          webhookSecret: undefined,
          eventsTokenHash: undefined,
        });
      }
    }
    await audit("ok");
    await sweepPass(ctx, accountId, ACCOUNT_REMOVAL.rowsPerPass);
    return { removed: true };
  },
});

/** One pass of the sweep; schedules the next while rows remain. */
export const sweep = internalMutation({
  args: { accountId: v.id("accounts"), rowsPerPass: v.optional(v.number()) },
  handler: async (ctx, { accountId, rowsPerPass }): Promise<void> => {
    await sweepPass(ctx, accountId, rowsPerPass ?? ACCOUNT_REMOVAL.rowsPerPass);
  },
});

async function sweepPass(ctx: MutationCtx, accountId: Id<"accounts">, rowsPerPass: number): Promise<void> {
  if (!Number.isInteger(rowsPerPass) || rowsPerPass < 1) {
    throw new Error(`rowsPerPass must be a positive integer, got ${rowsPerPass}`);
  }
  const account = await ctx.db.get(accountId);
  if (account === null) {
    return;
  }
  if (account.removingAt === undefined) {
    throw new Error(`account ${accountId} is not marked for removal`);
  }
  const budget = { left: rowsPerPass };
  const done = await sweepRows(ctx, accountId, budget);
  if (!done) {
    await ctx.scheduler.runAfter(0, internal.accountRemoval.sweep, { accountId, rowsPerPass });
  }
}

/** True once the organization row itself is gone. */
async function sweepRows(ctx: MutationCtx, accountId: Id<"accounts">, budget: { left: number }): Promise<boolean> {
  for (const entry of ACCESS_ENTRIES) {
    await drain(ctx, entry, accountId, budget);
  }
  const engines = await ctx.db
    .query("instances")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .take(ACCOUNT_REMOVAL.enginesPerPass);
  for (const engine of engines) {
    for (const entry of INSTANCE_ENTRIES) {
      await drain(ctx, entry, engine._id, budget);
    }
  }
  for (const entry of ACCOUNT_ENTRIES) {
    await drain(ctx, entry, accountId, budget);
  }
  if (budget.left <= 0) {
    return false;
  }
  await scrubReferences(
    ctx,
    accountId,
    engines.map((engine) => engine._id)
  );
  for (const engine of engines) {
    if (engine.companionHostname !== undefined) {
      await ctx.scheduler.runAfter(0, internal.companionRelayActions.removeRoute, { instanceId: engine._id });
    }
    await ctx.db.delete(engine._id);
  }
  if (engines.length === ACCOUNT_REMOVAL.enginesPerPass) {
    return false;
  }
  await ctx.db.delete(accountId);
  return true;
}

/** Deletes up to the remaining budget of the entry's rows for one scope, children first. */
async function drain(ctx: MutationCtx, entry: SweepEntry, scopeId: string, budget: { left: number }): Promise<void> {
  const db = ctx.db as unknown as LooseDb;
  while (budget.left > 0) {
    const rows = await db
      .query(entry.table)
      .withIndex(entry.index, (q) => entry.prefix(scopeId).reduce((range, [field, value]) => range.eq(field, value), q))
      .take(budget.left);
    if (rows.length === 0) {
      return;
    }
    for (const row of rows) {
      for (const child of entry.children ?? []) {
        const kids = await db
          .query(child.table)
          .withIndex(child.index, (q) => q.eq(child.field, row._id))
          .take(Math.max(budget.left, 1));
        for (const kid of kids) {
          await db.delete(kid._id);
        }
        budget.left -= kids.length;
      }
      if (budget.left <= 0) {
        return;
      }
      await entry.beforeDelete?.(ctx, row);
      await db.delete(row._id);
      budget.left -= 1;
    }
  }
}

/** Takes the removed ids out of rows that outlive the organization. */
async function scrubReferences(
  ctx: MutationCtx,
  accountId: Id<"accounts">,
  engineIds: Id<"instances">[]
): Promise<void> {
  const referrals = await ctx.db
    .query("referrals")
    .withIndex("by_referred_account", (q) => q.eq("referredAccountId", accountId))
    .take(ACCOUNT_REMOVAL.rowsPerPass);
  for (const referral of referrals) {
    await ctx.db.patch(referral._id, { referredAccountId: undefined });
  }
  const gone = new Set<string>([accountId, ...engineIds]);
  for (const flag of await ctx.db.query("featureFlags").take(FEATURE_FLAG_SCAN)) {
    const rules = flag.rules;
    if (rules === undefined) {
      continue;
    }
    const accounts = rules.accounts?.filter((id) => !gone.has(id));
    const instances = rules.instances?.filter((id) => !gone.has(id));
    if (accounts?.length === rules.accounts?.length && instances?.length === rules.instances?.length) {
      continue;
    }
    await ctx.db.patch(flag._id, {
      rules: {
        ...rules,
        accounts: accounts?.length ? accounts : undefined,
        instances: instances?.length ? instances : undefined,
      },
    });
  }
}

/** Operators keep a few dozen flags; ops/featureFlags lists the same number. */
const FEATURE_FLAG_SCAN = 500;
