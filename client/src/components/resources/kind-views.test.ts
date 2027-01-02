import { describe, expect, test } from "bun:test";
import { COUNTER_KIND, DATABASE_KIND, FORM_KIND, QUEUE_KIND, SCHEDULE_KIND, TIMER_KIND } from "@shared/resource-kinds";
import { kindViewFor } from "@/components/resources/kind-views";

describe("kindViewFor", () => {
  test("has a view made for each built-in kind", () => {
    for (const kind of [COUNTER_KIND, TIMER_KIND, QUEUE_KIND, SCHEDULE_KIND, FORM_KIND]) {
      expect(kindViewFor(kind)).not.toBeNull();
    }
  });

  test("leaves another module's kind, even of the same name, to its declarations", () => {
    expect(kindViewFor("rival:counter")).toBeNull();
    expect(kindViewFor("woofx3_wheel_spin:wheel")).toBeNull();
  });

  test("adds to the triggers of a counter alone, for its goals", () => {
    const view = kindViewFor(COUNTER_KIND);
    expect(view?.triggerDetail).toBeDefined();
    expect(kindViewFor(TIMER_KIND)?.triggerDetail).toBeUndefined();
  });
});

const KINDS = [COUNTER_KIND, TIMER_KIND, QUEUE_KIND, SCHEDULE_KIND, FORM_KIND, DATABASE_KIND];

test.each(KINDS)("%s is never described with workflows to someone who has alerts instead", (kind) => {
  const describe = kindViewFor(kind)?.description;
  expect(describe?.("an alert")).not.toMatch(/workflow/i);
});

test.each([COUNTER_KIND, TIMER_KIND, QUEUE_KIND])("%s says what else can change it", (kind) => {
  expect(kindViewFor(kind)?.description?.("any workflow")).toEndWith("from a chat command, or from any workflow.");
});
