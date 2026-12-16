import { describe, expect, test } from "bun:test";
import type { Workflow, WorkflowGroup } from "@/engine/types";
import { cardGroupIds, cardsInGroup, cardsReleasedBy, cardWorkflowIds, groupableCards } from "@/lib/workflow-groups";

function workflow(id: string, event: string, groupIds: string[], conditions: unknown[] = []): Workflow {
  return {
    engineWorkflowId: id,
    definition: { name: id, trigger: { type: "event", event, conditions }, tasks: [] },
    isEnabled: true,
    groupIds,
    createdAt: 0,
    updatedAt: 0,
  };
}

const AMOUNT_FIELD = ["$", "{trigger.data.amount}"].join("");
const bigCheer = [{ field: AMOUNT_FIELD, operator: "gte", value: 100 }];

describe("groupableCards", () => {
  test("one card per event and set of conditions, with every workflow on it", () => {
    const cards = groupableCards(
      [
        workflow("w-1", "bits.cheered", []),
        workflow("w-2", "bits.cheered", [], bigCheer),
        workflow("w-3", "bits.cheered", [], bigCheer),
        workflow("w-4", "follow.received", []),
      ],
      []
    );
    expect(cards.map(cardWorkflowIds)).toEqual([["w-1"], ["w-2", "w-3"], ["w-4"]]);
    expect(cards[1]?.conditionsLabel).not.toBe("");
  });
});

describe("cardGroupIds", () => {
  test("a card is in a group only when all of its workflows are", () => {
    const [card] = groupableCards(
      [workflow("w-1", "bits.cheered", ["g-1", "g-2"]), workflow("w-2", "bits.cheered", ["g-1"])],
      []
    );
    expect(card && cardGroupIds(card)).toEqual(["g-1"]);
  });

  test("a card partly in a group is not in it", () => {
    const [card] = groupableCards([workflow("w-1", "bits.cheered", ["g-1"]), workflow("w-2", "bits.cheered", [])], []);
    expect(card && cardGroupIds(card)).toEqual([]);
  });
});

describe("cardsInGroup", () => {
  test("counts a card once however many workflows it has", () => {
    const cards = groupableCards(
      [
        workflow("w-1", "bits.cheered", ["g-1"], bigCheer),
        workflow("w-2", "bits.cheered", ["g-1"], bigCheer),
        workflow("w-3", "follow.received", ["g-1"]),
        workflow("w-4", "raid.received", []),
      ],
      []
    );
    expect(cardsInGroup(cards, "g-1").map(cardWorkflowIds)).toEqual([["w-1", "w-2"], ["w-3"]]);
  });
});

describe("cardsReleasedBy", () => {
  const group = (id: string, enabled: boolean, memberIds: string[]): WorkflowGroup => ({
    engineGroupId: id,
    name: id,
    description: "",
    enabled,
    memberIds,
  });
  const cards = groupableCards(
    [
      workflow("w-1", "bits.cheered", ["a"], bigCheer),
      workflow("w-2", "bits.cheered", ["a", "b"], bigCheer),
      workflow("w-3", "follow.received", ["a", "b"]),
    ],
    []
  );

  test("counts the cards with a workflow no other group that is on holds", () => {
    const a = group("a", true, ["w-1", "w-2", "w-3"]);
    const b = group("b", true, ["w-2", "w-3"]);
    expect(cardsReleasedBy(a, [a, b], cards)).toBe(1);
  });

  test("a card of two workflows counts once", () => {
    const a = group("a", true, ["w-1", "w-2", "w-3"]);
    expect(cardsReleasedBy(a, [a], cards)).toBe(2);
  });

  test("a group that is off changes nothing", () => {
    const a = group("a", false, ["w-1", "w-2", "w-3"]);
    expect(cardsReleasedBy(a, [a], cards)).toBe(0);
  });
});
