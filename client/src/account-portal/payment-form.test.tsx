import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { Id } from "@convex/_generated/dataModel";
import type { PaymentPage } from "@convex/embeddedCheckout";
import type { Purchase } from "@convex/lib/purchase";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Every outside effect the form has, in the order it happened. The payment provider's elements are a network boundary.
let steps: unknown[] = [];
let checkoutResult: unknown;
let confirmResult: unknown;
let termsError: Error | null = null;

const convexReact = await import("convex/react");
mock.module("convex/react", () => ({
  ...convexReact,
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useMutation: () => async () => null,
  useQuery: () => ({ _id: "user-1", email: "buyer@example.com" }),
  useAction: (action: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    steps.push([getFunctionName(action), args]);
    if (termsError !== null) {
      throw termsError;
    }
    return null;
  },
}));
mock.module("@stripe/react-stripe-js/checkout", () => ({
  useCheckoutElements: () => checkoutResult,
  BillingAddressElement: () => <div data-testid="element-address" />,
  PaymentElement: (props: { options?: unknown }) => (
    <div data-testid="element-payment" data-options={JSON.stringify(props.options ?? null)} />
  ),
  TaxIdElement: () => <div data-testid="element-tax-id" />,
}));
// Radix's checkbox measures the DOM, which the test renderer lacks.
mock.module("@/components/ui/checkbox", () => ({
  Checkbox: (props: { checked: boolean; onCheckedChange: (checked: boolean) => void; "data-testid"?: string }) => (
    <input
      type="checkbox"
      checked={props.checked}
      onChange={() => props.onCheckedChange(!props.checked)}
      data-testid={props["data-testid"]}
    />
  ),
}));

const { PaymentForm } = await import("./payment-form");

const instanceId = "instance-1" as Id<"instances">;
const PACK: Purchase = { kind: "pack", instanceId };
const PLAN: Purchase = { kind: "plan", accountId: "account-1" as Id<"accounts">, plan: "pro", interval: "month" };
const PAGE: PaymentPage = {
  clientSecret: "cs_1_secret",
  publishableKey: "pk_test_1",
  checkoutId: "c1",
  returnUrl: "https://app.test/account?checkout=done&checkoutId=c1",
  cancelUrl: "https://app.test/account?checkout=cancelled",
};

const money = (minorUnitsAmount: number) => ({ minorUnitsAmount, amount: `$${(minorUnitsAmount / 100).toFixed(2)}` });

function session(changes: Record<string, unknown> = {}) {
  return {
    type: "success",
    checkout: {
      status: { type: "open" },
      email: null,
      lineItems: [{ id: "li_1", name: "Pro", quantity: 1, subtotal: money(15_000) }],
      total: {
        subtotal: money(15_000),
        discount: money(0),
        taxExclusive: money(1_200),
        appliedBalance: money(0),
        total: money(16_200),
      },
      tax: { status: "ready" },
      recurring: { interval: "month", dueNext: { total: money(16_200) } },
      discountAmounts: null,
      applyPromotionCode: async (code: string) => {
        steps.push(["applyPromotionCode", code]);
        return { type: "error", error: { message: "That code has ended." } };
      },
      removePromotionCode: async () => ({ type: "success" }),
      confirm: async (args: unknown) => {
        steps.push(["confirm", args]);
        return confirmResult;
      },
      ...changes,
    },
  };
}

const realWindow = globalThis.window;
let mounted: ReactTestRenderer | null = null;

beforeEach(() => {
  steps = [];
  checkoutResult = session();
  confirmResult = { type: "success" };
  termsError = null;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: { location: { assign: (url: string) => steps.push(["leave", url]) } },
  });
});

afterEach(async () => {
  await act(async () => mounted?.unmount());
  mounted = null;
  Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: realWindow });
});

async function render(purchase: Purchase, page = PAGE) {
  await act(async () => {
    mounted = create(<PaymentForm purchase={purchase} page={page} />);
  });
  const root = () => {
    if (mounted === null) {
      throw new Error("the form is not mounted");
    }
    return mounted.root;
  };
  const all = (testId: string) =>
    root().findAll((node) => typeof node.type === "string" && node.props["data-testid"] === testId);
  const one = (testId: string) => {
    const [node] = all(testId);
    if (node === undefined) {
      throw new Error(`no ${testId}`);
    }
    return node;
  };
  return {
    all,
    text: () => JSON.stringify(mounted?.toJSON()),
    change: (testId: string, value?: string) => act(async () => one(testId).props.onChange({ target: { value } })),
    click: (testId: string) => act(async () => one(testId).props.onClick()),
    press: (testId: string, key: string) =>
      act(async () => {
        const preventDefault = () => steps.push(["preventDefault", key]);
        one(testId).props.onKeyDown({ key, preventDefault });
      }),
    submit: () => act(async () => one("form-checkout").props.onSubmit({ preventDefault: () => undefined })),
  };
}

