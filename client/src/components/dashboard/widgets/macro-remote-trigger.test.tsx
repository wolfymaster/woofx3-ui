import { afterAll, expect, mock, test } from "bun:test";
import type { Id } from "@convex/_generated/dataModel";
import { renderToStaticMarkup } from "react-dom/server";
import type { Macro, MacroId } from "@/engine/types";

// bun's mock.module is process-wide, so the real hooks are put back in afterAll.
const real = { ...(await import("convex/react")) };
const link = { macroId: "one", allowGet: false, createdAt: 0, useCount: 0, needsConfirmation: false };
// stylegate:ignore ANY-LAY-005 reason="the mocked query answers with what each test sets"
let links: (typeof link)[] = [];
const unused = () => async () => undefined;
mock.module("convex/react", () => ({
  ...real,
  useQuery: () => ({ canManage: true, triggers: links }),
  useAction: unused,
  useMutation: unused,
}));
afterAll(() => {
  mock.module("convex/react", () => real);
});
const { MacroRemoteTrigger } = await import("./macro-remote-trigger");

const message: Macro = { id: "one" as MacroId, label: "Hi", type: "send-message", config: { message: "hi" } };

function show(hasNewAlerts: boolean, withLink: boolean) {
  links = withLink ? [link] : [];
  return renderToStaticMarkup(
    <MacroRemoteTrigger instanceId={"mine" as Id<"instances">} macro={message} hasNewAlerts={hasNewAlerts} />
  );
}

const SWITCH = "switch-macro-remote-trigger";

test("a message button is offered a link only with the new alert screens", () => {
  expect(show(true, false)).toContain(SWITCH);
  expect(show(false, false)).not.toContain(SWITCH);
});

test("a message button's link can be turned off without the new alert screens", () => {
  expect(show(false, true)).toContain(SWITCH);
});
