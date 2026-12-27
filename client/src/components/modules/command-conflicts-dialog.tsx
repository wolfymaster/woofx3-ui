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
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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
      <ul className="-mr-1 flex max-h-96 flex-col gap-3 overflow-y-auto pr-1">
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
    <li className="space-y-3 rounded-md border p-3">
      <p className="text-sm">
        <span className="font-medium">{conflict.name}</span> wants {word}, which{" "}
        {conflict.ownerModuleId === "" ? "you already use." : "another module already uses."}
      </p>
      <RadioGroup
        aria-label={`What to do with ${word}`}
        value={choice.action ?? ""}
        onValueChange={(action) => onChoose({ ...choice, action: action as ConflictChoice["action"] })}
      >
        <Option id={`${id}-append`} value="append" title={`Add to ${word}`}>
          {word} does what it does now, then what {moduleName} adds. {audience} can run both.
        </Option>
        <Option id={`${id}-overwrite`} value="overwrite" title={`Replace ${word}`}>
          {word} does only what {moduleName} brings.
        </Option>
        {choice.action === "overwrite" && (
          <p role="alert" className="ml-6 flex items-start gap-2 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            What {word} does now is deleted and can&apos;t be brought back. If you uninstall {moduleName} later, {word}{" "}
            is deleted too.
          </p>
        )}
        <Option id={`${id}-rename`} value="rename" title="Use a different name">
          {word} stays as it is, and {moduleName}&apos;s command gets a new name.
        </Option>
        {choice.action === "rename" && (
          <div className="ml-6 space-y-1">
            <Input
              aria-label={`New name for ${conflict.name}`}
              aria-describedby={`${id}-problem`}
              placeholder={`!${conflict.command}2`}
              value={choice.renameTo}
              onChange={(event) => onChoose({ ...choice, renameTo: event.target.value })}
            />
            {choice.renameTo !== "" && problem !== null && (
              <p id={`${id}-problem`} className="text-sm text-destructive">
                {problem}
              </p>
            )}
          </div>
        )}
      </RadioGroup>
    </li>
  );
}

function Option({
  id,
  value,
  title,
  children,
}: {
  id: string;
  value: ModuleCommandDecision["action"];
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2">
      <RadioGroupItem id={id} value={value} className="mt-0.5" aria-describedby={`${id}-about`} />
      <div>
        <Label htmlFor={id}>{title}</Label>
        <p id={`${id}-about`} className="text-sm text-muted-foreground">
          {children}
        </p>
      </div>
    </div>
  );
}
