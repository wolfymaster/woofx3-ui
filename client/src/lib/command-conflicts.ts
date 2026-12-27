import type { ChatCommand, ModuleCommandConflict, ModuleCommandDecision } from "@/engine/types";
import { commandNameToSubjectSegment } from "@/lib/command-slug";

/** What the streamer has picked for one conflict so far; `renameTo` is kept while they try the other options. */
export interface ConflictChoice {
  action: ModuleCommandDecision["action"] | null;
  renameTo: string;
}

export const NO_CHOICE: ConflictChoice = { action: null, renameTo: "" };

/** Why `renameTo` cannot be the command's new name, or null when it can. The engine checks the name again. */
export function renameProblem(
  renameTo: string,
  conflict: ModuleCommandConflict,
  commands: readonly ChatCommand[]
): string | null {
  let name: string;
  try {
    name = commandNameToSubjectSegment(renameTo.trim());
  } catch {
    return "Use one word, without spaces or the characters . * >";
  }
  const taken = name === conflict.command || commands.some((command) => command.command === name);
  return taken ? `!${name} is already taken.` : null;
}

/** The decisions to send, or null while a conflict is still open. */
export function decisionsFrom(
  conflicts: readonly ModuleCommandConflict[],
  choices: ReadonlyMap<string, ConflictChoice>,
  commands: readonly ChatCommand[]
): ModuleCommandDecision[] | null {
  const decisions: ModuleCommandDecision[] = [];
  for (const conflict of conflicts) {
    const { manifestId, commandId } = conflict;
    const { action, renameTo } = choices.get(manifestId) ?? NO_CHOICE;
    if (action === null) {
      return null;
    }
    if (action !== "rename") {
      decisions.push({ manifestId, commandId, action });
      continue;
    }
    if (renameProblem(renameTo, conflict, commands) !== null) {
      return null;
    }
    decisions.push({ manifestId, commandId, action, renameTo: commandNameToSubjectSegment(renameTo.trim()) });
  }
  return decisions;
}
