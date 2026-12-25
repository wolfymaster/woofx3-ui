import { describe, expect, test } from "bun:test";
import { accountMailerFromEnv, invitationMessage, passwordChangedMessage } from "./accountEmails";

describe("invitationMessage", () => {
  test("carries the names the template expects and a link to accept", () => {
    const message = invitationMessage({
      to: "new@example.com",
      accountId: "acct1",
      token: "a b/c",
      siteUrl: "https://app.example",
      inviterName: "Wolfy",
      engineName: "wolfynovice",
      role: "admin",
    });
    expect(message).toEqual({
      template: "account-org-invitation",
      to: "new@example.com",
      variables: {
        inviterName: "Wolfy",
        orgName: "wolfynovice",
        roleName: "an admin",
        inviteUrl: "https://app.example/auth/accept-invite?token=a%20b%2Fc",
      },
      accountId: "acct1",
      idempotencyKey: "org-invitation:a b/c",
    });
  });
});

describe("passwordChangedMessage", () => {
  test("links to the forgot password page and is unique per change", () => {
    const message = passwordChangedMessage({
      to: "me@example.com",
      userId: "u1",
      siteUrl: "https://app.example",
      changedAtMs: 7,
    });
    expect(message.variables).toEqual({ resetUrl: "https://app.example/auth/forgot-password" });
    expect(message.userRef).toBe("u1");
    expect(message.idempotencyKey).toBe("password-changed:u1:7");
  });
});

describe("accountMailerFromEnv", () => {
  test.each([
    ["no url", { MAINTENANCE_API_KEY: "k" }],
    ["no key", { MAINTENANCE_API_URL: "https://m.example" }],
    ["blank key", { MAINTENANCE_API_URL: "https://m.example", MAINTENANCE_API_KEY: "" }],
  ])("is null with %s", (_name, env) => {
    expect(accountMailerFromEnv(env)).toBeNull();
  });

  test("is built when both are set", () => {
    expect(
      accountMailerFromEnv({ MAINTENANCE_API_URL: "https://m.example/", MAINTENANCE_API_KEY: "k" })
    ).not.toBeNull();
  });
});
