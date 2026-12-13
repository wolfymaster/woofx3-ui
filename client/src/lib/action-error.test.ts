import { describe, expect, test } from "bun:test";
import { ConvexError } from "convex/values";
import { actionErrorMessage, convexRequestId, isPlanLimitRefusal } from "./action-error";

describe("actionErrorMessage", () => {
  test("uses a ConvexError's string data", () => {
    expect(actionErrorMessage(new ConvexError("That user is already banned."))).toBe("That user is already banned.");
  });

  test("uses a coded ConvexError's message", () => {
    expect(actionErrorMessage(new ConvexError({ code: "no_customer", message: "Choose a plan first." }))).toBe(
      "Choose a plan first."
    );
  });

  test("cuts the message out of Convex's wrapper around a plain Error", () => {
    const wrapped = new Error(
      "[CONVEX A(moderation:banUser)] [Request ID: abc] Server Error\nUncaught Error: Twitch is not connected for this instance\n    at handler (../convex/moderation.ts:10:5)"
    );
    expect(actionErrorMessage(wrapped)).toBe("Twitch is not connected for this instance");
  });

  test("turns production's bare Server Error into a line with the request id", () => {
    const production = new Error("[CONVEX A(moderation:banUser)] [Request ID: 7f3a9c] Server Error");
    expect(actionErrorMessage(production)).toBe("Something went wrong (request 7f3a9c)");
    expect(actionErrorMessage(new Error("Server Error"))).toBe("Something went wrong");
  });

  test("passes other messages through", () => {
    expect(actionErrorMessage(new Error("Network down"))).toBe("Network down");
    expect(actionErrorMessage("plain")).toBe("plain");
  });
});

describe("convexRequestId", () => {
  test.each([
    ["[CONVEX M(invitations:accept)] [Request ID: 7f3a9c] Server Error", "7f3a9c"],
    ["[CONVEX M(invitations:accept)] [Request ID: abc] Server Error\nUncaught Error: boom", "abc"],
    ["Network down", null],
  ])("%s", (message, requestId) => {
    expect(convexRequestId(new Error(message))).toBe(requestId);
  });
});

describe("isPlanLimitRefusal", () => {
  test.each([
    [new ConvexError({ code: "managed_engine_limit", message: "x" }), true],
    [new ConvexError({ code: "seats_full", message: "x" }), true],
    [new ConvexError({ code: "no_customer", message: "x" }), false],
    [new ConvexError("plain"), false],
    [new Error("boom"), false],
  ])("%#", (error, expected) => {
    expect(isPlanLimitRefusal(error)).toBe(expected);
  });
});
