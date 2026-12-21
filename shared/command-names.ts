/** A command word as chat matches it: no leading "!", any argument pattern dropped, case ignored. */
export function commandWordKey(command: string): string {
  return command.trim().replace(/^!/, "").split(/\s/)[0].toLowerCase();
}

/**
 * The command that already answers to `command`'s word, other than the one being saved.
 * Chat matches words without regard to case, so `Hello` and `hello` are one command.
 */
export function findCommandWithSameWord<T extends { id: string; command: string }>(
  existing: readonly T[],
  command: string,
  savingId: string | null
): T | undefined {
  const key = commandWordKey(command);
  return existing.find((other) => other.id !== savingId && commandWordKey(other.command) === key);
}

export function duplicateCommandMessage(other: { command: string }): string {
  return `You already have a command called !${commandWordKey(other.command)}. Pick a different name.`;
}
