import { describe, expect, test } from "bun:test";
import type { Id } from "@convex/_generated/dataModel";
import type { Purchase } from "@convex/lib/purchase";
import { CHECKOUT_PATH, checkoutPath, parsePurchase } from "./purchase";

const accountId = "acct1" as Id<"accounts">;
const instanceId = "inst1" as Id<"instances">;

const purchases: Array<[label: string, purchase: Purchase]> = [
  ["a plan", { kind: "plan", accountId, plan: "pro", interval: "year" }],
  ["a plan with a code", { kind: "plan", accountId, plan: "pro", interval: "month", promotionCode: "SAVE 10&x=1" }],
  ["an hours pack", { kind: "pack", instanceId }],
  ["a module", { kind: "module", instanceId, intentId: "int_1" }],
  ["a sponsorship", { kind: "sponsorship", amountCents: 10_000, interval: "once" }],
  ["a new card", { kind: "card", sponsorshipId: "s1" }],
  ["a new card for a plan", { kind: "planCard", accountId }],
];

describe("the payment page's address", () => {
  test.each(purchases)("%s survives the address", (_label, purchase) => {
    const [path, search] = checkoutPath(purchase).split("?");
    expect(path).toBe(CHECKOUT_PATH);
    expect(parsePurchase(search ?? "")).toEqual(purchase);
  });

  test("a code left undefined is not written into the address", () => {
    const path = checkoutPath({ kind: "plan", accountId, plan: "pro", interval: "month", promotionCode: undefined });
    expect(path).not.toContain("promotionCode");
  });

  test.each([[""], ["kind=nope"], ["kind=toString"], ["kind=plan&accountId=a&plan=pro"], ["kind=pack&instanceId="]])(
    "%p names no purchase",
    (search) => {
      expect(parsePurchase(search)).toBeNull();
    }
  );
});
