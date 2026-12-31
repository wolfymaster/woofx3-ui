import { escapeDollarKeys, unescapeDollarKeys } from "@shared/dollar-keys";
import type { WorkflowDefinition } from "@woofx3/api";
import {
  ArrowLeft,
  Code,
  Loader2,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Save,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Workflow as WorkflowIcon,
  Zap,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useLocation, useParams, useSearch } from "wouter";
import { EmptyState } from "@/components/common/empty-state";
import { PageIntro } from "@/components/common/page-intro";
import { SaveBar } from "@/components/common/save-bar";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NotRunningBadge } from "@/components/workflows/not-running-badge";
import { TestRunSheet } from "@/components/workflows/test-run-sheet";
import { WorkflowEditor } from "@/components/workflows/workflow-editor";
import { WorkflowFlowEditor } from "@/components/workflows/workflow-flow-editor";
import { WorkflowRunsPanel } from "@/components/workflows/workflow-runs-panel";
import { useEngineScope } from "@/engine/context";
import {
  useDeleteWorkflowRequest,
  useSetWorkflowEnabledRequest,
  useUpdateWorkflowRequest,
  useWorkflows,
} from "@/engine/hooks/use-workflows";
import type { Workflow } from "@/engine/types";
import { useToast } from "@/hooks/use-toast";
import { useWorkflowCatalog } from "@/hooks/use-workflow-catalog";
import { useNotRunningWorkflows, useWorkflowHealthResyncOnMount } from "@/hooks/use-workflow-health";
import { STEPS_CHANGED_TOAST } from "@/lib/flow-save";
import { useLogger } from "@/lib/logger-context";
import { SHEET_MOTION } from "@/lib/sheet-motion";
import { cn } from "@/lib/utils";
import {
  UNTRIGGERED_LABEL,
  workflowDescription,
  workflowName,
  workflowStepCount,
  workflowTriggerLabel,
} from "@/lib/workflow-display";
import { NEW_WORKFLOW_PATH, type WorkflowEditorTab, workflowEditorTab } from "@/lib/workflow-run-route";
import { otherWorkflowsOnEvent, testRunPreset, workflowEventTrigger } from "@/lib/workflow-test-run";

type WorkflowRow = Workflow;
type EnabledFilter = "all" | "enabled" | "disabled";

const LIST_PATH = "/stream/workflows";

