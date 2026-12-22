import { describe, expect, test } from "bun:test";
import { api, internal } from "./_generated/api";
import { finishScheduledChain, newBackend } from "./lib/convexTest.testing";
import { generateOpaqueToken, hashOpaqueToken } from "./lib/oauthHandoff";
import {
  type SignInClient,
  TWITCH_PENDING_SIGN_IN_TTL_MS,
  TWITCH_SIGN_IN_STATE_SWEEP,
  TWITCH_SIGN_IN_STATE_TTL_MS,
} from "./lib/twitchSignIn";

type Backend = ReturnType<typeof newBackend>;

const PROFILE = {
  twitchId: "T1",
  displayName: "Wolfy",
  email: "wolfy@example.com",
  profileImage: "https://static-cdn.jtvnw.net/wolfy.png",
};

/** A sign-in the app started with a fresh nonce, and the state Convex stored for it. */
async function startSignIn(t: Backend, signInClient: SignInClient) {
  const nonce = generateOpaqueToken();
  const nonceHash = await hashOpaqueToken(nonce);
  const state = generateOpaqueToken();
  const stored = await t.mutation(internal.twitchAuth.storeState, { state, redirectTo: "/", nonceHash, signInClient });
  return { nonce, nonceHash, state, stored };
}

/** The callback's success path: the state consumed, then the Twitch profile held for the sign-in. */
async function finishSignIn(t: Backend, signIn: { state: string }) {
  const consumed = await t.mutation(internal.twitchAuth.validateAndConsumeState, { state: signIn.state });
  if (consumed === null || consumed.nonceHash === null || consumed.signInClient === null) {
    throw new Error("the sign-in state was not stored");
  }
  return t.mutation(internal.twitchAuth.storePendingAuth, {
    ...PROFILE,
    nonceHash: consumed.nonceHash,
    signInClient: consumed.signInClient,
  });
}

describe("desktop sign-in", () => {
  test("the app claims the token once with its nonce, and the token then signs in with the same nonce", async () => {
    const t = newBackend();
    const signIn = await startSignIn(t, "desktop");
    expect(signIn.stored).toBe("stored");
    expect(await t.mutation(api.twitchAuth.claimDesktopSignIn, { nonce: signIn.nonce })).toEqual({
      status: "pending",
    });

    const token = await finishSignIn(t, signIn);

    expect(await t.mutation(api.twitchAuth.claimDesktopSignIn, { nonce: signIn.nonce })).toEqual({
      status: "signed_in",
      token,
    });
    expect(await t.mutation(api.twitchAuth.claimDesktopSignIn, { nonce: signIn.nonce })).toEqual({
      status: "pending",
    });
    expect(
      await t.mutation(internal.twitchAuth.lookupPendingAuth, { token, nonceHash: signIn.nonceHash })
    ).toMatchObject({ twitchId: "T1" });
  });

  test("another nonce learns only that the sign-in is pending, and does not use up the outcome", async () => {
    const t = newBackend();
    const signIn = await startSignIn(t, "desktop");
    const token = await finishSignIn(t, signIn);

    for (const nonce of [generateOpaqueToken(), "not-a-nonce", "", signIn.nonceHash]) {
      expect(await t.mutation(api.twitchAuth.claimDesktopSignIn, { nonce })).toEqual({ status: "pending" });
    }
    expect(await t.mutation(api.twitchAuth.claimDesktopSignIn, { nonce: signIn.nonce })).toEqual({
      status: "signed_in",
      token,
    });
  });

  test("a refused sign-in is reported to the app once", async () => {
    const t = newBackend();
    const signIn = await startSignIn(t, "desktop");
    await t.mutation(internal.twitchAuth.validateAndConsumeState, { state: signIn.state });
    await t.mutation(internal.twitchAuth.storeDesktopSignInFailure, {
      nonceHash: signIn.nonceHash,
      error: "access_denied",
    });

    expect(await t.mutation(api.twitchAuth.claimDesktopSignIn, { nonce: signIn.nonce })).toEqual({
      status: "failed",
      error: "access_denied",
    });
    expect(await t.mutation(api.twitchAuth.claimDesktopSignIn, { nonce: signIn.nonce })).toEqual({
      status: "pending",
    });
  });

  test("an outcome past its time is reported as expired and removed", async () => {
    const t = newBackend();
    const signIn = await startSignIn(t, "desktop");
    await finishSignIn(t, signIn);
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query("twitchDesktopSignIns")
        .withIndex("by_nonce_hash", (q) => q.eq("nonceHash", signIn.nonceHash))
        .unique();
      if (row === null) {
        throw new Error("no desktop outcome stored");
      }
      await ctx.db.patch(row._id, { createdAt: Date.now() - TWITCH_PENDING_SIGN_IN_TTL_MS - 1 });
    });

    expect(await t.mutation(api.twitchAuth.claimDesktopSignIn, { nonce: signIn.nonce })).toEqual({
      status: "expired",
    });
    const left = await t.run((ctx) => ctx.db.query("twitchDesktopSignIns").collect());
    expect(left).toEqual([]);
  });

  test("a second sign-in with a nonce hash already in use is refused until the first is claimed", async () => {
    const t = newBackend();
    const signIn = await startSignIn(t, "desktop");
    const again = () =>
      t.mutation(internal.twitchAuth.storeState, {
        state: generateOpaqueToken(),
        redirectTo: "/",
        nonceHash: signIn.nonceHash,
        signInClient: "desktop",
      });

    expect(await again()).toBe("nonce_in_use");
    await finishSignIn(t, signIn);
    expect(await again()).toBe("nonce_in_use");
    await t.mutation(api.twitchAuth.claimDesktopSignIn, { nonce: signIn.nonce });
    expect(await again()).toBe("stored");
  });
});

