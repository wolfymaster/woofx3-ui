import type { Doc } from "@convex/_generated/dataModel";
import { COUNTER_KIND, FORM_KIND, QUEUE_KIND, SCHEDULE_KIND, TIMER_KIND } from "@shared/resource-kinds";
import {
  Bell,
  Boxes,
  FlaskConical,
  FolderTree,
  History,
  Layers,
  ListOrdered,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  Power,
  PowerOff,
  Puzzle,
  RotateCcw,
  SkipForward,
  SquareTerminal,
  Tally5,
  Timer,
  Trash2,
  Tv,
  Workflow,
  Zap,
} from "lucide-react";
import { useEngineScope } from "@/engine/context";
import { useChatCommandGroups, useChatCommands, useUpdateChatCommandRequest } from "@/engine/hooks/use-chat-commands";
import { useMacros, useRunMacroRequest } from "@/engine/hooks/use-macros";
import {
  useResourceInstances,
  useResourceInstancesOfKind,
  useResourceKind,
  useResourceKinds,
  useResourceValues,
} from "@/engine/hooks/use-module-resources";
import { useInstalledModules } from "@/engine/hooks/use-modules";
import { useScenes } from "@/engine/hooks/use-scenes";
import { useStreamInfoPresets, useUpdateStreamInfoRequest } from "@/engine/hooks/use-stream-info";
import { useRecentRecaps } from "@/engine/hooks/use-stream-recap";
import { useSendChatMessageRequest } from "@/engine/hooks/use-twitch-chat";
import { useSetWorkflowEnabledRequest, useWorkflows } from "@/engine/hooks/use-workflows";
import type { ModuleResourceInstance } from "@/engine/types";
import { useFireTestEvent } from "@/hooks/use-fire-test-event";
import { useAimedResourceActionRunner, useResourceActionRunner } from "@/hooks/use-resource-action";
import { useWorkflowCatalog } from "@/hooks/use-workflow-catalog";
import { alertBuilderPath } from "@/lib/alert-editor-route";
import { buildAlertTree, flattenAlertTree } from "@/lib/alert-groups";
import { commandEditorPath, commandGroupEditorPath } from "@/lib/command-editor-route";
import { dynamicLucideIcon } from "@/lib/dynamic-lucide-icon";
import { groupLabel } from "@/lib/group-display";
import { applyMacroVariables, hasMacroVariables } from "@/lib/macro-pad";
import { installedModulePath } from "@/lib/marketplace-route";
import { bareModuleKey } from "@/lib/module-key";
import { resourceActions } from "@/lib/resource-actions";
import { resourceName, resourceSettings } from "@/lib/resource-instance";
import {
  counterValue,
  formatDuration,
  parseTimerChange,
  queueEntries,
  scheduleIntervalLabel,
  scheduleState,
  timerState,
} from "@/lib/resource-values";
import { STREAM_OBJECT_ICONS } from "@/lib/stream-object-icons";
import { streamRecapPath } from "@/lib/stream-recap-route";
import { initialValues, payloadFromValues, testEventFields } from "@/lib/test-event-fields";
import { workflowDescription, workflowName } from "@/lib/workflow-display";
import { workflowRunsPath } from "@/lib/workflow-run-route";
import { type PaletteResourceKind, resourceKindItemCommands } from "./resource-kind-commands";
import type { PaletteCommand } from "./types";

/** Whether `path` is `base` or somewhere below it. */
function isAtOrBelow(base: string) {
  return (path: string) => path === base || path.startsWith(`${base}/`);
}

/** Actions nested under an item: listed under it, and found by search from the root. */
function childOf(parent: Pick<PaletteCommand, "id" | "title" | "group">, child: Omit<PaletteCommand, "group">) {
  return {
    ...child,
    id: `${parent.id}:${child.id}`,
    group: parent.group,
    subtitle: child.subtitle ?? parent.title,
    hiddenUntilSearch: true,
  } satisfies PaletteCommand;
}

const RECAP_DATE: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", year: "numeric" };

const RECENT_RECAPS = 10;

/**
 * Everything on the instance a user might look for by name, each with its own actions.
 * With `hasNewAlerts`, what someone automated is called an alert and opens in the builder.
 * Queries only run while the palette is open, since this hook lives in its content.
 */
