/** How many Esc presses in a row open the developer overlay. */
export const SEQUENCE_PRESSES = 7;

/** The longest pause between two presses that still counts as the same run. */
export const SEQUENCE_MAX_GAP_MS = 1000;

export interface SequenceState {
  presses: number;
  /** Epoch ms of the last counted press. */
  lastAt: number;
}

export const SEQUENCE_START: SequenceState = { presses: 0, lastAt: 0 };

export interface SequenceStep {
  state: SequenceState;
  /** True on the press that completes the sequence; the run then starts over. */
  complete: boolean;
}

/** One Esc press at `now`: it extends the run if it came soon enough, and starts a new one otherwise. */
export function pressEscape(state: SequenceState, now: number): SequenceStep {
  const continues = state.presses > 0 && now - state.lastAt <= SEQUENCE_MAX_GAP_MS;
  const presses = continues ? state.presses + 1 : 1;
  if (presses >= SEQUENCE_PRESSES) {
    return { state: SEQUENCE_START, complete: true };
  }
  return { state: { presses, lastAt: now }, complete: false };
}
