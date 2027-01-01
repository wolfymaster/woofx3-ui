import { expect, test } from "bun:test";
import { COUNTER_KIND, DATABASE_KIND, FORM_KIND, QUEUE_KIND, SCHEDULE_KIND, TIMER_KIND } from "@shared/resource-kinds";
import { kindViewFor } from "@/components/resources/kind-views";

const KINDS = [COUNTER_KIND, TIMER_KIND, QUEUE_KIND, SCHEDULE_KIND, FORM_KIND, DATABASE_KIND];

test.each(KINDS)("%s is never described with workflows to someone who has alerts instead", (kind) => {
  const describe = kindViewFor(kind)?.description;
  expect(describe?.("an alert")).not.toMatch(/workflow/i);
});

test.each([COUNTER_KIND, TIMER_KIND, QUEUE_KIND])("%s says what else can change it", (kind) => {
  expect(kindViewFor(kind)?.description?.("any workflow")).toEndWith("from a chat command, or from any workflow.");
});
