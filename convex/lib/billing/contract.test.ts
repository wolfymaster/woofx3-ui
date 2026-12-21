import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BILLING_TYPES_SCRIPT, generateBillingTypes } from "../../../scripts/billing/generate";

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

test("schema.generated.ts is what the vendored spec generates", async () => {
  expect(
    read("schema.generated.ts") === (await generateBillingTypes()),
    `schema.generated.ts is stale: run \`${BILLING_TYPES_SCRIPT}\` and commit the result`
  ).toBe(true);
});
