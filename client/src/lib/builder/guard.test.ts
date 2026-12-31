import { expect, test } from "bun:test";
import { join } from "node:path";
import { place } from "@woofx3/placement";
import { Glob } from "bun";

const CORE = import.meta.dirname;
const SCREENS = join(CORE, "../../components/builder");

/**
 * The builder offers whatever is installed, so its code may not know any of it by name.
 * Events, topics and references to a module's entries are all written with a dot or a
 * colon, and the only other words here that are belong to Tailwind.
 */
const NAMED = /^[a-z][\w-]*([.:][a-z*][\w*-]*)+$/i;
const TAILWIND_VARIANT = /^(sm|md|lg|xl|dark|hover|focus|focus-visible|disabled|motion-reduce|group-hover):/;

test("the builder names no category, event or module entry", async () => {
  const categories = new Set<string>(place([], []).categories.map((category) => category.id));
  const named: string[] = [];
  const files = [CORE, SCREENS].flatMap((folder) =>
    [...new Glob("*.{ts,tsx}").scanSync(folder)].map((file) => join(folder, file))
  );
  expect(files.some((file) => file.startsWith(SCREENS))).toBe(true);
  for (const file of files.filter((file) => !/(\.test\.tsx?|\/test-rows\.ts)$/.test(file))) {
    const source = await Bun.file(file).text();
    const code = source.replace(/^.*\bfrom ".*";$/gm, "");
    const words = [...code.matchAll(/"([^"\n]*)"/g)].map((match) => match[1]);
    named.push(...words.filter((word) => categories.has(word) || (NAMED.test(word) && !TAILWIND_VARIANT.test(word))));
  }
  expect(named).toEqual([]);
});
