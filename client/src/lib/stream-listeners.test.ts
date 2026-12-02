import { describe, expect, test } from "bun:test";
import { listenerTakes, type StreamListener, streamTypesUnion } from "./stream-listeners";

function listener(types: string[]): StreamListener {
  return { types: new Set(types), callback: () => {} };
}

describe("streamTypesUnion", () => {
  test("unions every listener's types, unique and sorted", () => {
    const union = streamTypesUnion([
      listener(["follow.received", "bits.cheered"]),
      listener(["ad_break.started", "follow.received"]),
    ]);
    expect(union).toEqual(["ad_break.started", "bits.cheered", "follow.received"]);
  });

  test("is empty without listeners", () => {
    expect(streamTypesUnion([])).toEqual([]);
  });
});

describe("listenerTakes", () => {
  test("hands a listener only the types it asked for", () => {
    const adBreaks = listener(["ad_break.started"]);
    expect(listenerTakes(adBreaks, "ad_break.started")).toBe(true);
    expect(listenerTakes(adBreaks, "follow.received")).toBe(false);
  });
});
