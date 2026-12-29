import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// A buy button that opens the provider's page without asking whether this visitor pays on ours would send buyers away
// unnoticed. The list is written out so that a new caller has to be added here on purpose.

const CLIENT_SRC = join(import.meta.dir, "..");
const OPENS_PROVIDER_PAGE =
  /api\.(?:billingCommands\.(?:startCheckout|startAwakePackCheckout|startMarketplaceCheckout|paymentMethodSession|openPortal)|sponsorships\.(?:start|paymentMethodSession))\b/;
const PICKS_OUR_PAGE = /\buseOwn(?:Checkout|CheckoutEnabled|BillingSettings)\(\)/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return /(?<!\.test)\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

test("every file that can open a provider page asks for ours first", () => {
  const callers = sourceFiles(CLIENT_SRC).filter((file) => OPENS_PROVIDER_PAGE.test(readFileSync(file, "utf8")));
  expect(callers.map((file) => relative(CLIENT_SRC, file)).sort()).toEqual([
    "account-portal/pages/plans.tsx",
    "account-portal/payment-details-card.tsx",
    "account-portal/sponsorship-section.tsx",
    "billing/buy-hours-button.tsx",
    "engine/convex/marketplace.ts",
    "pages/auth/onboarding-plans.tsx",
    "sponsorship/SponsorStart.tsx",
  ]);
  const undecided = callers.filter((file) => !PICKS_OUR_PAGE.test(readFileSync(file, "utf8")));
  expect(undecided.map((file) => relative(CLIENT_SRC, file))).toEqual([]);
});
