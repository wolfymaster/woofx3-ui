import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import type { ComponentProps, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope, Macro, MacroId, MacroInput } from "@/engine/types";
import type { AppLogger } from "@/lib/logger";
import { LoggerProvider } from "@/lib/logger-context";
import { $macroDraft, MACRO_ACTION_PATH } from "@/lib/macro-action";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// bun's mock.module is process-wide, so the real dialog is put back in afterAll.
const real = { ...(await import("./macro-pad-config-modal")) };
type DialogProps = ComponentProps<typeof real.MacroConfigModal>;
// stylegate:ignore ANY-LAY-005 reason="the mocked dialog reports what the pad gives it"
let dialog: DialogProps | undefined;
mock.module("./macro-pad-config-modal", () => ({
  MacroConfigModal: (props: DialogProps) => {
    dialog = props;
    return null;
  },
}));
// Messages go to every toaster in the process, including one a test elsewhere left up.
const realToast = { ...(await import("@/hooks/use-toast")) };
// stylegate:ignore ANY-LAY-005 reason="the mocked toast reports what was said"
const told: unknown[] = [];
const toast = ({ title }: { title: string }) => told.push(title);
mock.module("@/hooks/use-toast", () => ({ ...realToast, useToast: () => ({ toast }) }));
afterAll(() => {
  mock.module("./macro-pad-config-modal", () => real);
  mock.module("@/hooks/use-toast", () => realToast);
  $macroDraft.set(null);
});
const { MacroPad } = await import("./macro-pad");

const input: MacroInput = { label: "Hype", type: "run-action", config: {} };
const macro: Macro = { ...input, id: "one" as MacroId };
const old: Macro = { id: "old" as MacroId, label: "Old", type: "trigger-workflow", config: { workflowId: "w1" } };
const MACROS = [macro, old];
const request = () => async () => undefined;
// stylegate:ignore ANY-LAY-005 reason="the fake engine reports which buttons ran"
const ran: unknown[] = [];
const run = () => async (id: MacroId) => {
  ran.push(id);
};
const list = async () => [];
const engine = {
  macros: {
    useMacros: () => MACROS,
    useAddRequest: request,
    useUpdateRequest: request,
    useDeleteRequest: request,
    useReorderRequest: request,
    useRunRequest: run,
  },
  commands: { useCommands: () => [] },
  modules: { useWorkflowsRequest: () => list },
  twitchChat: { useSendMessageRequest: request },
} satisfies { [Group in keyof EngineGateway]?: Partial<Record<keyof EngineGateway[Group], unknown>> };
const EditorSection = () => null;
const useRemoteTriggers = () => ({ canManage: true, statuses: {}, EditorSection });

async function show(hasNewAlerts: boolean) {
  const { hook, history } = memoryLocation({ path: "/", record: true });
  let pad: ReactTestRenderer | undefined;
  await act(async () => {
    pad = create(
      <Router hook={hook} searchHook={() => "tab=main"}>
        <LoggerProvider logger={{ info() {}, error() {} } as unknown as AppLogger}>
          <EngineGatewayProvider gateway={engine as unknown as EngineGateway}>
            <EngineScopeProvider scope={{ instanceId: "mine" } as EngineScope}>
              <MacroPad useRemoteTriggers={useRemoteTriggers} hasNewAlerts={hasNewAlerts} />
            </EngineScopeProvider>
          </EngineGatewayProvider>
        </LoggerProvider>
      </Router>
    );
  });
  const press = (label: string) =>
    act(async () => {
      pad?.root
        .find(({ type, props }) => type === "button" && props["data-testid"] === `button-macro-${label}`)
        .props.onClick();
    });
  return { at: () => history.at(-1), press };
}

beforeEach(() => $macroDraft.set(null));

test("a button's action is made on its own page, and its editor opens again after that", async () => {
  const { at } = await show(true);
  expect(dialog?.open).toBe(false);
  act(() => dialog?.onMakeAction?.(input, null));
  expect(at()).toBe(MACRO_ACTION_PATH);
  const draft = $macroDraft.get();
  expect(draft).toEqual({ macroId: null, input, typedLabel: null, returnTo: "/?tab=main", instanceId: "mine" });

  $macroDraft.set(draft && { ...draft, macroId: macro.id });
  await show(true);
  expect(dialog).toMatchObject({ open: true, macro, resumed: { input } });
  expect($macroDraft.get()).toBeNull();
});

test("without the new alert screens the action is set up in the dialog", async () => {
  await show(false);
  expect(dialog?.onMakeAction).toBeUndefined();
});

test("a button set up to run a workflow asks for something to do where the new alert screens are, and runs elsewhere", async () => {
  ran.length = 0;
  await (await show(true)).press("old");
  expect(dialog).toMatchObject({ open: true, macro: old });
  expect(ran).toEqual([]);
  expect(told).toEqual(['Choose what "Old" does']);
  await (await show(false)).press("old");
  expect(ran).toEqual(["old"]);
});

test("a button being added says where its link for other devices will be, with the new alert screens only", async () => {
  await show(true);
  expect(renderToStaticMarkup(dialog?.remoteTriggerSection as ReactElement)).toContain(
    "Press from a Stream Deck or phone"
  );
  await show(false);
  expect(dialog?.remoteTriggerSection).toBeFalsy();
});