describe("web sign-in", () => {
  test("leaves nothing for a desktop claim: the token goes back in the callback URL", async () => {
    const t = newBackend();
    const signIn = await startSignIn(t, "web");
    const token = await finishSignIn(t, signIn);

    expect(await t.mutation(api.twitchAuth.claimDesktopSignIn, { nonce: signIn.nonce })).toEqual({
      status: "pending",
    });
    expect(
      await t.mutation(internal.twitchAuth.lookupPendingAuth, { token, nonceHash: signIn.nonceHash })
    ).toMatchObject({ twitchId: "T1" });
  });

  test("a state stored without a client finishes as a web sign-in", async () => {
    const t = newBackend();
    const nonceHash = await hashOpaqueToken(generateOpaqueToken());
    await t.run((ctx) =>
      ctx.db.insert("twitchOAuthState", { state: "s1", redirectTo: "/", nonceHash, createdAt: Date.now() })
    );

    expect(await t.mutation(internal.twitchAuth.validateAndConsumeState, { state: "s1" })).toEqual({
      redirectTo: "/",
      returnOrigin: null,
      instanceId: null,
      userId: null,
      nonceHash,
      signInClient: "web",
      waiverAccountId: null,
    });
  });

  test("a sign-in must name its client", async () => {
    const t = newBackend();
    const nonceHash = await hashOpaqueToken(generateOpaqueToken());
    await expect(
      t.mutation(internal.twitchAuth.storeState, { state: generateOpaqueToken(), redirectTo: "/", nonceHash })
    ).rejects.toThrow("names the client");
  });
});

describe("sign-in state expiry", () => {
  const nonceHash = "a".repeat(64);
  const insertState = (t: Backend, state: string, age: number) =>
    t.run((ctx) =>
      ctx.db.insert("twitchOAuthState", { state, redirectTo: "/", nonceHash, createdAt: Date.now() - age })
    );
  const states = (t: Backend) => t.run((ctx) => ctx.db.query("twitchOAuthState").collect());
  const sweepJobs = (t: Backend) =>
    t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).filter((job) =>
        job.name.includes("sweepExpiredStates")
      )
    );

  test("the callback refuses an expired state the sweep has not deleted yet", async () => {
    const t = newBackend();
    await insertState(t, "old", TWITCH_SIGN_IN_STATE_TTL_MS + 1);

    expect(await t.mutation(internal.twitchAuth.validateAndConsumeState, { state: "old" })).toBeNull();
    expect(await states(t)).toEqual([]);
  });

  test("starting a sign-in schedules no per-row job", async () => {
    const t = newBackend();
    await startSignIn(t, "web");

    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toEqual([]);
  });

  test("the sweep deletes expired states and keeps live ones", async () => {
    const t = newBackend();
    await insertState(t, "old", TWITCH_SIGN_IN_STATE_TTL_MS + 1);
    await insertState(t, "fresh", 1000);

    expect(await t.mutation(internal.twitchAuth.sweepExpiredStates, {})).toBe(1);
    expect((await states(t)).map((row) => row.state)).toEqual(["fresh"]);
    expect(await sweepJobs(t)).toEqual([]);
  });

  test("the sweep schedules another pass when a batch comes back full", async () => {
    const t = newBackend();
    for (let i = 0; i < TWITCH_SIGN_IN_STATE_SWEEP.batchSize + 1; i++) {
      await insertState(t, `old-${i}`, TWITCH_SIGN_IN_STATE_TTL_MS + 1);
    }

    expect(await t.mutation(internal.twitchAuth.sweepExpiredStates, {})).toBe(TWITCH_SIGN_IN_STATE_SWEEP.batchSize);
    expect(await states(t)).toHaveLength(1);
    expect((await sweepJobs(t)).map((job) => job.args)).toEqual([[{}]]);
  });

  test("a chain of over 20 passes drains the whole backlog", async () => {
    const t = newBackend();
    for (let i = 0; i < 30; i++) {
      await insertState(t, `old-${i}`, TWITCH_SIGN_IN_STATE_TTL_MS + 1);
    }

    await t.mutation(internal.twitchAuth.sweepExpiredStates, { batchSize: 1 });
    await finishScheduledChain(t);
    expect(await states(t)).toEqual([]);
  });
});

