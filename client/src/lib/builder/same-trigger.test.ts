import { expect, test } from "bun:test";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { runsWith } from "./same-trigger";
import type { ListedAlert } from "./saved-alerts";

const tree = (event: string, amount?: number): WorkflowTree => ({
  trigger: {
    type: "trigger",
    id: "trigger",
    event,
    conditions: amount === undefined ? [] : [{ field: "amount", operator: "gte", value: amount }],
  },
  steps: [],
});
const alert = (id: string, more: Partial<ListedAlert> = {}): ListedAlert => ({
  id,
  tree: tree("raid"),
  isEnabled: true,
  isFromApp: false,
  groupIds: [],
  ...more,
});
const ids = ({ joins, beside }: ReturnType<typeof runsWith>) => [joins?.id, beside.map(({ id }) => id)];

test.each<[string, string | null, ListedAlert[], [string | undefined, string[]]]>([
  ["one that is on becomes one with it", null, [alert("a")], ["a", []]],
  ["one that is off stays apart", null, [alert("a", { isEnabled: false })], [undefined, ["a"]]],
  ["one an app added stays apart", null, [alert("a", { isFromApp: true })], [undefined, ["a"]]],
  ["one in other groups stays apart", null, [alert("a", { groupIds: ["g"] })], [undefined, ["a"]]],
  [
    "one in the same groups does not, whatever their order",
    "self",
    [alert("self", { groupIds: ["g", "h"] }), alert("a", { groupIds: ["h", "g"] })],
    ["a", []],
  ],
  [
    "an app's own never becomes one with another",
    "self",
    [alert("self", { isFromApp: true }), alert("a")],
    [undefined, ["a"]],
  ],
  [
    "one with a check of its own does not always run along",
    null,
    [alert("a", { tree: tree("raid", 5) })],
    [undefined, []],
  ],
  ["it is not beside itself", "self", [alert("self")], [undefined, []]],
])("%s", (_name, id, alerts, want) => {
  expect(ids(runsWith(tree("raid"), id, alerts))).toEqual(want);
});

test("one without the check runs along, but never becomes one with it", () => {
  expect(ids(runsWith(tree("raid", 5), null, [alert("every")]))).toEqual([undefined, ["every"]]);
});
