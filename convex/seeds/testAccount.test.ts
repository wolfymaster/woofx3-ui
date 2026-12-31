import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { api, internal } from "../_generated/api";
import { newBackend } from "../lib/convexTest.testing";
import { testAccountFromEnv } from "./testAccount";

const EMAIL = "tester@example.com";
const PASSWORD = "correct horse battery";
const STAGING = "https://stream.woofx3.com";
const configured = { SEED_ACCOUNT_EMAIL: EMAIL, SEED_ACCOUNT_PASSWORD: PASSWORD };

describe("testAccountFromEnv", () => {
  test("reads the account on staging and on a preview", () => {
    for (const site of [STAGING, "https://pr-12-woofx3-ui.woofx3.com"]) {
      expect(testAccountFromEnv({ ...configured, SITE_URL: site })).toEqual({ email: EMAIL, password: PASSWORD });
    }
    expect(testAccountFromEnv({ SITE_URL: STAGING })).toBeNull();
  });

  test.each([
    ["production", "https://stream.woofx3.tv"],
    ["production's bare domain", "https://woofx3.tv"],
    ["a lookalike", "https://woofx3.com.example.com"],
    ["another domain with the same ending", "https://notwoofx3.com"],
    ["no address", undefined],
    ["an address that is not a URL", "stream.woofx3.com"],
  ])("refuses %s with everything set, even marked as a preview", (_name, site) => {
    expect(() => testAccountFromEnv({ ...configured, PREVIEW_DEPLOYMENT: "true", SITE_URL: site })).toThrow("refusing");
  });

  test("refuses half a configuration or a password sign-up would refuse, without repeating either value", () => {
    for (const env of [
      { SEED_ACCOUNT_EMAIL: EMAIL },
      { SEED_ACCOUNT_PASSWORD: PASSWORD },
      { SEED_ACCOUNT_EMAIL: EMAIL, SEED_ACCOUNT_PASSWORD: "short" },
      { SEED_ACCOUNT_EMAIL: "tester", SEED_ACCOUNT_PASSWORD: PASSWORD },
    ]) {
      let message = "";
      try {
        testAccountFromEnv({ ...env, SITE_URL: STAGING });
      } catch (error) {
        message = String(error);
      }
      expect(message).toContain("must");
      expect(message).not.toMatch(/tester|horse|short/);
    }
  });
});

describe("the seed", () => {
  const names = ["SITE_URL", "SEED_ACCOUNT_EMAIL", "SEED_ACCOUNT_PASSWORD", "JWT_PRIVATE_KEY", "CONVEX_SITE_URL"];
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));

  beforeEach(() => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    Object.assign(process.env, {
      ...configured,
      SITE_URL: STAGING,
      JWT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
      CONVEX_SITE_URL: "https://site.test",
    });
  });
  afterEach(() => {
    for (const name of names) {
      if (saved[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = saved[name];
      }
    }
  });

  type Backend = ReturnType<typeof newBackend>;
  const seed = (t: Backend) => t.action(internal.seeds.testAccount.default, {});
  const rows = (t: Backend) =>
    t.run(async (ctx) => ({
      users: await ctx.db.query("users").take(10),
      accounts: await ctx.db.query("authAccounts").take(10),
    }));
  const signIn = (t: Backend, password: string) =>
    t.action(api.auth.signIn, { provider: "password", params: { email: EMAIL, password, flow: "signIn" } });

  test("makes one hashed, verified account that signs in, however often it runs", async () => {
    const t = newBackend();
    expect(await seed(t)).toBe("created");
    expect(await seed(t)).toBe("exists");
    const { users, accounts } = await rows(t);
    expect(users).toEqual([
      {
        _id: expect.any(String),
        _creationTime: expect.any(Number),
        email: EMAIL,
        emailVerificationTime: expect.any(Number),
      },
    ]);
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.secret).toBeString();
    expect(accounts[0]?.secret).not.toContain(PASSWORD);
    expect((await signIn(t, PASSWORD)).tokens).toBeTruthy();
    await expect(signIn(t, "another password")).rejects.toThrow("InvalidSecret");
  });

  test("leaves the password of an account that exists alone", async () => {
    const t = newBackend();
    await seed(t);
    process.env.SEED_ACCOUNT_PASSWORD = "a different password";
    expect(await seed(t)).toBe("exists");
    expect((await signIn(t, PASSWORD)).tokens).toBeTruthy();
  });

  test("never becomes a login for someone else who has the address", async () => {
    const t = newBackend();
    const twitchUser = await t.run((ctx) => ctx.db.insert("users", { email: EMAIL }));
    await t.run((ctx) => ctx.db.patch(twitchUser, { emailVerificationTime: 1 }));
    expect(await seed(t)).toBe("email_in_use");
    expect((await rows(t)).accounts).toEqual([]);

    await t.run((ctx) => ctx.db.patch(twitchUser, { emailVerificationTime: undefined }));
    expect(await seed(t)).toBe("created");
    expect((await rows(t)).accounts[0]?.userId).not.toBe(twitchUser);
  });

  test("creates nothing in production with everything set", async () => {
    process.env.SITE_URL = "https://stream.woofx3.tv";
    const t = newBackend();
    await expect(seed(t)).rejects.toThrow("refusing");
    expect(await rows(t)).toEqual({ users: [], accounts: [] });
  });

  test("creates nothing when no account is configured", async () => {
    delete process.env.SEED_ACCOUNT_EMAIL;
    delete process.env.SEED_ACCOUNT_PASSWORD;
    const t = newBackend();
    expect(await seed(t)).toBe("not_configured");
    expect((await rows(t)).users).toEqual([]);
  });
});