describe("PaymentForm", () => {
  test("nothing is confirmed until the terms are accepted", async () => {
    const form = await render(PACK);
    await form.submit();
    expect(form.text()).toContain("Accept the terms of service");
    expect(steps).toEqual([]);
  });

  test("the acceptance is recorded, then the payment confirmed, then the buyer sent back", async () => {
    const form = await render(PACK);
    await form.change("checkbox-accept-terms");
    await form.submit();
    expect(steps).toEqual([
      ["embeddedCheckout:acceptTerms", { purchase: PACK, checkoutId: "c1" }],
      ["confirm", { redirect: "if_required", email: "buyer@example.com" }],
      ["leave", PAGE.returnUrl],
    ]);
  });

  test("a declined card says so and keeps the buyer on the page", async () => {
    confirmResult = { type: "error", error: { message: "Your card was declined." } };
    const form = await render(PACK);
    await form.change("checkbox-accept-terms");
    await form.submit();
    expect(form.text()).toContain("Your card was declined.");
    expect(steps.map((step) => (step as unknown[])[0])).not.toContain("leave");
    expect(form.all("button-pay")[0]?.props.disabled).toBe(false);
  });

  test("a payment is never confirmed when the acceptance could not be recorded", async () => {
    termsError = new Error("down");
    const form = await render(PACK);
    await form.change("checkbox-accept-terms");
    await form.submit();
    expect(steps.map((step) => (step as unknown[])[0])).toEqual(["embeddedCheckout:acceptTerms"]);
    expect(form.all("text-payment-problem").length).toBe(1);
  });

  test("offers to save details with the provider only to a first-time buyer", async () => {
    const offered = async (purchase: Purchase) => {
      const { all } = await render(purchase);
      return all("element-payment")[0]?.props["data-options"];
    };
    expect(await offered(PLAN)).toBe("null");
    const hidden = JSON.stringify({ wallets: { link: "never" } });
    expect(await offered({ kind: "card", sponsorshipId: "s1" })).toBe(hidden);
    checkoutResult = session({ email: "known@example.com" });
    expect(await offered(PLAN)).toBe(hidden);
  });

  test("a returning customer's email is the session's, and is not asked for", async () => {
    checkoutResult = session({ email: "known@example.com" });
    const form = await render(PACK);
    expect(form.all("input-checkout-email")).toEqual([]);
    await form.change("checkbox-accept-terms");
    await form.submit();
    expect(steps[1]).toEqual(["confirm", { redirect: "if_required" }]);
  });

  test("the order shows tax, the total and what renews", async () => {
    const text = (await render(PLAN)).text();
    for (const shown of ["$150.00", "$12.00", "$162.00", "every ", "until you cancel"]) {
      expect(text).toContain(shown);
    }
  });

  test("only a plan bought without a code takes one, and a refused code says why", async () => {
    expect((await render(PACK)).all("input-promotion-code")).toEqual([]);
    expect((await render({ ...PLAN, promotionCode: "SAVE" })).all("input-promotion-code")).toEqual([]);
    const form = await render(PLAN);
    await form.change("input-promotion-code", " OLD ");
    await form.click("button-apply-promotion-code");
    expect(steps).toEqual([["applyPromotionCode", "OLD"]]);
    expect(form.text()).toContain("That code has ended.");
  });

  test("Enter in the code field applies the code instead of paying", async () => {
    const form = await render(PLAN);
    await form.press("input-promotion-code", "Enter");
    expect(steps).toEqual([["preventDefault", "Enter"]]);
    steps = [];
    await form.change("input-promotion-code", "SAVE");
    await form.press("input-promotion-code", "a");
    expect(steps).toEqual([]);
    await form.press("input-promotion-code", "Enter");
    expect(steps).toEqual([
      ["preventDefault", "Enter"],
      ["applyPromotionCode", "SAVE"],
    ]);
  });

  test("a sponsorship asks for no tax ID, and a new card for nothing but the card", async () => {
    const sponsorship = await render({ kind: "sponsorship", amountCents: 10_000, interval: "once" });
    expect(sponsorship.all("element-tax-id")).toEqual([]);
    expect(sponsorship.all("element-address").length).toBe(1);

    const card = await render({ kind: "card", sponsorshipId: "s1" }, { ...PAGE, checkoutId: null });
    expect(card.all("element-address")).toEqual([]);
    expect(card.all("checkbox-accept-terms")).toEqual([]);
    await card.submit();
    expect(steps).toEqual([
      ["confirm", { redirect: "if_required" }],
      ["leave", PAGE.returnUrl],
    ]);
  });

  test("an expired session offers a fresh start instead of a form", async () => {
    checkoutResult = session({ status: { type: "expired" } });
    const form = await render(PACK);
    expect(form.all("form-checkout")).toEqual([]);
    expect(form.all("button-start-again").length).toBe(1);
  });

  test("a checkout paid or closed elsewhere is never confirmed, and offers a fresh start", async () => {
    termsError = new ConvexError({ code: "checkout_in_progress", message: "A payment is being confirmed." });
    const form = await render(PACK);
    await form.change("checkbox-accept-terms");
    await form.submit();
    expect(steps.map((step) => (step as unknown[])[0])).toEqual(["embeddedCheckout:acceptTerms"]);
    expect(form.all("form-checkout")).toEqual([]);
    expect(form.all("text-checkout-ended").length).toBe(1);
    expect(form.all("button-start-again").length).toBe(1);
  });
});
