import { unescapeDollarKeys } from "@shared/dollar-keys";
import type { ActionStep } from "@woofx3/api";
import {
  AlertTriangle,
  Clock,
  Globe,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Users,
} from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { NeedsModuleBadge } from "@/components/modules/needs-module-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useEngineScope } from "@/engine/context";
import {
  useChatCommandGroups,
  useChatCommands,
  useDeleteChatCommandGroupRequest,
  useDeleteChatCommandRequest,
  useUpdateChatCommandRequest,
} from "@/engine/hooks/use-chat-commands";
import type { ChatCommand, ChatCommandGroup, InstanceId } from "@/engine/types";
import { useToast } from "@/hooks/use-toast";
import { useWorkflowCatalog } from "@/hooks/use-workflow-catalog";
import {
  COMMAND_GROUP_NEW_ROUTE,
  COMMAND_GROUPS_PATH,
  COMMAND_LIST_PATH,
  COMMAND_NEW_ROUTE,
  commandEditorPath,
  commandGroupEditorPath,
} from "@/lib/command-editor-route";
import { groupLabel, sortGroups } from "@/lib/group-display";
import { useLogger } from "@/lib/logger-context";
import { isRowActionClick } from "@/lib/row-click";
import { cn } from "@/lib/utils";
import type { ActionPreset } from "@/lib/workflow-presets";
import { actionStepLabel } from "@/lib/workflow-presets-json";

type CommandDoc = ChatCommand;
type GroupDoc = ChatCommandGroup;

/**
 * What a command does, for a row that shows no detail: the one action it runs,
 * or how many steps. A command with none only announces itself for workflows.
 * A command's steps are its workflow's; one not linked to a workflow yet runs
 * its actions instead.
 */
function summarizeSteps(cmd: CommandDoc, actionPresets: ActionPreset[]): ReactNode {
  const steps = unescapeDollarKeys(cmd.engineWorkflowId ? (cmd.steps ?? []) : (cmd.actions ?? [])) as Array<
    ActionStep & { type?: string }
  >;
  if (steps.length === 0) {
    return <span className="italic">trigger only</span>;
  }
  const only = steps[0];
  if (steps.length === 1 && (only.type === undefined || only.type === "action")) {
    const name = actionStepLabel(only, actionPresets);
    return <span title={name}>{truncate(name)}</span>;
  }
  return steps.length === 1 ? "1 step" : `${steps.length} steps`;
}

function truncate(text: string, max = 60): string {
  if (text.length <= max) {
    return text;
  }
  return `${text.slice(0, max)}...`;
}

