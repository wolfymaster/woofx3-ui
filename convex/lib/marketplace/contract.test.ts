import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { generateMarketplaceTypes, MARKETPLACE_TYPES_SCRIPT } from "../../../scripts/marketplace/generate";

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

test("schema.generated.ts is what the vendored spec generates", async () => {
  expect(
    read("schema.generated.ts") === (await generateMarketplaceTypes()),
    `schema.generated.ts is stale: run \`${MARKETPLACE_TYPES_SCRIPT}\` and commit the result`
  ).toBe(true);
});
