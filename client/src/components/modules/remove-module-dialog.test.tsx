import { describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { AlertDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { EngineGatewayProvider } from "@/engine/context";
import type { EngineGateway } from "@/engine/gateway";
import { EngineScopeProvider } from "@/engine/scope";
import type { EngineScope, ModuleRemovalAnswers, ModuleRemovalPlan } from "@/engine/types";
import { RemovalForm } from "./remove-module-dialog";

// Radix's toggle group and checkbox read the DOM, which the test renderer lacks.
mock.module("@/components/ui/toggle-group", () => ({
  ToggleGroup: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ToggleGroupItem: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
mock.module("@/components/ui/checkbox", () => ({ Checkbox: () => <input type="checkbox" /> }));

const { Checkbox } = await import("@/components/ui/checkbox");

const gateway = {
  modules: { useInstalled: () => [{ moduleKey: "party:1.0.0:abc1234", name: "Party Pack" }] },
} as unknown as EngineGateway;

const plan: ModuleRemovalPlan = {
  items: [
    {
      type: "workflow",
      id: "w1",
      name: "Raid welcome",
      fromModule: false,
      usesTrigger: false,
      moduleSteps: 2,
      totalSteps: 5,
      moduleWidgets: 0,
      canKeepWithoutSteps: true,
    },
  ],
  untouched: 3,
  overlays: [{ id: "s1", name: "Starting soon" }],
  instances: [{ kind: "counter", name: "Supporter totals" }],
  hasSavedValues: false,
  usedByModules: [],
};

function render(shown: ModuleRemovalPlan, onRemove: (answers: ModuleRemovalAnswers) => void): ReactTestRenderer {
  let form: ReactTestRenderer | undefined;
  act(() => {
    form = create(
      <EngineGatewayProvider gateway={gateway}>
        <EngineScopeProvider scope={{ instanceId: "i" } as unknown as EngineScope}>
          <AlertDialog>
            <RemovalForm moduleName="Hype Board" plan={shown} onRemove={onRemove} />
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

describe("RemovalForm", () => {
  test("sends the picks, keeping the last one when it is pressed again", () => {
    const sent: ModuleRemovalAnswers[] = [];
    const form = render(plan, (answers) => sent.push(answers));
    expect(form.root.findByType(ToggleGroup).props.value).toBe("keep_without_steps");
    const choose = (action: string) => act(() => form.root.findByType(ToggleGroup).props.onValueChange(action));
    choose("remove");
    choose("");
    act(() => form.root.findByType(Checkbox).props.onCheckedChange(true));
    act(() => form.root.findByType(Button).props.onClick());
    expect(sent).toEqual([{ decisions: [{ type: "workflow", id: "w1", action: "remove" }], deleteSavedData: true }]);
  });

  test("a module another one needs has nothing to answer", () => {
    const form = render({ ...plan, usedByModules: ["party"] }, () => undefined);
    expect(JSON.stringify(form.toJSON())).toContain("Party Pack");
    expect(form.root.findAllByType(ToggleGroup)).toHaveLength(0);
    expect(form.root.findAllByType(Button)).toHaveLength(0);
  });
});
