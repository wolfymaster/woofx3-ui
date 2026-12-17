import { describe, expect, test } from "bun:test";
import { isRegistrationToken, registrationFailureMessage } from "./registrationError";

describe("registrationFailureMessage", () => {
  const cases: Array<{ name: string; error: unknown; message: string }> = [
    {
      name: "strips the marker from a refused registration",
      error: new Error("RegistrationRefused: Registration token is invalid"),
      message: "Registration token is invalid",
    },
    {
      name: "strips the marker from a refused authentication",
      error: new Error("AuthenticationRefused: Invalid client credentials"),
      message: "Invalid client credentials",
    },
    { name: "keeps another error's message", error: new Error("fetch failed"), message: "fetch failed" },
    {
      name: "keeps a marker that is not at the start",
      error: new Error("got RegistrationRefused: x"),
      message: "got RegistrationRefused: x",
    },
    { name: "stringifies a non-error", error: "boom", message: "boom" },
  ];

  for (const { name, error, message } of cases) {
    test(name, () => {
      expect(registrationFailureMessage(error)).toBe(message);
    });
  }
});

describe("isRegistrationToken", () => {
  test.each([
    ["the shortest token", "a".repeat(32), true],
    ["the longest token", "a".repeat(256), true],
    ["every allowed character", `${"aZ09_-".repeat(6)}ab`, true],
    ["one character too short", "a".repeat(31), false],
    ["one character too long", "a".repeat(257), false],
    ["a space inside", `${"a".repeat(16)} ${"a".repeat(16)}`, false],
    ["a trailing newline", `${"a".repeat(32)}\n`, false],
    ["a character outside the set", `${"a".repeat(31)}=`, false],
    ["nothing", "", false],
  ])("%s", (_name, value, expected) => {
    expect(isRegistrationToken(value)).toBe(expected);
  });
});
