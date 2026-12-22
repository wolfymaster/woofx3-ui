import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

// A Convex function module evaluates server code (`process.env`) on load, which the dev server does not tree-shake.
test("the client takes no values from Convex function modules", () => {
  const root = join(import.meta.dir, "..");
  const offenders: string[] = [];
  for (const file of new Glob("**/*.{ts,tsx}").scanSync(root)) {
    if (file.includes(".test.")) {
      continue;
    }
    const source = readFileSync(join(root, file), "utf8");
    // Top-level modules of convex/ are the function modules; lib/ and _generated/ are safe to load.
    for (const [statement] of source.matchAll(/^import (?!type )[^;]*?from "@convex\/\w+";/gm)) {
      offenders.push(`${file}: ${statement}`);
    }
  }
  expect(offenders).toEqual([]);
});
