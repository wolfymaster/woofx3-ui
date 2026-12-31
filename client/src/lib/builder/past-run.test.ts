import { expect, test } from "bun:test";
import type { StepRecord } from "@/lib/workflow-run-timeline";
import { allStops, resultsOf, toneOf } from "./past-run";
import type { Stop } from "./sentence";

const stop = (nodeId: string, more: Partial<Stop> = {}): Stop => ({
  nodeId,
  kind: "action",
  label: nodeId,
  parts: [],
  ...more,
});
const record = (taskId: string, status: string, attempt = 1): StepRecord => ({
  taskId,
  status,
  attempt,
  stepIndex: 0,
});

test.each([
  ["worked", stop("a"), [record("a", "completed")], "success"],
  ["failed", stop("a"), [record("a", "failed")], "failure"],
  ["worked on the last try", stop("a"), [record("a", "completed", 2), record("a", "failed", 1)], "success"],
  ["was passed over", stop("a"), [record("a", "skipped")], undefined],
  ["never ran", stop("a"), [], undefined],
  ["set it off", stop("t", { kind: "trigger" }), [], "success"],
  [
    "needed a look-up that failed",
    stop("a", { lookups: [stop("find", { kind: "lookup" })] }),
    [record("find", "failed")],
    "failure",
  ],
])("a stop that %s", (_, shown, records, tone) => {
  expect(toneOf(shown, resultsOf(records))).toBe(tone as never);
});

test("stops inside a condition are found too", () => {
  const line = [stop("if", { kind: "condition", yes: [stop("b")], no: [stop("c")] }), stop("d")];
  expect(allStops(line).map(({ nodeId }) => nodeId)).toEqual(["if", "b", "c", "d"]);
});

test("a step whose alert never played did not work", () => {
  const at = (ms: number) => `2026-12-31T10:00:00.${String(ms).padStart(3, "0")}Z`;
  const steps = [
    { ...record("play", "completed"), startedAt: at(10) },
    { ...record("say", "completed"), startedAt: at(80), stepIndex: 1 },
  ];
  const alert = { engineAlertId: "x", status: "failed", error: "no widget", engineCreatedAt: at(30) };
  const results = resultsOf(steps, [alert]);
  expect(toneOf(stop("play"), results)).toBe("failure");
  expect(results.get("play")?.error).toBe("no widget");
  expect(toneOf(stop("say"), results)).toBe("success");
  expect(toneOf(stop("play"), resultsOf(steps, [{ ...alert, status: "completed" }]))).toBe("success");
});
