import { describe, expect, test } from "bun:test";
import {
  enginesForOnboarding,
  noEnginePath,
  type OnboardingFacts,
  type OnboardingRoute,
  onboardingRoute,
  ownServerPath,
  SELF_HOSTED_ONBOARDING_PATH,
  setupWithoutEnginePath,
} from "./onboarding-route";

const none: OnboardingFacts = {
  instances: [],
  wantsOwnEngine: false,
  wantsSelfHosted: false,
  choseManaged: false,
  chosePairedEngine: false,
  hasPreviewEngine: false,
  managedAvailable: true,
};

describe("onboardingRoute", () => {
  test.each<{ name: string; facts: OnboardingFacts; route: OnboardingRoute }>([
    { name: "a new user is asked before anything is made", facts: none, route: "choose" },
    { name: "choosing managed gets the managed path", facts: { ...none, choseManaged: true }, route: "managed" },
    {
      name: "choosing managed gets past a paired engine that would not connect",
      facts: { ...none, hasPreviewEngine: true, choseManaged: true },
      route: "managed",
    },
    {
      name: "choosing managed gets past the form",
      facts: { ...none, wantsOwnEngine: true, choseManaged: true },
      route: "managed",
    },
    {
      name: "no managed engines leaves the form",
      facts: { ...none, managedAvailable: false },
      route: "own-engine-form",
    },
    {
      name: "a preview asks before connecting its paired engine",
      facts: { ...none, hasPreviewEngine: true, managedAvailable: false },
      route: "choose",
    },
    {
      name: "a preview connects its paired engine once asked to",
      facts: { ...none, hasPreviewEngine: true, chosePairedEngine: true },
      route: "paired-engine",
    },
    { name: "the link asks for the form", facts: { ...none, wantsOwnEngine: true }, route: "own-engine-form" },
    {
      name: "a user mid-build resumes in setup",
      facts: { ...none, instances: [{ hosting: "managed" }] },
      route: "setup",
    },
    {
      name: "the link still works over the empty managed row",
      facts: { ...none, wantsOwnEngine: true, instances: [{ hosting: "managed" }] },
      route: "own-engine-form",
    },
    {
      name: "a registered instance is past all of this",
      facts: { ...none, wantsOwnEngine: true, instances: [{ engineRegistered: true, hosting: "external" }] },
      route: "setup",
    },
    {
      name: "a failed registration of the user's own engine is asked again",
      facts: { ...none, instances: [{ hosting: "external" }] },
      route: "choose",
    },
  ])("$name", ({ facts, route }) => {
    expect(onboardingRoute(facts)).toBe(route);
  });
});

describe("enginesForOnboarding", () => {
  const invited = { engineRegistered: true, hosting: "managed" as const, ownedByMe: false };
  const mine = { hosting: "managed" as const, ownedByMe: true };

  test.each([
    {
      name: "without the flag every engine counts",
      wants: false,
      instances: [invited, mine],
      expected: [invited, mine],
    },
    { name: "with the flag an invited engine is not theirs", wants: true, instances: [invited], expected: [] },
    { name: "with the flag their own engine still counts", wants: true, instances: [invited, mine], expected: [mine] },
  ])("$name", ({ wants, instances, expected }) => {
    expect(enginesForOnboarding(instances, wants)).toEqual(expected);
  });

  test("an invitee who asks for their own engine gets the choice, not the invited engine's setup", () => {
    const facts = { ...none, instances: enginesForOnboarding([invited], true) };
    expect(onboardingRoute(facts)).toBe("choose");
    expect(onboardingRoute({ ...none, instances: enginesForOnboarding([invited], false) })).toBe("setup");
  });
});

describe("noEnginePath", () => {
  test.each([
    { name: "a plain or self-hosted user goes to their account", owns: false, portal: true, path: "/account" },
    { name: "an owner who began hosted goes on with it", owns: true, portal: true, path: "/auth/onboarding" },
    { name: "the desktop app, with no account portal, onboards", owns: false, portal: false, path: "/auth/onboarding" },
  ])("$name", ({ owns, portal, path }) => {
    expect(noEnginePath({ startedHosted: owns, hasAccountPortal: portal })).toBe(path);
  });
});

describe("setupWithoutEnginePath", () => {
  test.each([
    { name: "waits for the answer", owns: null, portal: true, path: null },
    { name: "a plain or self-hosted user goes to their account", owns: false, portal: true, path: "/account" },
    { name: "an owner without an engine onboards", owns: true, portal: true, path: "/auth/onboarding" },
    { name: "the desktop app onboards", owns: false, portal: false, path: "/auth/onboarding" },
  ])("$name", ({ owns, portal, path }) => {
    expect(setupWithoutEnginePath({ startedHosted: owns, hasAccountPortal: portal })).toBe(path);
  });
});

describe("registering self-hosted", () => {
  const facts: OnboardingFacts = { ...none, wantsSelfHosted: true, managedAvailable: true };

  test("asks to confirm in place of the plans, also after a hosted setup was begun", () => {
    expect(onboardingRoute(facts)).toBe("self-hosted");
    expect(onboardingRoute({ ...facts, instances: [{ hosting: "managed" }] })).toBe("self-hosted");
  });

  test("someone with a connected engine goes to it", () => {
    expect(onboardingRoute({ ...facts, instances: [{ engineRegistered: true, hosting: "external" }] })).toBe("setup");
  });

  test("the web never links to the form only the desktop app shows", () => {
    expect(ownServerPath(false)).toBe(SELF_HOSTED_ONBOARDING_PATH);
    expect(ownServerPath(true)).toBe("/auth/onboarding?external=1");
  });
});