export default function Workflows() {
  const params = useParams<{ id?: string }>();
  const [location] = useLocation();

  if (location === NEW_WORKFLOW_PATH) {
    return <CreateWorkflowScreen />;
  }
  if (params?.id) {
    // Keyed so switching workflows resets the editor's draft state instead of carrying it over.
    return <WorkflowEditorScreen key={params.id} engineWorkflowId={params.id} />;
  }
  return <WorkflowListScreen />;
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

function WorkflowTableSkeleton() {
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Workflow</TableHead>
            <TableHead>Trigger</TableHead>
            <TableHead>Steps</TableHead>
            <TableHead>Enabled</TableHead>
            <TableHead className="w-[100px]">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {Array.from({ length: 5 }).map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
            <TableRow key={i}>
              <TableCell>
                <Skeleton className="h-4 w-40" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-5 w-28" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-4 w-10" />
              </TableCell>
              <TableCell>
                <Skeleton className="h-5 w-10" />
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

function WorkflowListScreen() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const logger = useLogger();
  const { instanceId, isInstanceLoading: instanceLoading } = useEngineScope();
  const { catalogTriggers } = useWorkflowCatalog();

  const workflows = useWorkflows();
  const { byId: notRunning } = useNotRunningWorkflows();
  useWorkflowHealthResyncOnMount();
  const setEnabled = useSetWorkflowEnabledRequest();
  const deleteByEngineId = useDeleteWorkflowRequest();

  const [searchQuery, setSearchQuery] = useState("");
  const [enabledFilter, setEnabledFilter] = useState<EnabledFilter>("all");
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkflowRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const isLoading = instanceLoading || workflows === undefined;
  const allWorkflows = useMemo(() => workflows ?? [], [workflows]);

  const visibleWorkflows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return allWorkflows
      .filter((w) => {
        if (enabledFilter === "enabled" && !w.isEnabled) {
          return false;
        }
        if (enabledFilter === "disabled" && w.isEnabled) {
          return false;
        }
        if (!query) {
          return true;
        }
        return (
          workflowName(w).toLowerCase().includes(query) ||
          (workflowDescription(w)?.toLowerCase().includes(query) ?? false)
        );
      })
      .sort((a, b) => workflowName(a).localeCompare(workflowName(b)));
  }, [allWorkflows, enabledFilter, searchQuery]);

  const enabledCount = allWorkflows.filter((w) => w.isEnabled).length;

  async function handleToggleEnabled(workflow: WorkflowRow) {
    if (!instanceId) {
      return;
    }
    setTogglingId(workflow.engineWorkflowId);
    try {
      await setEnabled(workflow.engineWorkflowId, !workflow.isEnabled);
    } catch (err) {
      logger.error("Failed to toggle workflow", { error: err });
      toast({
        title: "Couldn't change the workflow. Try again.",
        variant: "destructive",
      });
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete() {
    if (!instanceId || !deleteTarget) {
      return;
    }
    setIsDeleting(true);
    try {
      await deleteByEngineId(deleteTarget.engineWorkflowId);
      toast({ title: "Workflow deleted" });
      setDeleteTarget(null);
    } catch (err) {
      logger.error("Failed to delete workflow", { error: err });
      toast({
        title: "Couldn't delete the workflow. Try again.",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="p-6 lg:p-8 max-w-[1600px] mx-auto">
      <PageHeader title="Workflows" />
      <PageIntro introId="workflows" />

      <div className="space-y-6">
        <Tabs value={enabledFilter} onValueChange={(v) => setEnabledFilter(v as EnabledFilter)}>
          <TabsList>
            <TabsTrigger value="all" data-testid="tab-workflows-all">
              All ({allWorkflows.length})
            </TabsTrigger>
            <TabsTrigger value="enabled" data-testid="tab-workflows-enabled">
              Enabled ({enabledCount})
            </TabsTrigger>
            <TabsTrigger value="disabled" data-testid="tab-workflows-disabled">
              Disabled ({allWorkflows.length - enabledCount})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search workflows..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
              data-testid="input-search-workflows"
            />
          </div>
          <Button
            onClick={() => navigate(NEW_WORKFLOW_PATH)}
            disabled={!instanceId}
            data-testid="button-create-workflow"
          >
            <Plus className="h-4 w-4 mr-2" />
            Create Workflow
          </Button>
        </div>

        {isLoading ? (
          <WorkflowTableSkeleton />
        ) : visibleWorkflows.length === 0 ? (
          <EmptyState
            icon={WorkflowIcon}
            title={allWorkflows.length === 0 ? "No workflows yet" : "No workflows found"}
            description={
              allWorkflows.length === 0
                ? "Build one that thanks followers, welcomes raiders or hypes subs."
                : "Try adjusting your search or filter."
            }
            action={
              allWorkflows.length === 0
                ? { label: "Create Workflow", onClick: () => navigate(NEW_WORKFLOW_PATH) }
                : undefined
            }
          />
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-2 md:px-4">Workflow</TableHead>
                  <TableHead className="hidden md:table-cell">Trigger</TableHead>
                  <TableHead className="hidden md:table-cell">Steps</TableHead>
                  <TableHead className="px-2 md:px-4">Enabled</TableHead>
                  <TableHead className="w-[100px] px-2 md:px-4">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleWorkflows.map((workflow) => {
                  const description = workflowDescription(workflow);
                  const triggerLabel = workflowTriggerLabel(workflow, catalogTriggers);
                  const health = notRunning.get(workflow.engineWorkflowId);

                  return (
                    <TableRow
                      key={workflow.engineWorkflowId}
                      className="cursor-pointer"
                      onClick={() => navigate(`${LIST_PATH}/${workflow.engineWorkflowId}`)}
                      data-testid={`row-workflow-${workflow.engineWorkflowId}`}
                    >
                      <TableCell className="max-w-[7.5rem] px-2 font-medium md:max-w-[420px] md:px-4">
                        <span className="block truncate">{workflowName(workflow)}</span>
                        {/* Trigger and Steps get their own columns from md up. */}
                        <span className="block truncate text-xs font-normal text-muted-foreground md:hidden">
                          {triggerLabel} · {workflowStepCount(workflow)} steps
                        </span>
                        {description && (
                          <span className="block truncate text-xs font-normal text-muted-foreground">
                            {description}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <Badge variant={triggerLabel === UNTRIGGERED_LABEL ? "outline" : "secondary"} className="gap-1">
                          <Zap className="h-3 w-3" />
                          {triggerLabel}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground md:table-cell">
                        {workflowStepCount(workflow)}
                      </TableCell>
                      <TableCell className="px-2 md:px-4">
                        <div className="flex items-center gap-2">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleToggleEnabled(workflow);
                                }}
                                disabled={workflow.waitingFor.length > 0}
                                className="text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                                aria-label={workflow.isEnabled ? "Disable workflow" : "Enable workflow"}
                              >
                                {togglingId === workflow.engineWorkflowId ? (
                                  <Loader2 className="h-5 w-5 animate-spin" />
                                ) : workflow.isEnabled ? (
                                  <ToggleRight className="h-5 w-5 text-primary" />
                                ) : (
                                  <ToggleLeft className="h-5 w-5" />
                                )}
                              </button>
                            </TooltipTrigger>
                            <TooltipContent>
                              {workflow.isEnabled ? "Disable workflow" : "Enable workflow"}
                            </TooltipContent>
                          </Tooltip>
                          {health && <NotRunningBadge health={health} />}
                          <NeedsModuleBadge waitingFor={workflow.waitingFor} />
                        </div>
                      </TableCell>
                      <TableCell className="px-2 md:px-4">
                        <div className="flex items-center gap-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`${LIST_PATH}/${workflow.engineWorkflowId}`);
                                }}
                                aria-label="Edit workflow"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Edit workflow</TooltipContent>
                          </Tooltip>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteTarget(workflow);
                                }}
                                aria-label="Delete workflow"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Delete workflow</TooltipContent>
                          </Tooltip>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>

      <DeleteWorkflowDialog
        name={deleteTarget ? workflowName(deleteTarget) : ""}
        open={deleteTarget !== null}
        isDeleting={isDeleting}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
        onConfirm={handleDelete}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

function CreateWorkflowScreen() {
  const [, navigate] = useLocation();
  const { instanceId } = useEngineScope();

  return (
    <div className="p-6 lg:p-8 max-w-[1600px] mx-auto">
      <Button variant="ghost" size="sm" className="mb-4 -ml-2" onClick={() => navigate(LIST_PATH)}>
        <ArrowLeft className="h-4 w-4 mr-2" />
        Back to workflows
      </Button>

      <PageHeader title="Create a new workflow" description="Pick what starts it, then add its steps" />

      {instanceId && <WorkflowEditor />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

function WorkflowEditorScreen({ engineWorkflowId }: { engineWorkflowId: string }) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const logger = useLogger();
  const { instanceId } = useEngineScope();

  const workflows = useWorkflows();
  const updateFromDefinition = useUpdateWorkflowRequest();
  const deleteByEngineId = useDeleteWorkflowRequest();
  const notRunningHealth = useNotRunningWorkflows().byId.get(engineWorkflowId);
  const { catalogTriggers, triggerPresets } = useWorkflowCatalog();
  const search = useSearch();

  const [tab, setTab] = useState<WorkflowEditorTab>(() => workflowEditorTab(search));
  const [testRunOpen, setTestRunOpen] = useState(false);
  const [currentDefinition, setCurrentDefinition] = useState<WorkflowDefinition | null>(null);
  const editedRevisionRef = useRef<number | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedSteps, setHasUnsavedSteps] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState("");
  const titleInputRef = useRef<HTMLInputElement>(null);

  const workflow = workflows?.find((w) => w.engineWorkflowId === engineWorkflowId);
  const name = workflow ? workflowName(workflow) : "";

  if (workflows === undefined) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!workflow) {
    return (
      <div className="p-6 lg:p-8 max-w-[1600px] mx-auto">
        <EmptyState
          icon={WorkflowIcon}
          title="Workflow not found"
          description="It may have been deleted."
          action={{ label: "Back to workflows", onClick: () => navigate(LIST_PATH) }}
        />
      </div>
    );
  }

  const eventTrigger = workflowEventTrigger(workflow.definition);
  const testPreset = eventTrigger ? testRunPreset(eventTrigger, catalogTriggers, triggerPresets) : null;
  const otherWorkflows = eventTrigger
    ? otherWorkflowsOnEvent(
        workflows.map((row) => ({
          engineWorkflowId: row.engineWorkflowId,
          isEnabled: row.isEnabled,
          name: workflowName(row),
          definition: row.definition,
        })),
        engineWorkflowId,
        eventTrigger.event
      )
    : [];

  const startEditingTitle = () => {
    setEditedTitle(name);
    setIsEditingTitle(true);
    setTimeout(() => {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }, 0);
  };

  const trackEdit = (definition: WorkflowDefinition) => {
    editedRevisionRef.current = workflow?.revision;
    setCurrentDefinition(definition);
  };

  const saveTitle = async () => {
    if (!instanceId) {
      return;
    }
    const trimmed = editedTitle.trim();
    if (!trimmed || trimmed === name) {
      setIsEditingTitle(false);
      return;
    }
    try {
      const def = unescapeDollarKeys(workflow.definition) as WorkflowDefinition;
      const outcome = await updateFromDefinition(
        engineWorkflowId,
        escapeDollarKeys({ ...def, name: trimmed }) as WorkflowDefinition,
        workflow.revision
      );
      toast(
        outcome.conflict ? { title: "The workflow changed, so try the name again" } : { title: "Workflow name updated" }
      );
    } catch (err) {
      logger.error("Failed to update name", { error: err });
      toast({
        title: "Couldn't rename the workflow. Try again.",
        variant: "destructive",
      });
    } finally {
      setIsEditingTitle(false);
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void saveTitle();
    } else if (e.key === "Escape") {
      setIsEditingTitle(false);
    }
  };

  const handleSave = async () => {
    if (!instanceId || !currentDefinition) {
      return;
    }
    setIsSaving(true);
    try {
      const outcome = await updateFromDefinition(
        engineWorkflowId,
        escapeDollarKeys(currentDefinition) as WorkflowDefinition,
        editedRevisionRef.current
      );
      toast(outcome.conflict ? STEPS_CHANGED_TOAST : { title: "Workflow saved" });
    } catch (err) {
      logger.error("Save failed", { error: err });
      toast({
        title: "Couldn't save the workflow. Try again.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!instanceId) {
      return;
    }
    setIsDeleting(true);
    try {
      await deleteByEngineId(engineWorkflowId);
      setDeleteDialogOpen(false);
      navigate(LIST_PATH);
    } catch (err) {
      logger.error("Failed to delete workflow", { error: err });
      toast({
        title: "Couldn't delete the workflow. Try again.",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* On a phone the actions wrap to a second row under the name rather than
          overlapping it. The name group's minimum width is what forces the wrap: with
          none it would shrink to nothing and the badge would spill over the actions. */}
      <div className="min-h-14 border-b border-border bg-background flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 shrink-0">
        <div className="flex flex-1 items-center gap-3 min-w-[12rem] overflow-hidden">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={() => navigate(LIST_PATH)} aria-label="Back to workflows">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Back to workflows</TooltipContent>
          </Tooltip>
          {isEditingTitle ? (
            <input
              ref={titleInputRef}
              type="text"
              value={editedTitle}
              onChange={(e) => setEditedTitle(e.target.value)}
              onBlur={() => void saveTitle()}
              onKeyDown={handleTitleKeyDown}
              className="text-xl font-semibold bg-transparent border-b-2 border-primary outline-none px-0 py-0 w-full max-w-md"
            />
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="text-xl font-semibold truncate cursor-pointer hover:text-primary transition-colors"
                  onClick={startEditingTitle}
                >
                  {name}
                </button>
              </TooltipTrigger>
              <TooltipContent>Rename workflow</TooltipContent>
            </Tooltip>
          )}
          <Badge
            variant={workflow.isEnabled ? "secondary" : "outline"}
            className={cn("shrink-0", !workflow.isEnabled && "text-muted-foreground")}
          >
            {workflow.isEnabled ? "Enabled" : "Disabled"}
          </Badge>
          {notRunningHealth && <NotRunningBadge health={notRunningHealth} />}
          <NeedsModuleBadge waitingFor={workflow.waitingFor} />
        </div>

        <div className="flex items-center gap-2">
          <Tabs value={tab} onValueChange={(value) => setTab(value as WorkflowEditorTab)}>
            <TabsList>
              <TabsTrigger value="steps" data-testid="tab-workflow-steps">
                Steps
              </TabsTrigger>
              <TabsTrigger value="runs" data-testid="tab-workflow-runs">
                Runs
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setTestRunOpen(true)}
            disabled={!instanceId}
            data-testid="button-workflow-test-run"
          >
            <Play className="h-4 w-4 sm:mr-2" />
            <span className="sr-only sm:not-sr-only">Test run</span>
          </Button>
          <Button
            size="sm"
            variant={hasUnsavedSteps ? "default" : "outline"}
            onClick={handleSave}
            disabled={!currentDefinition || isSaving}
            data-testid="button-workflow-save"
          >
            <Save className="h-4 w-4 mr-2" />
            {isSaving ? "Saving…" : "Save"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setShowJson(true)}>
                <Code className="h-4 w-4 mr-2" />
                View JSON
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => setDeleteDialogOpen(true)}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* The steps stay mounted behind the Runs tab: unmounting them would drop unsaved edits. */}
      <div className={cn("flex-1 overflow-hidden", tab !== "steps" && "hidden")}>
        {instanceId ? (
          <WorkflowFlowEditor
            engineWorkflowId={engineWorkflowId}
            onDefinitionChange={trackEdit}
            onUnsavedChange={setHasUnsavedSteps}
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}
      </div>
      {tab === "runs" && instanceId && (
        <div className="flex-1 overflow-hidden">
          <WorkflowRunsPanel engineWorkflowId={engineWorkflowId} />
        </div>
      )}
      {tab === "steps" && (
        <SaveBar
          onSave={handleSave}
          saving={isSaving}
          disabled={!currentDefinition}
          dirty={hasUnsavedSteps}
          testId="button-workflow-save-bar"
        />
      )}

      <TestRunSheet
        open={testRunOpen}
        onOpenChange={setTestRunOpen}
        engineWorkflowId={engineWorkflowId}
        workflowName={name}
        isEnabled={workflow.isEnabled}
        preset={testPreset}
        otherWorkflows={otherWorkflows}
      />

      <Sheet open={showJson} onOpenChange={setShowJson}>
        <SheetContent className={cn("w-[500px] sm:max-w-none", SHEET_MOTION)}>
          <SheetHeader>
            <SheetTitle>Workflow JSON</SheetTitle>
          </SheetHeader>
          <div className="mt-6">
            <pre className="text-xs bg-muted p-4 rounded-md overflow-auto max-h-[80vh]">
              {JSON.stringify(workflow.definition ?? {}, null, 2)}
            </pre>
          </div>
        </SheetContent>
      </Sheet>

      <DeleteWorkflowDialog
        name={name}
        open={deleteDialogOpen}
        isDeleting={isDeleting}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

interface DeleteWorkflowDialogProps {
  name: string;
  open: boolean;
  isDeleting: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
}

function DeleteWorkflowDialog({ name, open, isDeleting, onOpenChange, onConfirm }: DeleteWorkflowDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete workflow</AlertDialogTitle>
          <AlertDialogDescription>Delete "{name}"? This can't be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              void onConfirm();
            }}
            disabled={isDeleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {isDeleting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