function CommandTableSkeleton() {
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Command</TableHead>
            <TableHead>Runs</TableHead>
            <TableHead>Visibility</TableHead>
            <TableHead>Cooldown</TableHead>
            <TableHead>Enabled</TableHead>
            <TableHead className="w-[100px]">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {Array.from({ length: 5 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length skeleton placeholder; the list never reorders
            <TableRow key={i}>
              <TableCell>
                <Skeleton className="h-4 w-20" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-5 w-16" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-4 w-48" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-5 w-16" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-4 w-12" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-4 w-10" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-4 w-16" />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

/**
 * The commands list and the groups list, each on its own route.
 *
 * They read as two tabs of one screen, but the tabs are links rather than local state:
 * the group pages need somewhere definite to go back to, and a bookmark or a reload
 * lands where it left off.
 */
export default function Commands() {
  const [location] = useLocation();
  const { instanceId, isInstanceLoading: instanceLoading } = useEngineScope();
  const showingGroups = location.startsWith(COMMAND_GROUPS_PATH);

  const commandsRaw = useChatCommands();
  const groupsRaw = useChatCommandGroups();
  const commands = commandsRaw ?? [];
  const groups = groupsRaw ?? [];

  const commandsLoading = instanceLoading || commandsRaw === undefined;
  const groupsLoading = instanceLoading || groupsRaw === undefined;

  return (
    <div className="p-6 lg:p-8 max-w-[1600px] mx-auto">
      <PageHeader
        title="Chat Commands"
        description="Chat commands your viewers can use, and who is allowed to use them."
      />

      <nav className="mb-6 flex w-fit items-center gap-1 rounded-lg bg-muted p-1 text-muted-foreground">
        <TabLink href={COMMAND_LIST_PATH} isActive={!showingGroups} testId="tab-commands">
          Commands
        </TabLink>
        <TabLink href={COMMAND_GROUPS_PATH} isActive={showingGroups} testId="tab-groups">
          Groups
        </TabLink>
      </nav>

      {showingGroups ? (
        <GroupsTab instanceId={instanceId} groups={groups} commands={commands} isLoading={groupsLoading} />
      ) : (
        <CommandsTab instanceId={instanceId} commands={commands} isLoading={commandsLoading} />
      )}
    </div>
  );
}

/** One of the two list routes, styled as the tab it reads as. */
function TabLink({
  href,
  isActive,
  testId,
  children,
}: {
  href: string;
  isActive: boolean;
  testId: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      data-testid={testId}
      className={cn(
        "inline-flex min-h-9 items-center justify-center whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium",
        isActive ? "bg-background text-foreground shadow-sm" : "hover:text-foreground"
      )}
    >
      {children}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Commands tab
// ---------------------------------------------------------------------------

function CommandsTab({
  instanceId,
  commands,
  isLoading,
}: {
  instanceId: InstanceId | null;
  commands: CommandDoc[];
  isLoading: boolean;
}) {
  const { toast } = useToast();
  const logger = useLogger();
  const [, navigate] = useLocation();
  const { actionPresets } = useWorkflowCatalog();
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<CommandDoc | null>(null);

  const updateCommand = useUpdateChatCommandRequest();
  const deleteCommand = useDeleteChatCommandRequest();

  const filteredCommands = searchQuery.trim()
    ? commands.filter((c) => c.command.toLowerCase().includes(searchQuery.toLowerCase()))
    : commands;

  const sortedCommands = [...filteredCommands].sort((a, b) => a.command.localeCompare(b.command));

  async function handleDelete() {
    if (!deleteTarget || !instanceId) {
      return;
    }
    try {
      await deleteCommand(deleteTarget.engineCommandId);
      toast({ title: "Command deleted" });
    } catch (err: unknown) {
      logger.error("Failed to delete command", { error: err });
      toast({
        title: "Couldn't delete the command. Try again.",
        variant: "destructive",
      });
    }
    setDeleteTarget(null);
  }

  async function handleToggleEnabled(cmd: CommandDoc) {
    if (!instanceId) {
      return;
    }
    try {
      await updateCommand({
        engineCommandId: cmd.engineCommandId,
        command: cmd.command,
        cooldown: cmd.cooldown,
        priority: cmd.priority,
        enabled: !cmd.enabled,
        visibility: cmd.visibility,
        groupIds: cmd.groupIds,
        usernames: cmd.usernames,
        argumentPattern: cmd.argumentPattern ?? "",
      });
    } catch (err: unknown) {
      logger.error("Failed to update command", { error: err });
      toast({
        title: "Couldn't update the command. Try again.",
        variant: "destructive",
      });
    }
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search commands..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button onClick={() => navigate(COMMAND_NEW_ROUTE)} disabled={!instanceId} data-testid="button-add-command">
          <Plus className="h-4 w-4 mr-2" />
          Add Command
        </Button>
      </div>

      {isLoading ? (
        <CommandTableSkeleton />
      ) : sortedCommands.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title={searchQuery ? "No commands found" : "No commands yet"}
          description={
            searchQuery
              ? "Try adjusting your search."
              : "Commands are words viewers type in chat, like !socials. Add one to make your stream reply or do something."
          }
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Command</TableHead>
                <TableHead>Runs</TableHead>
                <TableHead>Visibility</TableHead>
                <TableHead>Cooldown</TableHead>
                <TableHead>Enabled</TableHead>
                <TableHead className="w-[100px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedCommands.map((cmd) => (
                <TableRow
                  key={cmd.engineCommandId}
                  className="cursor-pointer"
                  onClick={(event) => {
                    const selectedText = window.getSelection()?.toString() ?? "";
                    if (!isRowActionClick(event.target as Element, selectedText)) {
                      return;
                    }
                    navigate(commandEditorPath(cmd.engineCommandId));
                  }}
                  data-testid={`command-row-${cmd.engineCommandId}`}
                >
                  <TableCell className="font-mono font-medium">
                    <Link
                      href={commandEditorPath(cmd.engineCommandId)}
                      className="hover:underline"
                      data-testid={`open-command-${cmd.engineCommandId}`}
                    >
                      !{cmd.command}
                    </Link>
                    {cmd.argumentPattern ? (
                      <span className="text-muted-foreground font-normal"> {cmd.argumentPattern}</span>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-[280px] text-muted-foreground">
                    {summarizeSteps(cmd, actionPresets)}
                    {cmd.workflowError && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        This command's steps need fixing
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    {cmd.visibility === "public" ? (
                      <Badge variant="secondary" className="gap-1">
                        <Globe className="h-3 w-3" />
                        Public
                      </Badge>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="gap-1">
                          <Lock className="h-3 w-3" />
                          Restricted
                        </Badge>
                        {cmd.groupIds.length === 0 && cmd.usernames.length === 0 && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span>
                                <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
                                <span className="sr-only">No one can use this command</span>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>No one can use this command</TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Clock className="h-3.5 w-3.5" />
                      <span>{cmd.cooldown}s</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleEnabled(cmd)}
                        disabled={cmd.waitingFor.length > 0}
                        className="text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                      >
                        {cmd.enabled ? (
                          <ToggleRight className="h-5 w-5 text-primary" />
                        ) : (
                          <ToggleLeft className="h-5 w-5" />
                        )}
                      </button>
                      <NeedsModuleBadge waitingFor={cmd.waitingFor} />
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => navigate(commandEditorPath(cmd.engineCommandId))}
                        aria-label={`Edit !${cmd.command}`}
                        data-testid={`edit-command-${cmd.engineCommandId}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleteTarget(cmd)}
                        aria-label={`Delete !${cmd.command}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Delete confirmation */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete command</AlertDialogTitle>
            <AlertDialogDescription>
              Delete {deleteTarget ? `!${deleteTarget.command}` : "this command"}? This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Groups tab
// ---------------------------------------------------------------------------

function GroupsTab({
  instanceId,
  groups,
  commands,
  isLoading,
}: {
  instanceId: InstanceId | null;
  groups: GroupDoc[];
  commands: CommandDoc[];
  isLoading: boolean;
}) {
  const { toast } = useToast();
  const logger = useLogger();
  const [, navigate] = useLocation();
  const [deleteTarget, setDeleteTarget] = useState<GroupDoc | null>(null);

  const deleteGroup = useDeleteChatCommandGroupRequest();

  // No server-side "used by N commands" lookup exists — computed client-side
  // from the already-loaded commands list, per docs/services/api/chat-commands.md.
  const usageByGroupId = useMemo(() => {
    const map = new Map<string, number>();
    for (const cmd of commands) {
      for (const groupId of cmd.groupIds) {
        map.set(groupId, (map.get(groupId) ?? 0) + 1);
      }
    }
    return map;
  }, [commands]);

  async function handleDelete() {
    if (!deleteTarget || !instanceId) {
      return;
    }
    try {
      await deleteGroup(deleteTarget.engineGroupId);
      toast({ title: "Group deleted" });
    } catch (err: unknown) {
      logger.error("Failed to delete group", { error: err });
      toast({
        title: "Couldn't delete the group. Try again.",
        variant: "destructive",
      });
    }
    setDeleteTarget(null);
  }

  const usageCount = deleteTarget ? (usageByGroupId.get(deleteTarget.engineGroupId) ?? 0) : 0;

  // Built-in groups are seeded by the engine and cannot be renamed or deleted.
  // Membership of all but "everyone" is owned by the platform membership sync,
  // so a hand edit is reverted on that chatter's next message — their page is a
  // read-only roster instead of an editor that silently loses writes.
  const builtInGroups = useMemo(() => sortGroups(groups.filter((g) => g.isBuiltIn)), [groups]);
  const customGroups = useMemo(() => sortGroups(groups.filter((g) => !g.isBuiltIn)), [groups]);

  return (
    <div>
      <div className="flex items-center justify-end mb-6">
        <Button onClick={() => navigate(COMMAND_GROUP_NEW_ROUTE)} disabled={!instanceId} data-testid="button-add-group">
          <Plus className="h-4 w-4 mr-2" />
          Add Group
        </Button>
      </div>

      {isLoading ? (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Used by</TableHead>
                <TableHead className="w-[140px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 3 }).map((_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length skeleton placeholder; the list never reorders
                <TableRow key={i}>
                  <TableCell>
                    <Skeleton className="h-4 w-24" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-48" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-16" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-20" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No groups found"
          description="Built-in groups (moderators, VIPs and so on) haven't loaded yet. Check your connection in Settings, or make your own group."
          action={{ label: "Add Group", onClick: () => navigate(COMMAND_GROUP_NEW_ROUTE) }}
        />
      ) : (
        <div className="space-y-8">
          {builtInGroups.length > 0 && (
            <section>
              <div className="mb-2">
                <h3 className="text-sm font-semibold">Built-in</h3>
                <p className="text-xs text-muted-foreground">
                  Set up for you and updated from chat. They can't be changed.
                </p>
              </div>
              <GroupTable groups={builtInGroups} usageByGroupId={usageByGroupId} />
            </section>
          )}

          <section>
            {builtInGroups.length > 0 && (
              <div className="mb-2">
                <h3 className="text-sm font-semibold">Custom</h3>
                <p className="text-xs text-muted-foreground">Groups you create and whose members you manage.</p>
              </div>
            )}
            {customGroups.length === 0 ? (
              <Card className="p-6 text-center text-sm text-muted-foreground">
                No groups yet. Make one to let specific people use certain commands.
              </Card>
            ) : (
              <GroupTable groups={customGroups} usageByGroupId={usageByGroupId} onDelete={setDeleteTarget} />
            )}
          </section>
        </div>
      )}

      {/* Delete confirmation */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete group</AlertDialogTitle>
            <AlertDialogDescription>
              Delete "{deleteTarget?.name}"?{" "}
              {usageCount > 0
                ? `${usageCount} command${usageCount === 1 ? "" : "s"} use${usageCount === 1 ? "s" : ""} this group. Deleting it keeps ${usageCount === 1 ? "it" : "them"}, but its members lose access.`
                : "This can't be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * One group table. Every row opens the group's own page, where its name, description and
 * members live; that page decides what of them is editable, since a built-in group is
 * seeded by the engine and refuses both a rename and a delete. Delete stays here on the
 * row, because it acts on the list rather than on what the page shows.
 */
function GroupTable({
  groups,
  usageByGroupId,
  onDelete,
}: {
  groups: GroupDoc[];
  usageByGroupId: Map<string, number>;
  onDelete?: (group: GroupDoc) => void;
}) {
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Used by</TableHead>
            <TableHead className={onDelete ? "w-[160px]" : "w-[120px]"}>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((group) => {
            const usage = usageByGroupId.get(group.engineGroupId) ?? 0;
            // "everyone" matches every user implicitly through a wildcard and has no
            // membership rows at all, so its page would show an empty roster implying
            // nobody is in it.
            const hasRoster = group.name !== "everyone";
            const href = commandGroupEditorPath(group.engineGroupId);
            return (
              <TableRow key={group.engineGroupId} data-testid={`group-row-${group.engineGroupId}`}>
                <TableCell className="font-medium">
                  <Link href={href} className="hover:underline" data-testid={`open-group-${group.engineGroupId}`}>
                    {groupLabel(group)}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground max-w-[320px]">
                  {group.description ? truncate(group.description) : <span className="italic">—</span>}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">
                    {usage} command{usage === 1 ? "" : "s"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1">
                    {hasRoster ? (
                      <Button asChild variant="ghost" size="sm">
                        <Link href={href}>
                          <Users className="h-3.5 w-3.5 mr-1.5" />
                          {onDelete ? "Members" : "View"}
                        </Link>
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground italic px-2">Everyone</span>
                    )}
                    {onDelete && (
                      <>
                        <Button asChild variant="ghost" size="icon" className="h-8 w-8">
                          <Link href={href} aria-label={`Edit ${group.name}`}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => onDelete(group)}
                          aria-label={`Delete ${group.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
