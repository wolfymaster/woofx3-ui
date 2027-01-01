import { useMemo, useState } from "react";
import { CommandSettings } from "@/components/commands/command-settings";
import { FlowWhenCard } from "@/components/flow/flow-editor";
import type { ChatCommandGroup } from "@/engine/types";
import type { CommandEditorState } from "@/lib/command-drafts";
import { commandWhenOptions, commandWhenTitle } from "@/lib/command-when";
import { groupLabel } from "@/lib/group-display";

interface CommandWhenCardProps {
  value: CommandEditorState;
  groups: ChatCommandGroup[];
  onChange: (change: (current: CommandEditorState) => CommandEditorState) => void;
  /** Open at first, for a command being created, whose word is the first thing to fill in. */
  defaultExpanded: boolean;
}

/** Not a step id: the flow focuses the toggle by it after a change elsewhere. */
const WHEN_TOGGLE_ID = "__command";

/**
 * What runs a chat command, as the "When" card of its flow. Collapsed, it reads as a
 * sentence with its facts under it; "Change" opens the settings in place.
 */
export function CommandWhenCard({ value, groups, onChange, defaultExpanded }: CommandWhenCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const groupsById = useMemo(() => new Map(groups.map((group) => [group.engineGroupId, group])), [groups]);
  const options = commandWhenOptions(value, (id) => {
    const group = groupsById.get(id);
    return group ? groupLabel(group) : undefined;
  });
  return (
    <FlowWhenCard
      title={<span className="font-mono">{commandWhenTitle(value.command)}</span>}
      options={options}
      expanded={expanded}
      onToggle={() => setExpanded((open) => !open)}
      toggleId={WHEN_TOGGLE_ID}
    >
      <CommandSettings value={value} groups={groups} onChange={onChange} />
    </FlowWhenCard>
  );
}
