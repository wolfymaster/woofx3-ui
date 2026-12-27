import { AlertTriangle } from "lucide-react";
import { useId, useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useChatCommands } from "@/engine/hooks/use-chat-commands";
import type { ChatCommand, ModuleCommandConflict, ModuleCommandDecision } from "@/engine/types";
import { type ConflictChoice, decisionsFrom, NO_CHOICE, renameProblem } from "@/lib/command-conflicts";

export interface CommandConflictsDialogProps {
  moduleName: string;
  /** The dialog is open while there are any. */
  conflicts: ModuleCommandConflict[];
  onDecide: (decisions: ModuleCommandDecision[]) => void;
  onCancel: () => void;
}

const NO_COMMANDS: ChatCommand[] = [];

const OPTIONS: { action: ModuleCommandDecision["action"]; label: string }[] = [
  { action: "append", label: "Add to it" },
  { action: "overwrite", label: "Replace it" },
  { action: "rename", label: "New name" },
];

/** The list scrolls, so what a choice adds below the last command would open out of sight. */
function reveal(element: HTMLElement | null) {
  element?.scrollIntoView({ block: "nearest" });
}

/** Asks what to do with each command a module brings whose name is taken. Nothing is installed until it is answered. */
export function CommandConflictsDialog({ moduleName, conflicts, onDecide, onCancel }: CommandConflictsDialogProps) {
  return (
    <AlertDialog
      open={conflicts.length > 0}
      onOpenChange={(next) => {
        if (!next) {
          onCancel();
        }
      }}
    >
      <AlertDialogContent className="max-w-xl">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {conflicts.length === 1 ? `!${conflicts[0].command} is already taken` : "Some commands are already taken"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {moduleName} isn&apos;t installed yet. Choose what to do, then continue.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <CommandConflictsForm
          // A second round asks about other names, so it starts without the first round's picks.
          key={conflicts.map((conflict) => `${conflict.manifestId}:${conflict.command}`).join()}
          moduleName={moduleName}
          conflicts={conflicts}
          onDecide={onDecide}
          cancel={<AlertDialogCancel>Cancel</AlertDialogCancel>}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function CommandConflictsForm({
  moduleName,
  conflicts,
  onDecide,
  cancel,
}: Pick<CommandConflictsDialogProps, "moduleName" | "conflicts" | "onDecide"> & { cancel?: React.ReactNode }) {
  const commands = useChatCommands() ?? NO_COMMANDS;
  const [choices, setChoices] = useState<ReadonlyMap<string, ConflictChoice>>(new Map());
  const decisions = decisionsFrom(conflicts, choices, commands);

  return (
    <>
      <ul className="-mx-1 flex max-h-[60vh] flex-col gap-5 overflow-y-auto px-1">
        {conflicts.map((conflict) => (
          <ConflictRow
            key={conflict.manifestId}
            moduleName={moduleName}
            conflict={conflict}
            commands={commands}
            choice={choices.get(conflict.manifestId) ?? NO_CHOICE}
            onChoose={(choice) => setChoices((picked) => new Map(picked).set(conflict.manifestId, choice))}
          />
        ))}
      </ul>
      <AlertDialogFooter>
        {cancel}
        <Button disabled={decisions === null} onClick={() => decisions !== null && onDecide(decisions)}>
          Continue install
        </Button>
      </AlertDialogFooter>
    </>
  );
}

function ConflictRow({
  moduleName,
  conflict,
  commands,
  choice,
  onChoose,
}: {
  moduleName: string;
  conflict: ModuleCommandConflict;
  commands: readonly ChatCommand[];
  choice: ConflictChoice;
  onChoose: (choice: ConflictChoice) => void;
}) {
  const id = useId();
  const word = `!${conflict.command}`;
  const existing = commands.find((command) => command.engineCommandId === conflict.commandId);
  const audience = existing?.visibility === "public" ? "Everyone in chat" : "Everyone who can use it now";
  const problem = choice.action === "rename" ? renameProblem(choice.renameTo, conflict, commands) : null;

  return (
    <li className="space-y-2">
      <p className="text-sm">
        <span className="font-medium">{conflict.name}</span> wants {word}, which{" "}
        {conflict.ownerModuleId === "" ? "you already use." : "another module already uses."}
      </p>
      <ToggleGroup
        type="single"
        aria-label={`What to do with ${word}`}
        value={choice.action ?? ""}
        onValueChange={(action) => {
          // Pressing the chosen option again reports "", which would leave the command unanswered.
          if (action !== "") {
            onChoose({ ...choice, action: action as ModuleCommandDecision["action"] });
          }
        }}
        className="grid grid-cols-3 gap-0 divide-x divide-input rounded-md border border-input bg-card"
      >
        {OPTIONS.map(({ action, label }) => (
          <ToggleGroupItem
            key={action}
            value={action}
            className="h-11 rounded-none px-1 first:rounded-l-md last:rounded-r-md hover:text-foreground focus-visible:z-10 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
          >
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div key={choice.action} ref={choice.action === null ? undefined : reveal} className="space-y-2 text-sm">
        {choice.action === null && <p className="text-muted-foreground">Pick one to see what it does.</p>}
        {choice.action === "append" && (
          <p className="text-muted-foreground">
            {word} does what it does now, then what {moduleName} adds. {audience} can run both.
          </p>
        )}
        {choice.action === "overwrite" && (
          <>
            <p className="text-muted-foreground">
              {word} does only what {moduleName} brings.
            </p>
            <p role="alert" className="flex items-start gap-2 text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              What {word} does now is deleted and can&apos;t be brought back. If you uninstall {moduleName} later,{" "}
              {word} is deleted too.
            </p>
          </>
        )}
        {choice.action === "rename" && (
          <>
            <p className="text-muted-foreground">
              {word} stays as it is. The one from {moduleName} gets this name:
            </p>
            <Input
              aria-label={`New name for ${conflict.name}`}
              aria-describedby={`${id}-problem`}
              placeholder={`!${conflict.command}2`}
              value={choice.renameTo}
              onChange={(event) => onChoose({ ...choice, renameTo: event.target.value })}
            />
            {choice.renameTo !== "" && problem !== null && (
              <p id={`${id}-problem`} ref={reveal} className="text-destructive">
                {problem}
              </p>
            )}
          </>
        )}
      </div>
    </li>
  );
}
