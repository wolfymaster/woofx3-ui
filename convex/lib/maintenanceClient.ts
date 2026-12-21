/**
 * Typed client for the woofx3 maintenance API — the service that creates and
 * tears down managed engines.
 *
 * Every call is server-side: the API key grants the power to create engines
 * for any account this deployment owns, so it never reaches a browser. The
 * request and response shapes come from the maintenance API's published
 * OpenAPI document (`./maintenance/schema.generated.ts`); only the transport,
 * the error envelope and the refusal codes are defined here.
 */

import type { MaintenanceAwakeHours } from "./awakeHours";
import type { components, paths } from "./maintenance/schema.generated";

/** A non-2xx answer, carrying the API's stable error code so callers can branch on it. */
export class MaintenanceApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "MaintenanceApiError";
  }
}

type Schemas = components["schemas"];

/** The JSON body a path answers with on `Status`; `never` when the spec declares none. */
type JsonResponse<
  Path extends keyof paths,
  Method extends "get" | "post" | "put" | "delete",
  Status extends number,
> = paths[Path][Method] extends { responses: Record<Status, { content: { "application/json": infer Body } }> }
  ? Body
  : never;

export type MaintenanceEngine = Schemas["Engine"];
export type MaintenanceEngineStatus = MaintenanceEngine["status"];
/** Whether an engine runs; one off the sleeping tier is always awake. */
export type MaintenancePowerState = MaintenanceEngine["powerState"];
export type MaintenanceRun = Schemas["Run"];
export type MaintenanceRunStep = Schemas["RunStep"];
export type MaintenanceStepStatus = MaintenanceRunStep["status"];
export type MaintenanceRunStatus = MaintenanceRun["status"];

/** What the dashboard sends; the spec leaves `registrationToken`, `callbackUrl` and `externalRef` optional, this deployment always sets them. */
export type CreateEngineInput = Required<
  Pick<Schemas["CreateEngine"], "registrationToken" | "callbackUrl" | "externalRef">
> &
  Pick<Schemas["CreateEngine"], "slug" | "owner" | "twitchChannel" | "version">;

export type CreatedEngine = Schemas["CreatedEngine"];
/** The release customer engines are offered; an engine reporting another version can be upgraded to it. */
export type CurrentRelease = Schemas["CurrentRelease"];
export type SlugAvailability = Schemas["SlugAvailability"];
export type EngineEventSource = Schemas["EngineEventSource"]["source"];

/** The owner type this deployment registers engines under; the API key is scoped to it. */
export const MAINTENANCE_OWNER_TYPE = "woofx3-ui";

export const MAINTENANCE_CLIENT = {
  // Every call answers at once (runs report back by callback), so a slow answer is an outage, not work.
  requestTimeoutMs: 30_000,
} as const;

interface MaintenanceConfig {
  baseUrl: string;
  apiKey: string;
}

/** Whether managed engines can be offered at all — both variables are set on deployments that have the service. */
export function isMaintenanceConfigured(): boolean {
  return Boolean(process.env.MAINTENANCE_API_URL && process.env.MAINTENANCE_API_KEY);
}

function requireConfig(): MaintenanceConfig {
  const baseUrl = process.env.MAINTENANCE_API_URL;
  const apiKey = process.env.MAINTENANCE_API_KEY;
  if (!baseUrl || !apiKey) {
    throw new Error("Managed engines are not configured (MAINTENANCE_API_URL / MAINTENANCE_API_KEY)");
  }
  return { baseUrl: baseUrl.replace(/\/+$/, ""), apiKey };
}

