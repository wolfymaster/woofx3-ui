import { describe, expect, test } from "bun:test";
import {
  pressEscape,
  SEQUENCE_MAX_GAP_MS,
  SEQUENCE_PRESSES,
  SEQUENCE_START,
  type SequenceState,
} from "./secret-sequence";

/** Presses at each of `times`, returning whether any press completed the sequence. */
function pressAt(times: number[], from: SequenceState = SEQUENCE_START): { completed: number; state: SequenceState } {
  let state = from;
  let completed = 0;
  for (const time of times) {
    const step = pressEscape(state, time);
    state = step.state;
    if (step.complete) {
      completed += 1;
    }
  }
  return { completed, state };
}

const evenly = (count: number, gap: number): number[] => Array.from({ length: count }, (_, i) => 5000 + i * gap);

describe("pressEscape", () => {
  test.each([
    ["seven quick presses", evenly(SEQUENCE_PRESSES, 200), 1],
    ["seven presses each at the gap limit", evenly(SEQUENCE_PRESSES, SEQUENCE_MAX_GAP_MS), 1],
    ["six presses", evenly(SEQUENCE_PRESSES - 1, 200), 0],
    ["seven presses with one pause too long", evenly(SEQUENCE_PRESSES, SEQUENCE_MAX_GAP_MS + 1), 0],
    ["fourteen quick presses", evenly(SEQUENCE_PRESSES * 2, 200), 2],
  ])("%s", (_name, times, completed) => {
    expect(pressAt(times).completed).toBe(completed);
  });

  test("a pause restarts the count rather than ending the attempt", () => {
    const slow = pressAt(evenly(3, 200));
    const resumed = evenly(SEQUENCE_PRESSES, 200).map((time) => time + 60_000);
    expect(pressAt(resumed, slow.state).completed).toBe(1);
  });

  test("a completed run starts over", () => {
    const { state } = pressAt(evenly(SEQUENCE_PRESSES, 200));
    expect(state).toEqual(SEQUENCE_START);
  });
});
