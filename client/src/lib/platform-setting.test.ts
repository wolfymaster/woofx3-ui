import { describe, expect, test } from "bun:test";
import type { ConditionConfig } from "@woofx3/api";
import { unownedConditionPhrases, withFieldConditions } from "./alert-triggers";
import { sentenceParts, sentenceText } from "./condition-sentence";
import { parseConfigFields } from "./parse-config-fields";
import { joinWaitConditions, splitWaitConditions } from "./wait-event";
import { ANY_CONDITION, conditionsToFieldValues, fieldValuesToConditions } from "./workflow-presets-json";

const fields = parseConfigFields([
  {
    id: "from",
    label: "Platform",
    type: "select",
    eventPath: "platform",
    scope: "envelope",
    source: { kind: "platforms" },
    anyText: "on any platform",
    prefix: "on",
  },
]);
const onTwitch: ConditionConfig = { field: "${trigger.platform}", operator: "eq", value: "twitch" };

describe("a trigger setting that filters on the platform", () => {
  test("offers the platforms by name", () => {
    expect(fields[0]?.options).toContainEqual({ value: "twitch", label: "Twitch" });
  });

  test("is saved on the envelope and read back", () => {
    expect(fieldValuesToConditions(fields, { from: "twitch" })).toEqual([onTwitch]);
    expect(conditionsToFieldValues(fields, [onTwitch])).toEqual({ from: "twitch" });
  });

  test("saves no condition for any platform", () => {
    expect(withFieldConditions([onTwitch], fields, { from: ANY_CONDITION })).toEqual([]);
  });

  test("leaves a payload field of the same name alone", () => {
    const payload: ConditionConfig = { field: "${trigger.data.platform}", operator: "eq", value: "pc" };
    expect(conditionsToFieldValues(fields, [payload])).toEqual({ from: ANY_CONDITION });
    expect(withFieldConditions([payload], fields, { from: "twitch" })).toEqual([payload, onTwitch]);
  });

  test("limits a wait to a platform", () => {
    const saved = joinWaitConditions(fields, { from: "twitch" }, []);
    expect(saved).toEqual([{ field: "${event.platform}", operator: "eq", value: "twitch" }]);
    expect(splitWaitConditions(fields, saved ?? [])).toEqual({ values: { from: "twitch" }, checks: [] });
  });

  test("reads as part of the sentence", () => {
    const read = (from: string | null) => sentenceText(sentenceParts("Someone follows {from}", fields, { from }));
    expect(read("twitch")).toBe("Someone follows on Twitch");
    expect(read(ANY_CONDITION)).toBe("Someone follows on any platform");
  });

  test("still reads as words where no setting shows it", () => {
    expect(unownedConditionPhrases([onTwitch], [])).toEqual(['platform is "twitch"']);
  });
});
