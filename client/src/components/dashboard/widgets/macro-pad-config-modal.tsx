import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { AdvancedDisclosure } from "@/components/alerts/advanced-disclosure";
import { isInsideActionPicker } from "@/components/flow/object-action-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { Macro, MacroInput } from "@/engine/types";
import { useWorkflowCatalog } from "@/hooks/use-workflow-catalog";
import { firstMacroAction, type MacroDraft, openMacroAction, storableMacroAction } from "@/lib/macro-action";
import {
  chatCommandParts,
  extractMacroVariables,
  httpRequestProblem,
  type MacroActionStep,
  type MacroActionType,
  type MacroConfig,
  type MacroHttpMethod,
  type MacroStep,
  macroButtonLabel,
  typedMacroLabel,
} from "@/lib/macro-pad";
import { cn } from "@/lib/utils";
import { MacroActionPreview } from "./macro-action-preview";
import { MacroActionStepEditor, useMacroActionSentence } from "./macro-action-step";
import { MacroColorPicker } from "./macro-color-picker";
import { MacroIconPicker } from "./macro-icon-picker";

/**
 * Minimal shape the picker needs — only `id` + `name` are read. Sourced from
 * `useEngineWorkflowsRequest`, which projects the engine's PaginatedWorkflows
 * into this.
 */
type WorkflowOption = { id: string; name: string };

/** A chat command the "Chat Command" dropdown offers, from `useChatCommands`. */
type CommandOption = { command: string; argumentPattern?: string; enabled: boolean };

interface MacroConfigModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  macro: Macro | null;
  workflows: WorkflowOption[];
  commands: CommandOption[];
  /**
   * The macro has a trigger URL and the viewer may not change what it does:
   * only its label, icon and color stay editable.
   */
  behaviorLocked: boolean;
  /** Shown under the form for a saved macro, such as its remote trigger; null for none. */
  remoteTriggerSection: ReactNode;
  /** What was being set up when its action was made on another page; null when it opens as stored. */
  resumed: MacroDraft | null;
  /** Leaves to make the action in the alert builder. Without it, the action is set up here. */
  onMakeAction?: (input: MacroInput, typedLabel: string | null) => void;
  /** Ids are assigned by the server, so an edit is identified by `macro`, not by the payload. */
  onSave: (input: MacroInput) => void;
}

