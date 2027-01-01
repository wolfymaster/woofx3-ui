/**
 * Copies staging's feature flags into one preview's Convex deployment, so a preview behaves as staging is set up.
 *
 *   bun scripts/preview-staging-flags.ts <preview-name>
 *
 * Environment: STAGING_OPS_API_URL (the staging deployment's Convex site URL) and STAGING_OPS_API_PREVIEWS_SECRET (its
 * `previews` caller secret), plus the CONVEX_DEPLOY_KEY `convex run` reads. The flags are written with `convex run`, so
 * the preview needs no ops secret of its own.
 *
 * A flag that targets named users, accounts or engines is skipped: those ids exist only in staging's deployment, and a
 * rule naming one the preview lacks is refused.
 */
import { ACTOR_HEADER } from "../convex/lib/ops/auth";

interface StagingFlag {
  key: string;
  description: string;
  owner: string;
  removeBy: string;
  state: "off" | "on" | "rules";
  rules: {
    users: string[];
    accounts: string[];
    instances: string[];
    percent: number | null;
    hosting: "managed" | "external" | null;
    entitlement: string | null;
  };
}

interface WriteResult {
  ok: boolean;
  code?: string;
  message?: string;
}

const ACTOR = "preview-sync";
const REASON = "Copied from staging when the preview deployed";

function targetsNamedIds(flag: StagingFlag): boolean {
  return flag.rules.users.length + flag.rules.accounts.length + flag.rules.instances.length > 0;
}

/** The rule fields staging sets, in the mutation's input shape, where unset means absent rather than null. */
function inputOf(flag: StagingFlag) {
  const { percent, hosting, entitlement } = flag.rules;
  return {
    key: flag.key,
    description: flag.description,
    owner: flag.owner,
    removeBy: flag.removeBy,
    state: flag.state,
    rules: {
      ...(percent === null ? {} : { percent }),
      ...(hosting === null ? {} : { hosting }),
      ...(entitlement === null ? {} : { entitlement }),
    },
  };
}

async function run(previewName: string, fn: "create" | "update", flag: StagingFlag): Promise<WriteResult> {
  const args = JSON.stringify({ flag: inputOf(flag), caller: "previews", actor: ACTOR, reason: REASON });
  const child = Bun.spawn(["bunx", "convex", "run", "--preview-name", previewName, `ops/featureFlags:${fn}`, args], {
    stdout: "pipe",
    stderr: "inherit",
  });
  const out = await new Response(child.stdout).text();
  if ((await child.exited) !== 0) {
    throw new Error(`convex run ${fn} ${flag.key} failed`);
  }
  return JSON.parse(out) as WriteResult;
}

async function main(): Promise<void> {
  const previewName = process.argv[2];
  const baseUrl = process.env.STAGING_OPS_API_URL;
  const secret = process.env.STAGING_OPS_API_PREVIEWS_SECRET;
  if (!(previewName && baseUrl && secret)) {
    throw new Error("usage: preview-staging-flags.ts <preview-name>, with STAGING_OPS_API_URL and its secret set");
  }
  const response = await fetch(new URL("/api/ops/feature-flags", baseUrl), {
    headers: { Authorization: `Bearer ${secret}`, [ACTOR_HEADER]: ACTOR },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`staging flag list answered ${response.status}`);
  }
  const body = (await response.json()) as { data?: { flags?: StagingFlag[] } };
  const flags = body.data?.flags;
  if (!Array.isArray(flags)) {
    throw new Error("staging flag list answered without data.flags");
  }

  for (const flag of flags) {
    if (flag.key === "alerts.newBuilder") {
      flag.state = "on";
    }
    if (targetsNamedIds(flag)) {
      console.log(`skipped ${flag.key}: it targets named users, accounts or engines`);
      continue;
    }
    let result = await run(previewName, "create", flag);
    if (!result.ok && result.code === "already_exists") {
      result = await run(previewName, "update", flag);
    }
    if (!result.ok) {
      throw new Error(`${flag.key}: ${result.code} ${result.message}`);
    }
    console.log(`copied ${flag.key}`);
  }
}

await main();
