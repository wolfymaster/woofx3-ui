import type { Purchase } from "@convex/lib/purchase";

/** Our own payment page. In the account portal, which only App.tsx may import, so callers link to it by path. */
export const CHECKOUT_PATH = "/account/checkout";

/** The payment page's address for a purchase; the address holds the whole purchase, so a reload keeps it. */
export function checkoutPath(purchase: Purchase): string {
  const fields = Object.entries(purchase).filter(([, value]) => value !== undefined);
  return `${CHECKOUT_PATH}?${new URLSearchParams(fields.map(([key, value]) => [key, String(value)]))}`;
}

const FIELDS: Record<Purchase["kind"], readonly string[]> = {
  plan: ["accountId", "plan", "interval"],
  pack: ["instanceId"],
  module: ["instanceId", "intentId"],
  sponsorship: ["amountCents", "interval"],
  card: ["sponsorshipId"],
  planCard: ["accountId"],
};

/**
 * The purchase an address names, or null when it names none. Only its shape is checked: Convex validates every value
 * and decides whether the visitor may buy it.
 */
export function parsePurchase(search: string): Purchase | null {
  const params = new URLSearchParams(search);
  const kind = params.get("kind");
  if (kind === null || !Object.hasOwn(FIELDS, kind)) {
    return null;
  }
  const purchase: Record<string, string | number> = { kind };
  for (const field of FIELDS[kind as Purchase["kind"]]) {
    const value = params.get(field);
    if (value === null || value === "") {
      return null;
    }
    purchase[field] = field === "amountCents" ? Number(value) : value;
  }
  const promotionCode = params.get("promotionCode");
  if (kind === "plan" && promotionCode) {
    purchase.promotionCode = promotionCode;
  }
  return purchase as Purchase;
}