export function MacroConfigModal({
  open,
  onOpenChange,
  macro,
  workflows,
  commands,
  behaviorLocked,
  remoteTriggerSection,
  resumed,
  onMakeAction,
  onSave,
}: MacroConfigModalProps) {
  // What the streamer typed as the label; null while a run-action button's label
  // follows its step's sentence.
  const [typedLabel, setTypedLabel] = useState<string | null>(null);
  // Whether an opened button's stored label has been compared with its step's
  // sentence, which can only happen once the catalog has loaded.
  const typedLabelSettled = useRef(true);
  const [icon, setIcon] = useState<string | undefined>(undefined);
  const [color, setColor] = useState<string | undefined>(undefined);
  const [type, setType] = useState<MacroActionType>("send-message");
  const [message, setMessage] = useState("");
  const [command, setCommand] = useState("");
  const [commandText, setCommandText] = useState("");
  const [workflowId, setWorkflowId] = useState("");
  const [httpUrl, setHttpUrl] = useState("");
  const [httpMethod, setHttpMethod] = useState<MacroHttpMethod>("GET");
  const [httpHeaders, setHttpHeaders] = useState("");
  const [httpBody, setHttpBody] = useState("");
  // Held with its settings' `$` keys restored; escaped again on save.
  const [actionStep, setActionStep] = useState<MacroActionStep | null>(null);
  // Made in the alert builder; kept as stored, and then `actionStep` is null.
  const [steps, setSteps] = useState<MacroStep[] | null>(null);
  const action = useMemo((): MacroConfig => {
    if (steps) {
      return { steps };
    }
    return actionStep ? { actionStep: storableMacroAction(actionStep) } : {};
  }, [steps, actionStep]);
  const firstAction = useMemo(() => firstMacroAction(action), [action]);
  const { actionPresets, catalogActions, loading: catalogLoading } = useWorkflowCatalog();
  const actionSentence = useMacroActionSentence(
    open ? firstAction : null,
    actionPresets,
    catalogActions,
    catalogLoading
  );
  const sentence = type === "run-action" ? actionSentence.sentence : "";
  const label = macroButtonLabel(typedLabel, sentence);

  // A stored label that is its step's sentence keeps following the step. Declared
  // before the reset below so it never compares a just-opened button's label with
  // the step of the button opened before it.
  useEffect(() => {
    if (typedLabelSettled.current || !actionSentence.ready || firstAction === null) {
      return;
    }
    typedLabelSettled.current = true;
    setTypedLabel((typed) => (typed === null ? null : typedMacroLabel(typed, actionSentence.sentence)));
  }, [actionSentence.ready, actionSentence.sentence, firstAction]);

  const makesActions = onMakeAction !== undefined;
  // `open` deliberately triggers the reset branch even when `macro` (e.g.
  // repeatedly null for "Add Macro") doesn't change identity between opens.
  // biome-ignore lint/correctness/useExhaustiveDependencies: open is a deliberate re-run trigger for the form reset
  useEffect(() => {
    const shown = resumed?.input ?? macro;
    if (shown) {
      setTypedLabel(resumed ? resumed.typedLabel : shown.label);
      typedLabelSettled.current = resumed !== null || shown.type !== "run-action";
      setIcon(shown.icon);
      setColor(shown.color);
      setType(makesActions && shown.type === "trigger-workflow" ? "run-action" : shown.type);
      setMessage(shown.config.message || "");
      const parts = chatCommandParts(shown.config);
      setCommand(parts.command);
      setCommandText(parts.text);
      setWorkflowId(shown.config.workflowId || "");
      setHttpUrl(shown.config.url || "");
      setHttpMethod(shown.config.method || "GET");
      setHttpHeaders(JSON.stringify(shown.config.headers || {}, null, 2));
      setHttpBody(shown.config.body || "");
      setSteps(shown.config.steps ?? null);
      setActionStep(shown.config.actionStep && !shown.config.steps ? openMacroAction(shown.config.actionStep) : null);
    } else {
      setTypedLabel(null);
      typedLabelSettled.current = true;
      setIcon(undefined);
      setColor(undefined);
      setType("send-message");
      setMessage("");
      setCommand("");
      setCommandText("");
      setWorkflowId("");
      setHttpUrl("");
      setHttpMethod("GET");
      setHttpHeaders("");
      setHttpBody("");
      setActionStep(null);
      setSteps(null);
    }
  }, [macro, resumed, open, makesActions]);

  // Headers are typed as free text, so a half-written JSON object is a normal
  // intermediate state — treat unparseable as "no headers yet" rather than
  // letting it throw on every keystroke.
  const parsedHeaders = useMemo((): Record<string, string> => {
    if (!httpHeaders.trim()) {
      return {};
    }
    try {
      const parsed = JSON.parse(httpHeaders);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
    } catch {
      return {};
    }
  }, [httpHeaders]);

  const variables = useMemo(
    () =>
      extractMacroVariables({
        ...(type === "send-message" && { message }),
        ...(type === "chat-command" && { commandText }),
        ...(type === "http-request" && { url: httpUrl, body: httpBody, headers: parsedHeaders }),
        ...(type === "run-action" && action),
      }),
    [type, message, commandText, httpUrl, httpBody, parsedHeaders, action]
  );

  // The alert builder makes a series of actions, so a saved workflow is no longer something to pick beside it.
  // stylegate:ignore ANY-VRB-004 reason="both ways exist only while the feature flag rolls out"
  const hasWorkflows = !makesActions;
  const offersHttp = makesActions || type === "http-request";
  const tabCount = 3 + Number(hasWorkflows) + Number(offersHttp);
  const httpProblem =
    makesActions && type === "http-request"
      ? httpRequestProblem({ url: httpUrl, method: httpMethod, headers: httpHeaders, body: httpBody })
      : null;
  const selectedCommand = commands.find((option) => option.command === command);
  // A button can outlive the command it runs; keep that name selectable so
  // opening the editor does not silently blank it.
  const commandOptions =
    command && !selectedCommand ? [{ command, enabled: false, missing: true }, ...commands] : commands;

  const isComplete =
    label.trim().length > 0 &&
    httpProblem === null &&
    (type !== "send-message" || message.trim().length > 0) &&
    (type !== "chat-command" || command.length > 0) &&
    (type !== "trigger-workflow" || workflowId.length > 0) &&
    (type !== "run-action" || steps !== null || actionStep !== null);

  const currentInput = (): MacroInput => ({
    label,
    icon,
    color,
    type,
    config: {
      ...(type === "send-message" && { message }),
      ...(type === "chat-command" && { command, commandText }),
      ...(type === "trigger-workflow" && { workflowId }),
      ...(type === "http-request" && {
        url: httpUrl,
        method: httpMethod,
        headers: parsedHeaders,
        body: httpBody,
      }),
      ...(type === "run-action" && action),
    },
  });

  const handleSave = () => {
    if (!isComplete) {
      return;
    }
    const newMacro = currentInput();

    // A locked macro keeps its stored behavior exactly: the editor splits an
    // older `!word rest` command into word and arguments, which would read as a
    // behavior change and be refused.
    onSave(behaviorLocked && macro ? { ...newMacro, type: macro.type, config: macro.config } : newMacro);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-2xl max-h-[90vh] overflow-y-auto"
        onEscapeKeyDown={(event) => {
          if (isInsideActionPicker(event.target)) {
            event.preventDefault();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{macro ? "Edit Macro" : "Add Macro"}</DialogTitle>
          <DialogDescription>Set up what this button does.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="macro-label">Label</Label>
              <Input
                id="macro-label"
                placeholder={sentence || "e.g., Send Hello"}
                value={typedLabel ?? sentence}
                onChange={(e) => {
                  typedLabelSettled.current = true;
                  setTypedLabel(e.target.value);
                }}
                data-testid="input-macro-label"
              />
              {sentence !== "" && !typedLabel && (
                <p className="text-xs text-muted-foreground" data-testid="text-macro-label-follows">
                  Named after its action until you type your own.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="macro-icon">Icon</Label>
              <MacroIconPicker id="macro-icon" value={icon} onChange={setIcon} />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Color</Label>
            <MacroColorPicker value={color} onChange={setColor} />
          </div>

          {behaviorLocked && (
            <p className="text-xs text-muted-foreground" data-testid="macro-behavior-locked">
              Only owners and admins can change what this button does, because it can be pressed from another device.
              You can still change its name, icon and color.
            </p>
          )}

          <fieldset disabled={behaviorLocked} className="min-w-0">
            <Tabs value={type} onValueChange={(v) => setType(v as MacroActionType)}>
              <TabsList
                className={cn(
                  "grid h-auto w-full grid-cols-2",
                  tabCount === 3 && "sm:grid-cols-3",
                  tabCount === 4 && "sm:grid-cols-4",
                  tabCount === 5 && "sm:grid-cols-5"
                )}
              >
                <TabsTrigger value="send-message">Send Message</TabsTrigger>
                <TabsTrigger value="chat-command">Chat Command</TabsTrigger>
                {hasWorkflows && <TabsTrigger value="trigger-workflow">Workflow</TabsTrigger>}
                <TabsTrigger value="run-action">Action</TabsTrigger>
                {offersHttp && <TabsTrigger value="http-request">HTTP Request</TabsTrigger>}
              </TabsList>

              <TabsContent value="send-message" className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="chat-message">Message</Label>
                  <Textarea
                    id="chat-message"
                    placeholder="e.g., Welcome in!"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={3}
                    maxLength={500}
                    data-testid="input-macro-message"
                  />
                  <p className="text-xs text-muted-foreground">Sent to chat from your account.</p>
                </div>
              </TabsContent>

              <TabsContent value="chat-command" className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="chat-command">Command</Label>
                  <Select value={command} onValueChange={setCommand}>
                    <SelectTrigger id="chat-command" data-testid="select-macro-command">
                      <SelectValue placeholder={commands.length > 0 ? "Select a command" : "No chat commands yet"} />
                    </SelectTrigger>
                    <SelectContent>
                      {commandOptions.map((option) => (
                        <SelectItem key={option.command} value={option.command}>
                          !{option.command}
                          {"missing" in option ? " (not found)" : !option.enabled && " (disabled)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Runs the command as if you typed it.</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="chat-command-text">Arguments</Label>
                  <Input
                    id="chat-command-text"
                    placeholder={selectedCommand?.argumentPattern || "e.g., a username"}
                    value={commandText}
                    onChange={(e) => setCommandText(e.target.value)}
                    data-testid="input-macro-command-text"
                  />
                  <p className="text-xs text-muted-foreground">
                    {selectedCommand?.argumentPattern ? (
                      <>
                        Typed after the command, as in chat. This command expects{" "}
                        <code className="font-mono text-foreground">{selectedCommand.argumentPattern}</code>.
                      </>
                    ) : (
                      "Optional. Typed after the command, as in chat."
                    )}
                  </p>
                </div>
              </TabsContent>

              <TabsContent value="trigger-workflow" className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="workflow-select">Workflow</Label>
                  <Select value={workflowId} onValueChange={setWorkflowId}>
                    <SelectTrigger id="workflow-select">
                      <SelectValue placeholder="Select a workflow" />
                    </SelectTrigger>
                    <SelectContent>
                      {workflows.map((workflow) => (
                        <SelectItem key={workflow.id} value={workflow.id}>
                          {workflow.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </TabsContent>

              <TabsContent value="run-action" className="space-y-4 mt-4">
                {
                  // stylegate:ignore ANY-VRB-004 reason="both editors exist only while the feature flag rolls out"
                  onMakeAction ? (
                    <MacroActionPreview action={action} onOpen={() => onMakeAction(currentInput(), typedLabel)} />
                  ) : (
                    <>
                      {steps && (
                        <p className="text-sm text-muted-foreground" data-testid="text-macro-made-elsewhere">
                          What this button does was made in the new alert builder, and it keeps working. Choosing an
                          action here replaces all of it.
                        </p>
                      )}
                      <MacroActionStepEditor
                        value={actionStep}
                        onChange={(step) => {
                          setSteps(null);
                          setActionStep(step);
                        }}
                        actionPresets={actionPresets}
                        catalogActions={catalogActions}
                        catalogLoading={catalogLoading}
                        sentence={actionSentence.sentence}
                      />
                    </>
                  )
                }
              </TabsContent>

              <TabsContent value="http-request" className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="http-url">URL</Label>
                  <Input
                    id="http-url"
                    placeholder="https://example.com"
                    value={httpUrl}
                    onChange={(e) => setHttpUrl(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="http-method">Method</Label>
                  <Select value={httpMethod} onValueChange={(v) => setHttpMethod(v as MacroHttpMethod)}>
                    <SelectTrigger id="http-method">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="GET">GET</SelectItem>
                      <SelectItem value="POST">POST</SelectItem>
                      <SelectItem value="PUT">PUT</SelectItem>
                      <SelectItem value="DELETE">DELETE</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="http-headers">Headers (JSON)</Label>
                  <Textarea
                    id="http-headers"
                    placeholder={makesActions ? '{"X-Scene": "intro"}' : '{"Authorization": "Bearer token"}'}
                    aria-describedby={makesActions ? "http-headers-note" : undefined}
                    value={httpHeaders}
                    onChange={(e) => setHttpHeaders(e.target.value)}
                    rows={3}
                  />
                  {makesActions && (
                    <p id="http-headers-note" className="text-xs text-muted-foreground">
                      Everyone who can open this dashboard can read these, so don't put a password or private token
                      here.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="http-body">Body (JSON)</Label>
                  <Textarea
                    id="http-body"
                    placeholder='{"key": "value"}'
                    value={httpBody}
                    onChange={(e) => setHttpBody(e.target.value)}
                    rows={4}
                  />
                </div>
                {makesActions && (
                  <p className="text-xs text-muted-foreground">
                    Sent from the browser the button is pressed in. Some sites refuse requests from a browser, and some
                    browsers block plain http:// addresses, such as a device on your own network.
                  </p>
                )}
                {httpProblem && httpUrl !== "" && (
                  <p role="alert" className="text-sm text-destructive" data-testid="text-macro-http-problem">
                    {httpProblem}
                  </p>
                )}
              </TabsContent>
            </Tabs>
          </fieldset>

          {variables.length > 0 && (
            <div className="rounded-md border border-border p-3 space-y-1.5" data-testid="macro-variables-hint">
              <p className="text-xs text-muted-foreground">
                Pressing this button will ask for{" "}
                {variables.map((name, index) => (
                  <span key={name}>
                    {index > 0 && ", "}
                    <code className="font-mono text-foreground">{name}</code>
                  </span>
                ))}
                .
              </p>
            </div>
          )}

          <AdvancedDisclosure testId="macro-advanced">
            <p className="text-xs text-muted-foreground">
              Write <code className="font-mono">{"{{name}}"}</code> in any text{" "}
              {onMakeAction && type === "run-action" ? "of its action" : "above"} to be asked for its value each time
              the button is pressed.
            </p>
            {!offersHttp && (
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                disabled={behaviorLocked}
                onClick={() => setType("http-request")}
                data-testid="button-macro-use-http"
              >
                Send an HTTP request instead
              </Button>
            )}
          </AdvancedDisclosure>

          {remoteTriggerSection && (macro || type !== "http-request") && (
            <div className="rounded-md border border-border p-3">{remoteTriggerSection}</div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!isComplete} data-testid="button-save-macro">
            {macro ? "Save" : "Add Macro"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