describe("where a Twitch sign-in lands", () => {
  test("a sponsor's next survives the round trip through the OAuth state", async () => {
    const t = newBackend();
    const redirectTo = "/sponsor/start?amountCents=25000&interval=month";
    const state = generateOpaqueToken();
    const nonceHash = await hashOpaqueToken(generateOpaqueToken());
    await t.mutation(internal.twitchAuth.storeState, { state, redirectTo, nonceHash, signInClient: "web" });

    const consumed = await t.mutation(internal.twitchAuth.validateAndConsumeState, { state });

    expect(consumed?.redirectTo).toBe(redirectTo);
  });
});

describe("waiver link state", () => {
  async function seedOwner(t: Backend) {
    return t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { name: "Owner" });
      const accountId = await ctx.db.insert("accounts", { name: "Org", ownerId: userId, createdAt: 1 });
      return { userId, accountId };
    });
  }

  test("a waiver link keeps the user and the org it was started for", async () => {
    const t = newBackend();
    const { userId, accountId } = await seedOwner(t);
    const state = generateOpaqueToken();
    expect(
      await t.mutation(internal.twitchAuth.storeState, {
        state,
        redirectTo: "/account",
        userId,
        waiverAccountId: accountId,
      })
    ).toBe("stored");
    expect(await t.mutation(internal.twitchAuth.validateAndConsumeState, { state })).toMatchObject({
      userId,
      waiverAccountId: accountId,
      instanceId: null,
      nonceHash: null,
      signInClient: null,
    });
    expect(await t.mutation(internal.twitchAuth.validateAndConsumeState, { state })).toBeNull();
  });

  test("a waiver link without the user who started it is refused", async () => {
    const t = newBackend();
    const { accountId } = await seedOwner(t);
    await expect(
      t.mutation(internal.twitchAuth.storeState, {
        state: generateOpaqueToken(),
        redirectTo: "/",
        waiverAccountId: accountId,
      })
    ).rejects.toThrow("waiver link");
  });

  test("a waiver link cannot also be a sign-in", async () => {
    const t = newBackend();
    const { userId, accountId } = await seedOwner(t);
    await expect(
      t.mutation(internal.twitchAuth.storeState, {
        state: generateOpaqueToken(),
        redirectTo: "/",
        userId,
        waiverAccountId: accountId,
        nonceHash: await hashOpaqueToken(generateOpaqueToken()),
        signInClient: "web",
      })
    ).rejects.toThrow("waiver link");
  });

  test("an ordinary sign-in is not a waiver link", async () => {
    const t = newBackend();
    const signIn = await startSignIn(t, "web");
    expect(await t.mutation(internal.twitchAuth.validateAndConsumeState, { state: signIn.state })).toMatchObject({
      waiverAccountId: null,
    });
  });
});

describe("the app a sign-in returns to", () => {
  test("a sign-in started on a listed origin ends there, an unlisted one at SITE_URL", async () => {
    const env = {
      SITE_URL: "https://staging.example",
      ADDITIONAL_SITE_URLS: "https://local.example",
      CONVEX_SITE_URL: "https://api.example",
      AUTH_TWITCH_ID: "id",
      AUTH_TWITCH_SECRET: "secret",
    };
    const saved = Object.keys(env).map((name) => [name, process.env[name]] as const);
    Object.assign(process.env, env);
    try {
      const t = newBackend();
      for (const [appOrigin, landsOn] of [
        ["https://local.example", "https://local.example"],
        ["https://evil.example", "https://staging.example"],
      ]) {
        const query = new URLSearchParams({ nonce: generateOpaqueToken(), app_origin: appOrigin });
        const start = await t.fetch(`/api/auth/twitch/start?${query}`);
        const state = new URL(start.headers.get("Location") ?? "").searchParams.get("state") ?? "";
        // A declined consent comes back with no code.
        const answer = new URLSearchParams({ state, error: "access_denied" });
        const callback = await t.fetch(`/api/auth/twitch/callback?${answer}`);
        expect(new URL(callback.headers.get("Location") ?? "").origin).toBe(landsOn);
      }
    } finally {
      for (const [name, value] of saved) {
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
    }
  });
});
