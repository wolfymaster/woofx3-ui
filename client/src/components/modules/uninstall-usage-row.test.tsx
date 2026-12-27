import { describe, expect, test } from "bun:test";
import { act, create } from "react-test-renderer";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope } from "@/engine/types";
import type { UsageRow } from "@/lib/uninstall-conflicts";
import { UninstallUsageRow } from "./uninstall-usage-row";

// A command's workflow whose stored trigger is not the `command` type: the engine still
// refuses a generic write to it, because a command runs it.
const WORKFLOW_ID = "wf-1";
const definition = {
  id: WORKFLOW_ID,
  name: "!sr",
  trigger: { type: "twitch.chat.message", conditions: [] },
  tasks: [
    { id: "a1", type: "action", action: "song_request", parameters: {} },
    { id: "a2", type: "action", action: "chat.reply", parameters: {}, dependsOn: ["a1"] },
  ],
};

const row: UsageRow = {
  key: "k",
  fix: "steps",
  resource: { resourceType: "action", resourceName: "song_request" },
  resourceNames: ["song_request"],
  user: { sourceType: "workflow", sourceId: WORKFLOW_ID, sourceName: "!sr", context: "step[0]" },
};

describe("UninstallUsageRow for a command's workflow", () => {
  test("removes the step through the command, never the workflow write the engine refuses", async () => {
    const calls: string[] = [];
    const command = {
      engineCommandId: "c1",
      engineWorkflowId: WORKFLOW_ID,
      command: "sr",
      cooldown: 0,
      priority: 0,
      enabled: true,
      visibility: "everyone",
      groupIds: [],
      usernames: [],
    };
    const gateway = {
      workflows: {
        useWorkflow: () => ({ definition, revision: 1 }),
        useCatalog: () => ({ triggers: [], actions: [] }),
        useUpdateRequest: () => async () => {
          calls.push("workflow.update");
          throw new Error("[CONVEX A(workflowActions:updateFromDefinition)] Server Error");
        },
        useRemoveRequest: () => async () => {
          calls.push("workflow.delete");
        },
      },
      commands: {
        useCommands: () => [command],
        useUpdateCommandRequest: () => async () => {
          calls.push("command.update");
        },
        useDeleteCommandRequest: () => async () => {
          calls.push("command.delete");
        },
      },
    } as unknown as EngineGateway;
    const scope = { instanceId: "i1", isInstanceLoading: false } as unknown as EngineScope;

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <EngineScopeProvider scope={scope}>
          <EngineGatewayProvider gateway={gateway}>
            <UninstallUsageRow row={row} isRemoved={false} onRemoved={() => undefined} />
          </EngineGatewayProvider>
        </EngineScopeProvider>
      );
    });
    expect(JSON.stringify(tree.toJSON())).toContain("!sr");
    const button = tree.root.findByType("button");
    await act(async () => {
      button.props.onClick();
    });

    expect(calls).toEqual(["command.update"]);
  });
});
