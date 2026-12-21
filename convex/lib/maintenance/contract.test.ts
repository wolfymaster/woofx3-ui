import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { generateMaintenanceTypes, MAINTENANCE_TYPES_SCRIPT } from "../../../scripts/maintenance/generate";

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

test("schema.generated.ts is what the vendored spec generates", async () => {
  expect(
    read("schema.generated.ts") === (await generateMaintenanceTypes()),
    `schema.generated.ts is stale: run \`${MAINTENANCE_TYPES_SCRIPT}\` and commit the result`
  ).toBe(true);
});
