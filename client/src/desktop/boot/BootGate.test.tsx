import { describe, expect, test } from "bun:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { PortDiagnosis, UserCommand } from "@/desktop/host";
import { renderBootScreen } from "./BootGate";
import type { BootScreen } from "./boot-screen";

const DIAGNOSIS: PortDiagnosis = {
  service: "sceneManager",
  port: 8080,
  error: "address already in use",
  errorCode: 98,
  source: "persisted",
  key: null,
  process: null,
  reserved: true,
  changePortOffered: true,
};

function render(screen: BootScreen): { tree: ReactTestRenderer; sent: UserCommand[] } {
  const sent: UserCommand[] = [];
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <>
        {renderBootScreen(
          screen,
          (command) => sent.push(command),
          () => (
            <p>the app</p>
          )
        )}
      </>
    );
  });
  return { tree, sent };
}

function text(tree: ReactTestRenderer): string {
  return JSON.stringify(tree.toJSON());
}

function press(tree: ReactTestRenderer, label: string) {
  const button = tree.root.find(
    (node) => node.type === "button" && JSON.stringify(node.props.children).includes(label)
  );
  act(() => {
    button.props.onClick();
  });
}

describe("renderBootScreen", () => {
  test("the conflict screen says what breaks, who holds the port, and offers the ways out", () => {
    const { tree, sent } = render({ screen: "portConflict", diagnosis: DIAGNOSIS, notice: null, checking: false });
    const shown = text(tree);
    expect(shown).toContain("Port 8080 is already in use");
    expect(shown).toContain("Your alerts and overlays in OBS will not work until this is fixed.");
    expect(shown).toContain("Reserved by Windows (Hyper-V, WSL or Docker)");
    expect(shown).toContain("address already in use");
    press(tree, "Retry");
    press(tree, "Use a different port");
    expect(sent).toEqual(["retry", "changePort"]);
  });

  test("the confirm step warns about OBS and goes either way", () => {
    const { tree, sent } = render({ screen: "confirmPortChange", diagnosis: DIAGNOSIS });
    expect(text(tree)).toContain("Every browser source you already added to OBS will stop working");
    press(tree, "Continue");
    press(tree, "Go back");
    expect(sent).toEqual(["confirmChange", "back"]);
  });

  test("a failure offers a retry and diagnostics", () => {
    const { tree, sent } = render({ screen: "failed", failure: { kind: "startupTimedOut" } });
    press(tree, "Retry");
    press(tree, "Open diagnostics");
    expect(sent).toEqual(["retry", "openDiagnostics"]);
  });

  test("a degraded boot opens the app under a banner naming the service", () => {
    const session = { kind: "ready", apiUrl: "http://x", clientId: "c", clientSecret: "s" } as const;
    const { tree } = render({ screen: "app", session, downServices: ["connectors"] });
    const shown = text(tree);
    expect(shown).toContain("the app");
    expect(shown).toContain("Chat connections is not running");
  });

  test("a healthy boot opens the app alone", () => {
    const session = { kind: "ready", apiUrl: "http://x", clientId: "c", clientSecret: "s" } as const;
    const { tree } = render({ screen: "app", session, downServices: [] });
    expect(tree.toJSON()).toEqual({ type: "p", props: {}, children: ["the app"] });
  });
});
