import { expect, test } from "bun:test";
import { Glob } from "bun";

const SRC = new URL("../../", import.meta.url).pathname;

/** What `alerts.newBuilder` replaces, and every file that may still use it. */
const OLD: Record<string, string[]> = {
  "flow/object-action-picker": [
    "components/alerts/trigger-sentence.tsx",
    "components/dashboard/widgets/macro-action-step.tsx",
    // Only for telling a key press in the picker from one in the dialog.
    "components/dashboard/widgets/macro-pad-config-modal.tsx",
    "components/flow/flow-editor.tsx",
  ],
  "flow/step-inline-editor": [
    "components/alerts/trigger-sentence.tsx",
    "components/dashboard/widgets/macro-action-step.tsx",
    "components/flow/flow-editor.tsx",
  ],
  "flow/flow-editor": [
    "components/commands/command-when-card.tsx",
    "components/workflows/workflow-editor.tsx",
    "components/workflows/workflow-flow-editor.tsx",
    "pages/command-editor.tsx",
  ],
  "alerts/event-trigger-list": [
    "components/resources/resource-action-editors.tsx",
    "components/resources/resource-trigger-editors.tsx",
    "pages/alerts.tsx",
  ],
  "workflows/workflow-editor": ["pages/workflows.tsx"],
  "workflows/workflow-flow-editor": ["pages/workflows.tsx"],
  // Each of these is chosen over its replacement by the page named here, when the flag is off.
  "resources/resource-action-editors": ["components/resources/resource-kind-page.tsx"],
  "resources/resource-trigger-editors": ["components/resources/resource-kind-page.tsx"],
  "commands/command-when-card": ["pages/command-editor.tsx"],
  "widgets/macro-action-step": ["components/dashboard/widgets/macro-pad-config-modal.tsx"],
};

test("the pickers and editors the alert builder replaces are used nowhere new", async () => {
  const found: Record<string, string[]> = Object.fromEntries(Object.keys(OLD).map((old) => [old, []]));
  for (const file of new Glob("**/*.{ts,tsx}").scanSync(SRC)) {
    if (file.includes(".test.")) {
      continue;
    }
    const text = await Bun.file(SRC + file).text();
    for (const old of Object.keys(OLD)) {
      const name = old.slice(old.indexOf("/") + 1);
      if (text.includes(`/${old}"`) || text.includes(`"./${name}"`)) {
        found[old].push(file);
      }
    }
  }
  expect(Object.fromEntries(Object.entries(found).map(([old, files]) => [old, files.sort()]))).toEqual(OLD);
});
