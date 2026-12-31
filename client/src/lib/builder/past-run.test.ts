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