async function request<T>(path: string, init: { method: string; body?: unknown; idempotencyKey?: string }): Promise<T> {
  const config = requireConfig();
  const headers: Record<string, string> = { Authorization: `Bearer ${config.apiKey}` };
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (init.idempotencyKey) {
    headers["Idempotency-Key"] = init.idempotencyKey;
  }

  const response = await fetch(`${config.baseUrl}${path}`, {
    method: init.method,
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(MAINTENANCE_CLIENT.requestTimeoutMs),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new MaintenanceApiError(response.status, ...errorFrom(text, response.status));
  }
  // A 204 (a DELETE) has no body.
  return (text === "" ? undefined : JSON.parse(text)) as T;
}

/** The API answers `{ error: { code, message } }`; anything else (a proxy's HTML, say) still needs a code. */
function errorFrom(text: string, status: number): [code: string, message: string] {
  try {
    const parsed = JSON.parse(text) as Partial<Record<keyof Schemas["Error"], Partial<Schemas["Error"]["error"]>>>;
    if (typeof parsed.error?.code === "string" && typeof parsed.error?.message === "string") {
      return [parsed.error.code, parsed.error.message];
    }
  } catch {
    // Falls through to the generic code below.
  }
  return ["http_error", `Maintenance API returned ${status}`];
}

/**
 * Create an engine and start its provisioning run.
 *
 * `idempotencyKey` must be stable per engine the caller means to create (the
 * provisioning row id), so a retried action returns the original run instead
 * of provisioning a second engine.
 */
export function createEngine(
  input: CreateEngineInput,
  idempotencyKey: string
): Promise<JsonResponse<"/v1/engines", "post", 202>> {
  return request<JsonResponse<"/v1/engines", "post", 202>>("/v1/engines", {
    method: "POST",
    idempotencyKey,
    body: { kind: "customer", version: "latest", ...input },
  });
}

export function checkSlugAvailability(slug: string): Promise<JsonResponse<"/v1/slugs/{slug}", "get", 200>> {
  return request<JsonResponse<"/v1/slugs/{slug}", "get", 200>>(`/v1/slugs/${encodeURIComponent(slug)}?kind=customer`, {
    method: "GET",
  });
}

/**
 * Give a ready engine a new name. The old one stays routed to the engine. Its
 * `publicUrl` does not change: that is where it is served from for good.
 */
export function renameEngine(
  engineId: string,
  slug: string,
  idempotencyKey: string
): Promise<JsonResponse<"/v1/engines/{id}/rename", "post", 200>> {
  return request<JsonResponse<"/v1/engines/{id}/rename", "post", 200>>(
    `/v1/engines/${encodeURIComponent(engineId)}/rename`,
    {
      method: "POST",
      idempotencyKey,
      body: { slug },
    }
  );
}

/** Slugs are stored and compared lowercase, so what a person types is normalized the same way everywhere. */
export function normalizeSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

/**
 * Whether a customer engine could be created under `slug`: its format, the
 * reserved names and whether an engine holds it, all as the maintenance API
 * decides. A slug it refuses as malformed is unavailable, with its reason.
 */
export async function slugAvailability(slug: string): Promise<SlugAvailability> {
  try {
    return await checkSlugAvailability(normalizeSlug(slug));
  } catch (error) {
    if (error instanceof MaintenanceApiError && error.status === 400) {
      return { available: false, reason: error.message };
    }
    throw error;
  }
}

/**
 * The engine as the maintenance API sees it now.
 *
 * The callbacks carry everything the provisioning row needs, so this is only
 * for what they never report: `flag`, which an operator or the reaper sets on
 * an engine that needs attention long after its run ended.
 */
export function getEngine(engineId: string): Promise<JsonResponse<"/v1/engines/{id}", "get", 200>> {
  return request(`/v1/engines/${encodeURIComponent(engineId)}`, { method: "GET" });
}

/** Resume a failed run from the step it failed on. */
export function retryRun(
  engineId: string,
  runId: string,
  idempotencyKey: string
): Promise<JsonResponse<"/v1/engines/{id}/runs/{runId}/retry", "post", 202>> {
  return request(`/v1/engines/${encodeURIComponent(engineId)}/runs/${encodeURIComponent(runId)}/retry`, {
    method: "POST",
    idempotencyKey,
  });
}

/**
 * Start an upgrade to the release the maintenance API offers. The body names
 * no version because a customer engine is refused any other.
 */
export function redeployEngine(
  engineId: string,
  idempotencyKey: string
): Promise<JsonResponse<"/v1/engines/{id}/redeploy", "post", 202>> {
  return request(`/v1/engines/${encodeURIComponent(engineId)}/redeploy`, {
    method: "POST",
    idempotencyKey,
    body: {},
  });
}

export function currentRelease(): Promise<JsonResponse<"/v1/releases/current", "get", 200>> {
  return request<JsonResponse<"/v1/releases/current", "get", 200>>("/v1/releases/current", { method: "GET" });
}

type RedeployCode = JsonResponse<"/v1/engines/{id}/redeploy", "post", 409>["error"]["code"];

/**
 * Every 409 code the spec lists for a redeploy, and whether it is a refusal that left the engine untouched (true) or
 * a failure the caller should surface as one (false). A code the spec gains is a type error here until it is placed.
 */
const REDEPLOY_409_CODES = {
  run_in_progress: true,
  already_current: true,
  version_not_offered: true,
  engine_not_ready: true,
  idempotency_key_reused: false,
  no_offered_release: false,
  engine_deleted: false,
  engine_upgrade_through_read_both: false,
  event_proxy_unavailable: false,
  slug_taken: false,
  engine_deprovisioning: false,
} as const satisfies Record<RedeployCode, boolean>;

/** The maintenance API's reasons for declining an upgrade without having touched the engine. */
export type RedeployRefusal = {
  [Code in RedeployCode]: (typeof REDEPLOY_409_CODES)[Code] extends true ? Code : never;
}[RedeployCode];

function isRedeployRefusal(code: string): code is RedeployRefusal {
  return Object.entries(REDEPLOY_409_CODES).some(([known, refusal]) => refusal && known === code);
}

/** Which refusal an error from `redeployEngine` is, or null when it is some other failure. */
export function redeployRefusal(error: unknown): RedeployRefusal | null {
  if (error instanceof MaintenanceApiError && error.status === 409 && isRedeployRefusal(error.code)) {
    return error.code;
  }
  return null;
}

/** Whether a maintenance call failed because the API has no such engine, so there is nothing left to tear down. */
export function isEngineNotFound(error: unknown): boolean {
  return error instanceof MaintenanceApiError && error.status === 404;
}

/**
 * The hostname the edge relay serves an instance's companion bridge on
 * (`c-<12 base32 chars>.woofx3.tv`, derived from the instance id). Idempotent:
 * every call for an instance answers the same hostname.
 */
export function ensureCompanionRoute(
  instanceId: string
): Promise<JsonResponse<"/v1/companion-routes/{instanceId}", "put", 200>> {
  return request(`/v1/companion-routes/${encodeURIComponent(instanceId)}`, {
    method: "PUT",
    idempotencyKey: instanceId,
  });
}

/** Remove an instance's companion hostname. Succeeds when it is already gone. */
export async function removeCompanionRoute(instanceId: string): Promise<void> {
  try {
    await request<unknown>(`/v1/companion-routes/${encodeURIComponent(instanceId)}`, { method: "DELETE" });
  } catch (error) {
    if (error instanceof MaintenanceApiError && error.status === 404) {
      return;
    }
    throw error;
  }
}

/** Start a deprovision run: the route, the container, the database and the role all go. */
export function deleteEngine(
  engineId: string,
  idempotencyKey: string
): Promise<JsonResponse<"/v1/engines/{id}", "delete", 202>> {
  return request(`/v1/engines/${encodeURIComponent(engineId)}`, { method: "DELETE", idempotencyKey });
}

/**
 * Register (or replace) where the maintenance event queue delivers an
 * instance's events, and the hash of the token the engine will send them
 * with. Idempotent per instance; called before the engine is given the token,
 * so its first event already has a source.
 */
export function putEngineEventSource(
  instanceId: string,
  source: Schemas["PutEngineEventSource"]
): Promise<JsonResponse<"/v1/engine-event-sources/{instanceId}", "put", 200>> {
  return request(`/v1/engine-event-sources/${encodeURIComponent(instanceId)}`, { method: "PUT", body: source });
}

/** Remove an instance's event source and its queued events. Succeeds when it is already gone. */
export async function deleteEngineEventSource(instanceId: string): Promise<void> {
  await request<unknown>(`/v1/engine-event-sources/${encodeURIComponent(instanceId)}`, { method: "DELETE" });
}

/**
 * The awake hours of the account an engine belongs to, or null when its tier
 * has no meter (maintenance answers 404 `hours_not_metered`).
 */
export async function getAwakeHours(engineId: string): Promise<MaintenanceAwakeHours | null> {
  try {
    return await request<MaintenanceAwakeHours>(`/v1/engines/${encodeURIComponent(engineId)}/awake-hours`, {
      method: "GET",
    });
  } catch (error) {
    if (error instanceof MaintenanceApiError && error.status === 404 && error.code === "hours_not_metered") {
      return null;
    }
    throw error;
  }
}

type PowerRefusalCode =
  | JsonResponse<"/v1/engines/{id}/wake", "post", 409>["error"]["code"]
  | JsonResponse<"/v1/engines/{id}/sleep", "post", 409>["error"]["code"];

/** The maintenance API's reasons for declining a wake or a sleep, each leaving the engine as it was. */
export const POWER_REFUSALS = {
  hours_exhausted: true,
  subscription_required: true,
  not_sleeping_tier: true,
  engine_not_ready: true,
  engine_stopped: true,
  engine_busy: true,
} as const satisfies Record<PowerRefusalCode, true>;

export type PowerRefusal = keyof typeof POWER_REFUSALS;

function isPowerRefusal(code: string): code is PowerRefusal {
  return Object.keys(POWER_REFUSALS).includes(code);
}

/** Which refusal an error from `wakeEngine` or `sleepEngine` is, or null when it is some other failure. */
export function powerRefusal(error: unknown): PowerRefusal | null {
  if (error instanceof MaintenanceApiError && error.status === 409) {
    return isPowerRefusal(error.code) ? error.code : null;
  }
  return null;
}

/** Wake a sleeping-tier engine. Answers 200 when it was already awake or waking, 202 when a wake began. */
export function wakeEngine(engineId: string): Promise<JsonResponse<"/v1/engines/{id}/wake", "post", 200 | 202>> {
  return request(`/v1/engines/${encodeURIComponent(engineId)}/wake`, { method: "POST" });
}

/** Put a sleeping-tier engine to sleep now. Answers 200 when it was already sleeping, 202 when it began. */
export function sleepEngine(engineId: string): Promise<JsonResponse<"/v1/engines/{id}/sleep", "post", 200 | 202>> {
  return request(`/v1/engines/${encodeURIComponent(engineId)}/sleep`, { method: "POST" });
}

/** The hours the maintenance API accepts when pushing an idle sleep out. */
export type IdleExtendHours = 1 | 2 | 4 | 8;

type IdleExtendRefusalCode = JsonResponse<"/v1/engines/{id}/idle-sleep/extend", "post", 409>["error"]["code"];

/** Every 409 code the spec lists for an extend; a code the spec gains is a type error here until it is placed. */
export const IDLE_EXTEND_REFUSALS = {
  not_sleeping_tier: true,
  engine_not_awake: true,
  not_idle_timed: true,
  hours_exhausted: true,
  subscription_required: true,
} as const satisfies Record<IdleExtendRefusalCode, true>;

export type IdleExtendRefusal = keyof typeof IDLE_EXTEND_REFUSALS;

/** Which refusal an error from `extendIdleSleep` is, or null when it is some other failure. */
export function idleExtendRefusal(error: unknown): IdleExtendRefusal | null {
  if (
    error instanceof MaintenanceApiError &&
    error.status === 409 &&
    Object.keys(IDLE_EXTEND_REFUSALS).includes(error.code)
  ) {
    return error.code as IdleExtendRefusal;
  }
  return null;
}

/** Push the time a hand-woken engine goes back to sleep out by some hours; answers the new time. */
export function extendIdleSleep(
  engineId: string,
  hours: IdleExtendHours
): Promise<JsonResponse<"/v1/engines/{id}/idle-sleep/extend", "post", 200>> {
  return request(`/v1/engines/${encodeURIComponent(engineId)}/idle-sleep/extend`, {
    method: "POST",
    body: { hours },
  });
}
