import { describe, expect, spyOn, test } from "bun:test";
import { MarketplaceError } from "./marketplaceApi";
import { acquireRefusal, contentRefusal, publicListingIsFree } from "./marketplaceEntitlement";

describe("acquireRefusal", () => {
  test("a listing that costs money has not been bought", () => {
    const err = new MarketplaceError(402, "payment_required", "this listing costs 900 usd for this buyer");
    expect(acquireRefusal(err, "Cozy Alerts")).toBe("Cozy Alerts hasn't been bought in this account.");
  });

  test("an unavailable listing says why, in the marketplace's words", () => {
    const err = new MarketplaceError(
      409,
      "listing_unavailable",
      "this listing has no pricing yet, so nobody can install it"
    );
    expect(acquireRefusal(err, "Cozy Alerts")).toBe("this listing has no pricing yet, so nobody can install it");
  });

  test("an engine that is too old is told which release it needs", () => {
    const err = new MarketplaceError(
      409,
      "engine_too_old",
      'module "mod" requires engine 0.90.0 or newer, but the engine is 0.88.0'
    );
    expect(acquireRefusal(err, "Cozy Alerts")).toBe(
      "This add-on needs woofx3 0.90.0 or newer; your engine is on 0.88.0."
    );
  });

  test("a missing listing is gone from the marketplace", () => {
    expect(acquireRefusal(new MarketplaceError(404, "listing_not_found", "listing not found"), "Cozy Alerts")).toBe(
      "Cozy Alerts is no longer in the marketplace."
    );
  });

  test("anything else is a failure, not a refusal", () => {
    for (const err of [
      new MarketplaceError(500, "internal_error", "boom"),
      new MarketplaceError(409, "something_else", "?"),
      new Error("network"),
      "nope",
    ]) {
      expect(acquireRefusal(err, "Cozy Alerts")).toBeNull();
    }
  });
});

describe("publicListingIsFree", () => {
  test("only an explicit free pricing is free", () => {
    expect(publicListingIsFree({ listing: { id: "counter", pricing: { mode: "free", currency: "usd" } } })).toBe(true);
  });

  test("unpriced, paid, or unrecognised pricing is not free", () => {
    for (const pricing of [
      null,
      undefined,
      { mode: "paid", amountCents: 500, currency: "usd" },
      { mode: "FREE" },
      "free",
      0,
    ]) {
      expect(publicListingIsFree({ listing: { id: "counter", pricing } })).toBe(false);
    }
  });

  test("a listing that cannot be read is not free", () => {
    expect(publicListingIsFree(null)).toBe(false);
    expect(publicListingIsFree({})).toBe(false);
    expect(publicListingIsFree({ listing: "counter" })).toBe(false);
  });
});

describe("contentRefusal", () => {
  test("content the account does not hold has not been bought", () => {
    const err = new MarketplaceError(403, "not_entitled", "this account does not hold this listing");
    expect(contentRefusal(err, "Cozy Alerts")).toBe("Cozy Alerts hasn't been bought in this account.");
  });

  test("content refused for want of a token gives friendly copy and logs the cause", () => {
    const logged = spyOn(console, "error").mockImplementation(() => {});
    const message = contentRefusal(new MarketplaceError(401, "unauthorized", "x"), "Cozy Alerts");
    expect(message).toBe("Installing from the marketplace isn't available right now. Try again later.");
    expect(logged.mock.calls.join(" ")).toContain("MARKETPLACE_CONVEX_TOKEN");
    logged.mockRestore();
  });

  test("anything else is a failure, not a refusal", () => {
    expect(contentRefusal(new MarketplaceError(404, "module_not_found", "x"), "Cozy Alerts")).toBeNull();
    expect(contentRefusal(new Error("network"), "Cozy Alerts")).toBeNull();
  });
});
