import { describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { AlertDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { RadioGroup } from "@/components/ui/radio-group";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope, ModuleCommandDecision } from "@/engine/types";
import { CommandConflictsForm } from "./command-conflicts-dialog";

// Radix's radio reads the DOM, which the test renderer lacks; the form only needs its value and change handler.
mock.module("@/components/ui/radio-group", () => ({
  RadioGroup: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  RadioGroupItem: () => null,
}));

const conflict = { manifestId: "sr", name: "Song request", command: "song", commandId: "c-1", ownerModuleId: "" };
const gateway = {
  commands: { useCommands: () => [{ engineCommandId: "c-1", command: "song", visibility: "public" }] },
} as unknown as EngineGateway;

function render(onDecide: (decisions: ModuleCommandDecision[]) => void): ReactTestRenderer {
  let form: ReactTestRenderer | undefined;
  act(() => {
    form = create(
      <EngineGatewayProvider gateway={gateway}>
        <EngineScopeProvider scope={{ instanceId: "i" } as unknown as EngineScope}>
          <AlertDialog>
            <CommandConflictsForm moduleName="Spotify" conflicts={[conflict]} onDecide={onDecide} />
          </AlertDialog>
        </EngineScopeProvider>
      </EngineGatewayProvider>
    );
  });
  if (form === undefined) {
    throw new Error("the form did not render");
  }
  return form;
}

const text = (form: ReactTestRenderer) => JSON.stringify(form.toJSON());

describe("CommandConflictsForm", () => {
  test("continues only once answered, and warns what replacing deletes", () => {
    const sent: ModuleCommandDecision[][] = [];
    const form = render((decisions) => sent.push(decisions));
    expect(form.root.findByType(Button).props.disabled).toBe(true);
    expect(text(form)).toContain("Everyone in chat");
    expect(form.root.findAllByProps({ role: "alert" })).toHaveLength(0);

    act(() => form.root.findByType(RadioGroup).props.onValueChange("overwrite"));
    const warning = form.root.findByProps({ role: "alert" }).props.children.flat().join("");
    expect(warning).toContain("If you uninstall Spotify later, !song");

    act(() => form.root.findByType(Button).props.onClick());
    expect(sent).toEqual([[{ manifestId: "sr", commandId: "c-1", action: "overwrite" }]]);
  });
});
