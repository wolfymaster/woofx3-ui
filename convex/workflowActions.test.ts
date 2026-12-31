import { describe, expect, test } from "bun:test";
import { ConvexError } from "convex/values";
import { refusalForClient } from "./workflowActions";

describe("refusalForClient", () => {
  test("passes on what the engine refused", () => {
    const refusal = refusalForClient(new Error("Invalid workflow definition: tasks[1].wait.event: required string"));
    expect(refusal).toBeInstanceOf(ConvexError);
    expect((refusal as ConvexError<string>).data).toBe("tasks[1].wait.event: required string");
  });

  test("leaves any other failure as it is", () => {
    const failure = new Error("connect ECONNREFUSED 10.0.0.4:8080");
    expect(refusalForClient(failure)).toBe(failure);
  });
});