export function useItemCommands(instance: Doc<"instances"> | null, hasNewAlerts: boolean): PaletteCommand[] {
  const instanceId = instance?._id;
  const { instanceId: engineInstanceId } = useEngineScope();

  const workflows = useWorkflows();
  const commands = useChatCommands();
  const commandGroups = useChatCommandGroups();
  const scenes = useScenes();
  const modules = useInstalledModules();
  const recaps = useRecentRecaps(RECENT_RECAPS);
  const macros = useMacros();
  const presets = useStreamInfoPresets();
  const counters = useResourceInstancesOfKind(COUNTER_KIND);
  const timers = useResourceInstancesOfKind(TIMER_KIND);
  const queues = useResourceInstancesOfKind(QUEUE_KIND);
  const schedules = useResourceInstancesOfKind(SCHEDULE_KIND);
  const forms = useResourceInstancesOfKind(FORM_KIND);
  const counterKind = useResourceKind(COUNTER_KIND);
  const timerKind = useResourceKind(TIMER_KIND);
  const queueKind = useResourceKind(QUEUE_KIND);
  const scheduleKind = useResourceKind(SCHEDULE_KIND);
  const values = useResourceValues();
  const resourceInstances = useResourceInstances();
  const declaredKinds = useResourceKinds();
  const { triggerPresets, actionPresets } = useWorkflowCatalog();

  const setWorkflowEnabled = useSetWorkflowEnabledRequest();
  const updateCommand = useUpdateChatCommandRequest();
  const runMacro = useRunMacroRequest();
  const sendChatMessage = useSendChatMessageRequest();
  const updateChannelInfo = useUpdateStreamInfoRequest();
  const runResourceAction = useResourceActionRunner();
  const runAimedAction = useAimedResourceActionRunner();
  const fireTestEvent = useFireTestEvent();

  if (!instanceId || !engineInstanceId) {
    return [];
  }

  const result: PaletteCommand[] = [];

  const saved = hasNewAlerts ? { noun: "alert", group: "Alerts" } : { noun: "workflow", group: "Workflows" };
  for (const row of workflows ?? []) {
    const base = hasNewAlerts ? alertBuilderPath(row.engineWorkflowId) : `/stream/workflows/${row.engineWorkflowId}`;
    const item: PaletteCommand = {
      id: `workflow:${row.engineWorkflowId}`,
      title: workflowName(row),
      kind: "item",
      group: saved.group,
      subtitle: workflowDescription(row),
      keywords: [saved.noun],
      meta: row.isEnabled ? undefined : "Disabled",
      icon: Workflow,
      action: { type: "navigate", href: base },
      isOpenAt: isAtOrBelow(base),
    };
    const enabled = row.isEnabled;
    item.children = [
      // An alert opens in its builder already.
      ...(hasNewAlerts
        ? []
        : [
            childOf(item, {
              id: "edit",
              title: "Edit in builder",
              kind: "action",
              icon: Pencil,
              action: { type: "navigate", href: `${base}/edit` },
            }),
          ]),
      childOf(item, {
        id: "runs",
        title: "View runs",
        kind: "action",
        keywords: ["history", "executions"],
        icon: History,
        action: { type: "navigate", href: workflowRunsPath(row.engineWorkflowId) },
      }),
      ...(row.waitingFor.length > 0
        ? []
        : [
            childOf(item, {
              id: "toggle",
              title: `${enabled ? "Disable" : "Enable"} ${saved.noun}`,
              kind: "action",
              keywords: [enabled ? "turn off" : "turn on"],
              icon: enabled ? PowerOff : Power,
              action: {
                type: "run",
                run: async () => {
                  await setWorkflowEnabled(row.engineWorkflowId, !enabled);
                  return `${item.title} ${enabled ? "disabled" : "enabled"}`;
                },
              },
            }),
          ]),
    ];
    result.push(item);
  }

  for (const cmd of commands ?? []) {
    const href = commandEditorPath(cmd.engineCommandId);
    const item: PaletteCommand = {
      id: `command:${cmd.engineCommandId}`,
      title: `!${cmd.command}`,
      kind: "item",
      group: "Chat commands",
      keywords: [cmd.command, "command"],
      meta: cmd.enabled ? undefined : "Disabled",
      icon: SquareTerminal,
      action: { type: "navigate", href },
      isOpenAt: isAtOrBelow(href),
    };
    item.children = [
      ...(cmd.waitingFor.length > 0
        ? []
        : [
            childOf(item, {
              id: "toggle",
              title: cmd.enabled ? "Disable command" : "Enable command",
              kind: "action",
              keywords: [cmd.enabled ? "turn off" : "turn on"],
              icon: cmd.enabled ? PowerOff : Power,
              action: {
                type: "run",
                run: async () => {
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
                  return `${item.title} ${cmd.enabled ? "disabled" : "enabled"}`;
                },
              },
            }),
          ]),
    ];
    result.push(item);
  }

  for (const group of commandGroups ?? []) {
    const href = commandGroupEditorPath(group.engineGroupId);
    result.push({
      id: `command-group:${group.engineGroupId}`,
      title: groupLabel(group),
      kind: "item",
      group: "Command groups",
      keywords: ["group", "permissions"],
      icon: FolderTree,
      action: { type: "navigate", href },
    });
  }

  const moduleFor = (kind: { moduleName: string } | null | undefined, row: ModuleResourceInstance) =>
    kind?.moduleName ?? row.moduleName;
  const resourceRun = (row: ModuleResourceInstance, moduleName: string, actionId: string, params = {}) => {
    return async () => {
      await runResourceAction(row, moduleName, actionId, params);
      return undefined;
    };
  };

  for (const row of counters ?? []) {
    const moduleName = moduleFor(counterKind, row);
    const href = `/stream/counters/${encodeURIComponent(row.resourceInstanceId)}`;
    const value = counterValue(values?.[row.canonicalId], resourceSettings(row));
    const item: PaletteCommand = {
      id: `counter:${row.canonicalId}`,
      title: resourceName(row),
      kind: "item",
      group: "Counters",
      keywords: ["counter"],
      meta: String(value),
      icon: Tally5,
      action: { type: "navigate", href },
      isOpenAt: isAtOrBelow(href),
    };
    item.children = [
      childOf(item, {
        id: "increment",
        title: "Increment",
        kind: "action",
        keywords: ["add", "plus", "+1", "up"],
        meta: String(value),
        icon: Plus,
        action: { type: "run", run: resourceRun(row, moduleName, "counter.increment"), keepOpen: true },
      }),
      childOf(item, {
        id: "decrement",
        title: "Decrement",
        kind: "action",
        keywords: ["subtract", "minus", "-1", "down"],
        meta: String(value),
        icon: Minus,
        action: { type: "run", run: resourceRun(row, moduleName, "counter.decrement"), keepOpen: true },
      }),
      childOf(item, {
        id: "set",
        title: "Set value…",
        kind: "action",
        icon: Pencil,
        action: {
          type: "prompt",
          prompt: {
            placeholder: `New value for ${item.title}`,
            submitLabel: (text) => `Set ${item.title} to ${text || "…"}`,
            run: async (text) => {
              const next = Number(text.trim());
              if (text.trim() === "" || !Number.isInteger(next)) {
                throw new Error("Type a whole number");
              }
              await runResourceAction(row, moduleName, "counter.set", { value: next });
              return `${item.title} set to ${next}`;
            },
          },
        },
      }),
      childOf(item, {
        id: "reset",
        title: "Reset",
        kind: "action",
        keywords: ["zero", "clear"],
        icon: RotateCcw,
        confirm: true,
        action: { type: "run", run: resourceRun(row, moduleName, "counter.reset") },
      }),
    ];
    result.push(item);
  }

  const now = Date.now();
  for (const row of timers ?? []) {
    const moduleName = moduleFor(timerKind, row);
    const href = `/stream/timers/${encodeURIComponent(row.resourceInstanceId)}`;
    const state = timerState(values?.[row.canonicalId], resourceSettings(row), now);
    const running = state.running && state.remainingMs > 0;
    const item: PaletteCommand = {
      id: `timer:${row.canonicalId}`,
      title: resourceName(row),
      kind: "item",
      group: "Timers",
      keywords: ["timer", "countdown"],
      meta: `${formatDuration(state.remainingMs)}${running ? " ▶" : ""}`,
      icon: Timer,
      action: { type: "navigate", href },
      isOpenAt: isAtOrBelow(href),
    };
    const addTime = (seconds: number, label: string) =>
      childOf(item, {
        id: `add-${seconds}`,
        title: label,
        kind: "action",
        keywords: ["add time", "extend"],
        icon: Plus,
        action: { type: "run", run: resourceRun(row, moduleName, "timer.add", { seconds }), keepOpen: true },
      });
    item.children = [
      running
        ? childOf(item, {
            id: "pause",
            title: "Pause",
            kind: "action",
            keywords: ["stop"],
            icon: Pause,
            action: { type: "run", run: resourceRun(row, moduleName, "timer.pause") },
          })
        : childOf(item, {
            id: "start",
            title: "Start",
            kind: "action",
            keywords: ["resume", "play"],
            icon: Play,
            action: { type: "run", run: resourceRun(row, moduleName, "timer.start") },
          }),
      addTime(60, "Add 1 minute"),
      addTime(300, "Add 5 minutes"),
      childOf(item, {
        id: "set",
        title: "Set time…",
        kind: "action",
        icon: Pencil,
        action: {
          type: "prompt",
          prompt: {
            placeholder: "Time left, e.g. 5m, 1h30m or 1:30; +1h or -30s changes it",
            submitLabel: (text) => `Change ${item.title} to ${text || "…"}`,
            run: async (text) => {
              const change = parseTimerChange(text);
              if (change === null) {
                throw new Error("Type a time such as 5m, 1h30m or 1:30, or +1h or -30s to change it");
              }
              await runResourceAction(row, moduleName, change.actionId, { seconds: change.seconds });
              if (change.actionId === "timer.add") {
                const verb = change.seconds < 0 ? "shortened" : "extended";
                return `${item.title} ${verb} by ${formatDuration(Math.abs(change.seconds) * 1000)}`;
              }
              return `${item.title} set to ${formatDuration(change.seconds * 1000)}`;
            },
          },
        },
      }),
      childOf(item, {
        id: "reset",
        title: "Reset",
        kind: "action",
        icon: RotateCcw,
        confirm: true,
        action: { type: "run", run: resourceRun(row, moduleName, "timer.reset") },
      }),
    ];
    result.push(item);
  }

  for (const row of schedules ?? []) {
    const moduleName = moduleFor(scheduleKind, row);
    const href = `/stream/schedules/${encodeURIComponent(row.resourceInstanceId)}`;
    const { running } = scheduleState(values?.[row.canonicalId], now);
    const item: PaletteCommand = {
      id: `schedule:${row.canonicalId}`,
      title: resourceName(row),
      kind: "item",
      group: "Schedules",
      keywords: ["schedule", "repeat", "interval"],
      meta: `${scheduleIntervalLabel(resourceSettings(row))}${running ? " ▶" : ""}`,
      icon: STREAM_OBJECT_ICONS.schedules,
      action: { type: "navigate", href },
      isOpenAt: isAtOrBelow(href),
    };
    item.children = [
      running
        ? childOf(item, {
            id: "stop",
            title: "Stop",
            kind: "action",
            keywords: ["pause"],
            icon: Pause,
            action: { type: "run", run: resourceRun(row, moduleName, "schedule.stop") },
          })
        : childOf(item, {
            id: "start",
            title: "Start",
            kind: "action",
            keywords: ["resume", "play"],
            icon: Play,
            action: { type: "run", run: resourceRun(row, moduleName, "schedule.start") },
          }),
    ];
    result.push(item);
  }

  for (const row of forms ?? []) {
    const href = `/stream/forms/${encodeURIComponent(row.resourceInstanceId)}`;
    result.push({
      id: `form:${row.canonicalId}`,
      title: resourceName(row),
      kind: "item",
      group: "Forms",
      keywords: ["form", "questions", "submissions"],
      icon: STREAM_OBJECT_ICONS.forms,
      action: { type: "navigate", href },
      isOpenAt: isAtOrBelow(href),
    });
  }

  for (const row of queues ?? []) {
    const moduleName = moduleFor(queueKind, row);
    const href = `/stream/queues/${encodeURIComponent(row.resourceInstanceId)}`;
    const entries = queueEntries(values?.[row.canonicalId]);
    const item: PaletteCommand = {
      id: `queue:${row.canonicalId}`,
      title: resourceName(row),
      kind: "item",
      group: "Queues",
      keywords: ["queue", "line"],
      meta: `${entries.length} waiting`,
      icon: ListOrdered,
      action: { type: "navigate", href },
      isOpenAt: isAtOrBelow(href),
    };
    item.children = [
      childOf(item, {
        id: "next",
        title: entries[0] ? `Next: ${entries[0]}` : "Next",
        kind: "action",
        keywords: ["next", "advance", "pop"],
        icon: SkipForward,
        action: { type: "run", run: resourceRun(row, moduleName, "queue.next"), keepOpen: true },
      }),
      childOf(item, {
        id: "add",
        title: "Add to queue…",
        kind: "action",
        keywords: ["join", "enqueue"],
        icon: Plus,
        action: {
          type: "prompt",
          prompt: {
            placeholder: "Who or what to add",
            submitLabel: (text) => `Add ${text || "…"} to ${item.title}`,
            run: async (text) => {
              await runResourceAction(row, moduleName, "queue.add", { entry: text.trim() });
              return `Added ${text.trim()} to ${item.title}`;
            },
          },
        },
      }),
      ...entries.map((entry, index) =>
        childOf(item, {
          id: `remove-${index}`,
          title: `Remove ${entry}`,
          kind: "action",
          icon: Minus,
          action: { type: "run", run: resourceRun(row, moduleName, "queue.remove", { entry }), keepOpen: true },
        })
      ),
      childOf(item, {
        id: "clear",
        title: "Clear queue",
        kind: "action",
        keywords: ["empty"],
        icon: Trash2,
        confirm: true,
        action: { type: "run", run: resourceRun(row, moduleName, "queue.clear") },
      }),
    ];
    result.push(item);
  }

  const kinds = (declaredKinds ?? []).map(
    (declared): PaletteResourceKind => ({
      moduleName: declared.moduleName,
      kind: declared.kind,
      name: declared.name,
      icon: declared.icon ? dynamicLucideIcon(declared.icon) : Boxes,
      summaryPath: declared.summaryPath,
      actions: resourceActions(actionPresets, `${declared.moduleName}:${declared.kind}`),
    })
  );
  result.push(...resourceKindItemCommands(kinds, resourceInstances ?? [], values ?? {}, runAimedAction));

  for (const scene of scenes ?? []) {
    if (!scene.engineSceneId) {
      continue;
    }
    const href = `/stream/scenes/${scene.engineSceneId}`;
    result.push({
      id: `scene:${scene.engineSceneId}`,
      title: scene.name,
      kind: "item",
      group: "Scenes",
      subtitle: scene.description,
      keywords: ["scene", "overlay"],
      icon: Layers,
      action: { type: "navigate", href },
    });
  }

  for (const mod of modules ?? []) {
    const key = bareModuleKey(mod.moduleKey) ?? mod.id;
    result.push({
      id: `module:${key}`,
      title: mod.name,
      kind: "item",
      group: "Modules",
      subtitle: mod.description,
      keywords: ["module", ...(mod.tags ?? [])],
      meta: mod.status !== "installed" ? mod.status : `v${mod.version}`,
      icon: Puzzle,
      action: { type: "navigate", href: installedModulePath(key) },
    });
  }

  for (const row of recaps ?? []) {
    if (row.summary.kind !== "read") {
      continue;
    }
    result.push({
      id: `recap:${row.sessionId}`,
      title: new Date(row.summary.session.startedAt).toLocaleDateString(undefined, RECAP_DATE),
      kind: "item",
      group: "Stream recaps",
      keywords: ["recap", "stream", "session"],
      icon: Tv,
      action: { type: "navigate", href: streamRecapPath(row.sessionId) },
    });
  }

  for (const section of flattenAlertTree(buildAlertTree(triggerPresets))) {
    const href = `/stream/alerts/${section.id.split("/").map(encodeURIComponent).join("/")}`;
    const item: PaletteCommand = {
      id: `alert:${section.id}`,
      title: section.label,
      kind: "item",
      group: "Alerts",
      keywords: ["alert", ...section.presets.map((preset) => preset.name)],
      icon: Bell,
      action: { type: "navigate", href },
      isOpenAt: isAtOrBelow(href),
    };
    item.children = section.presets.map((preset) =>
      childOf(item, {
        id: `test:${preset.id}`,
        title: `Fire test ${preset.name}`,
        kind: "action",
        keywords: ["test event", "simulate", "trigger", "debug"],
        icon: FlaskConical,
        action: {
          type: "run",
          run: async () => {
            const fields = testEventFields(preset);
            const fired = await fireTestEvent(preset, payloadFromValues(fields, initialValues(fields)));
            return fired ? `Fired a test ${preset.name}` : undefined;
          },
        },
      })
    );
    result.push(item);
  }

  for (const macro of macros ?? []) {
    // A macro that asks for values, or that calls a URL from this browser, stays on its pad.
    if (macro.type === "http-request" || hasMacroVariables(macro.config)) {
      continue;
    }
    result.push({
      id: `macro:${macro.id}`,
      title: macro.label,
      kind: "action",
      group: "Macros",
      keywords: ["macro", "button"],
      icon: Zap,
      action: {
        type: "run",
        run: async () => {
          if (macro.type === "send-message") {
            await sendChatMessage(applyMacroVariables(macro.config, {}).message ?? "");
          } else {
            await runMacro(macro.id, []);
          }
          return `Ran ${macro.label}`;
        },
      },
    });
  }

  for (const preset of presets ?? []) {
    result.push({
      id: `stream-preset:${preset.id}`,
      title: `Apply stream preset: ${preset.name}`,
      kind: "action",
      group: "Stream",
      keywords: ["title", "category", "tags", "stream info"],
      icon: Tv,
      action: {
        type: "run",
        run: async () => {
          const { unapplied } = await updateChannelInfo(preset.info);
          return unapplied.length > 0
            ? `Applied ${preset.name}; Twitch kept its own ${unapplied.join(", ")}`
            : `Applied ${preset.name}`;
        },
      },
    });
  }

  return result;
}
