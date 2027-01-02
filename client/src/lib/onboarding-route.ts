export type OnboardingRoute =
  /** A registered or building instance exists, so setup knows where the user belongs. */
  | "setup"
  /** Ask for the address of an engine the user runs. */
  | "own-engine-form"
  /** Confirm registering with no plan or trial, for someone who runs woofx3 themselves. */
  | "self-hosted"
  /** A pull request preview's paired engine, once the user asked to connect it. */
  | "paired-engine"
  /** Make the rows the connect screen works on; the engine follows connecting. */
  | "managed"
  /** Ask how to run the engine. Nothing is made until the user picks. */
  | "choose";

export interface OnboardingFacts {
  instances: ReadonlyArray<{ engineRegistered?: boolean; hosting?: "managed" | "external" }>;
  wantsOwnEngine: boolean;
  /** Followed "Register self-hosted". */
  wantsSelfHosted: boolean;
  /** Pressed "Let woofx3 run it for you", which outranks the form and a paired engine that would not connect. */
  choseManaged: boolean;
  /** Pressed "Connect this preview's engine". */
  chosePairedEngine: boolean;
  hasPreviewEngine: boolean;
  managedAvailable: boolean;
}

export function onboardingRoute(facts: OnboardingFacts): OnboardingRoute {
  if (facts.instances.some((instance) => instance.engineRegistered)) {
    return "setup";
  }
  if (facts.wantsOwnEngine && !facts.choseManaged) {
    return "own-engine-form";
  }
  if (facts.wantsSelfHosted && !facts.choseManaged) {
    return "self-hosted";
  }
  if (facts.instances.some((instance) => instance.hosting === "managed")) {
    return "setup";
  }
  if (facts.choseManaged) {
    return "managed";
  }
  if (facts.chosePairedEngine && facts.hasPreviewEngine) {
    return "paired-engine";
  }
  // Making an organization, an engine or a trial takes a press: rendering this page never does.
  return facts.managedAvailable || facts.hasPreviewEngine ? "choose" : "own-engine-form";
}

/**
 * Marks a visit to onboarding as "set up an engine of my own". Without it,
 * onboarding is where the dashboard sends someone who has no engine at all; with
 * it, an engine the user was only invited to does not count as theirs. Marketing
 * sign-up links and the settings page both carry it.
 */
export const NEW_ENGINE_PARAM = "new-engine";

export const NEW_ENGINE_ONBOARDING_PATH = `/auth/onboarding?${NEW_ENGINE_PARAM}=1`;

/** Marks a visit to onboarding, or a sign-up on its way there, as someone who runs woofx3 themselves. */
export const SELF_HOSTED_PARAM = "self-hosted";

export const SELF_HOSTED_ONBOARDING_PATH = `/auth/onboarding?${SELF_HOSTED_PARAM}=1`;

/** Where a "Running your own server?" link goes. The desktop app connects one on the spot; the web does it from the account. */
export function ownServerPath(isDesktop: boolean): string {
  return isDesktop ? "/auth/onboarding?external=1" : SELF_HOSTED_ONBOARDING_PATH;
}

/** The engines onboarding looks at: only the user's own when they asked to set up something of their own. */
export function enginesForOnboarding<T extends { ownedByMe: boolean }>(
  instances: ReadonlyArray<T>,
  ownOnly: boolean
): T[] {
  return ownOnly ? instances.filter((instance) => instance.ownedByMe) : [...instances];
}

/** The account portal. It is only in the web build, so this is spelled out rather than imported from it. */
export const ACCOUNT_PATH = "/account";

/** Where the portal sells plans. Must match `PLANS_PATH` in client/src/account-portal/portal-pages.ts. */
export const ACCOUNT_PLANS_PATH = `${ACCOUNT_PATH}/organization/plans`;

/**
 * Where the dashboard and /setup send a signed-in user they have no engine to
 * open for: the server's answer (`access.entry`). The desktop app has no
 * account portal, so it always onboards.
 */
export function noEnginePath(facts: { landing: "onboarding" | "account"; hasAccountPortal: boolean }): string {
  return facts.landing === "account" && facts.hasAccountPortal ? ACCOUNT_PATH : "/auth/onboarding";
}

/** Names the engine the desktop app's address form connects again, instead of getting a first one. */
export const RECONNECT_PARAM = "reconnect";

/**
 * Where the owner of a self-hosted engine that lost its connection connects it again: the engine's account page, or
 * in the desktop app, which has no account portal, the form that asks for the server's address. The account page must
 * match `enginePath` in client/src/account-portal/portal-pages.ts.
 */
export function reconnectPath(facts: { instanceId: string; hasAccountPortal: boolean }): string {
  return facts.hasAccountPortal
    ? `${ACCOUNT_PATH}/engines/${facts.instanceId}`
    : `/auth/onboarding?external=1&${RECONNECT_PARAM}=${facts.instanceId}`;
}
