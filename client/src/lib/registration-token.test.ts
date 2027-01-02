import { describe, expect, test } from "bun:test";
import { connectFailureMessage, registrationTokenArgs } from "./registration-token";

describe("registration token", () => {
  test.each([
    ["closed", null, {}],
    ["blank", "  ", {}],
    ["typed", "  tok-123 ", { registrationToken: "tok-123" }],
  ])("a %s field sends %p", (_name, value, expected) => {
    expect(registrationTokenArgs(value)).toEqual(expected);
  });

  test("a failed connect asks to check the token that was sent, or to add one", () => {
    expect(connectFailureMessage("tok-123")).toContain("Check the address and registration token");
    expect(connectFailureMessage(null)).toContain("add a registration token");
    expect(connectFailureMessage(" ")).toBe(connectFailureMessage(null));
  });
});
