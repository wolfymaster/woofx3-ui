import { expect, test } from "bun:test";
import { join } from "node:path";
import { CATEGORIES } from "@woofx3/placement";
import { Glob } from "bun";

/**
 * The builder offers whatever is installed, so its code may not know any of it by name.
 * Events, topics and references to a module's entries are all written with a dot or a
 * colon, and no other word in this folder is.
 */
test("the builder names no category, event or module entry", async () => {
  const categories = new Set<string>(CATEGORIES.map((category) => category.id));
  const named: string[] = [];
  for await (const file of new Glob("*.ts").scan(import.meta.dirname)) {
    if (file.endsWith(".test.ts")) {
      continue;
    }
    const source = await Bun.file(join(import.meta.dirname, file)).text();
    const code = source.replace(/^.*\bfrom ".*";$/gm, "");
    const words = [...code.matchAll(/"([^"\n]*)"/g)].map((match) => match[1]);
    named.push(...words.filter((word) => categories.has(word) || /^[\w-]+([.:][\w*-]+)+$/.test(word)));
  }
  expect(named).toEqual([]);
});
