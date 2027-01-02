import { describe, expect, test } from "bun:test";
import {
  applyMacroVariables,
  chatCommandParts,
  extractMacroVariables,
  hasMacroVariables,
  httpRequestProblem,
  isHexColor,
  MACRO_COLOR_PRESETS,
  type MacroActionStep,
  type MacroConfig,
  macroButtonLabel,
  macroStepFromNode,
  macroStepNode,
  typedMacroLabel,
} from "./macro-pad";

// The workflow engine's own dollar-brace syntax, written out literally because
// surviving macro-variable handling untouched is exactly what is under test.
// biome-ignore lint/suspicious/noTemplateCurlyInString: a literal engine expression, not a mis-typed template string
const ENGINE_EXPRESSION = "${trigger.data.userName}";

describe("extractMacroVariables", () => {
  test("finds a variable in a chat command", () => {
    expect(extractMacroVariables({ command: "!so {{channel}}" })).toEqual(["channel"]);
  });

  test("tolerates padding inside the braces", () => {
    expect(extractMacroVariables({ command: "!so {{ channel }}" })).toEqual(["channel"]);
  });

  test("returns names in first-appearance order across fields", () => {
    const config: MacroConfig = {
      url: "https://example.com/{{target}}",
      body: '{"who":"{{name}}","again":"{{target}}"}',
    };
    expect(extractMacroVariables(config)).toEqual(["target", "name"]);
  });

  test("deduplicates a name used more than once", () => {
    expect(extractMacroVariables({ command: "{{user}} and {{user}}" })).toEqual(["user"]);
  });

  test("scans header values", () => {
    expect(extractMacroVariables({ headers: { Authorization: "Bearer {{token}}" } })).toEqual(["token"]);
  });

  test("ignores the workflow engine's dollar-brace syntax", () => {
    expect(extractMacroVariables({ command: `!hi ${ENGINE_EXPRESSION}` })).toEqual([]);
  });

  test("ignores the shared resolver's single-brace syntax", () => {
    expect(extractMacroVariables({ command: "!hi {userName}" })).toEqual([]);
  });

  test("ignores a name with characters outside the allowed set", () => {
    expect(extractMacroVariables({ command: "{{not-allowed}} {{$nope}}" })).toEqual([]);
  });

  test("does not scan picker-backed fields", () => {
    expect(extractMacroVariables({ workflowId: "{{wf}}", method: "GET" })).toEqual([]);
  });

  test("returns nothing for a macro with no variables", () => {
    expect(extractMacroVariables({ command: "!lurk" })).toEqual([]);
  });
});

describe("isHexColor", () => {
  test("accepts six-digit hex in either case", () => {
    expect(isHexColor("#3b82f6")).toBe(true);
    expect(isHexColor("#3B82F6")).toBe(true);
  });

  test("rejects the three-digit shorthand, which the alpha suffix would break", () => {
    expect(isHexColor("#abc")).toBe(false);
  });

  test("rejects a value with an alpha pair already applied", () => {
    expect(isHexColor("#3b82f620")).toBe(false);
  });

  test("rejects named colors and other css color syntax", () => {
    expect(isHexColor("red")).toBe(false);
    expect(isHexColor("rgb(1,2,3)")).toBe(false);
    expect(isHexColor("transparent")).toBe(false);
  });

  test("rejects a missing hash and non-hex characters", () => {
    expect(isHexColor("3b82f6")).toBe(false);
    expect(isHexColor("#gggggg")).toBe(false);
  });

  test("rejects undefined and empty", () => {
    expect(isHexColor(undefined)).toBe(false);
    expect(isHexColor("")).toBe(false);
  });

  test("every shipped preset is a valid stored value", () => {
    for (const preset of MACRO_COLOR_PRESETS) {
      expect(isHexColor(preset.value)).toBe(true);
    }
  });
});

describe("action settings variables", () => {
  test("finds variables in nested settings, after the free-text fields", () => {
    const config: MacroConfig = {
      message: "{{first}}",
      actionStep: { action: "print", parameters: { list: ["{{second}}"], nested: { deep: "{{third}} {{first}}" } } },
    };
    expect(extractMacroVariables(config)).toEqual(["first", "second", "third"]);
  });
});

describe("hasMacroVariables", () => {
  test("is true only when a variable is present", () => {
    expect(hasMacroVariables({ command: "!so {{channel}}" })).toBe(true);
    expect(hasMacroVariables({ command: "!lurk" })).toBe(false);
  });
});

describe("applyMacroVariables", () => {
  test("substitutes into a chat command", () => {
    const result = applyMacroVariables({ command: "!so {{channel}}" }, { channel: "wolfymaster" });
    expect(result.command).toBe("!so wolfymaster");
  });

  test("substitutes every occurrence of a repeated name", () => {
    const result = applyMacroVariables({ command: "{{user}} vs {{user}}" }, { user: "ana" });
    expect(result.command).toBe("ana vs ana");
  });

  test("substitutes into url, body and headers", () => {
    const config: MacroConfig = {
      url: "https://example.com/{{target}}",
      body: '{"who":"{{name}}"}',
      headers: { Authorization: "Bearer {{token}}" },
    };
    const result = applyMacroVariables(config, { target: "abc", name: "ana", token: "t0ken" });
    expect(result.url).toBe("https://example.com/abc");
    expect(result.body).toBe('{"who":"ana"}');
    expect(result.headers).toEqual({ Authorization: "Bearer t0ken" });
  });

  test("leaves the literal token when a value is missing, so the mistake stays visible", () => {
    const result = applyMacroVariables({ command: "!so {{channel}}" }, {});
    expect(result.command).toBe("!so {{channel}}");
  });

  test("leaves engine expressions untouched", () => {
    const result = applyMacroVariables({ command: `${ENGINE_EXPRESSION} {{extra}}` }, { extra: "x" });
    expect(result.command).toBe(`${ENGINE_EXPRESSION} x`);
  });

  test("does not mutate the input config", () => {
    const config: MacroConfig = { command: "!so {{channel}}", headers: { A: "{{v}}" } };
    applyMacroVariables(config, { channel: "x", v: "y" });
    expect(config.command).toBe("!so {{channel}}");
    expect(config.headers).toEqual({ A: "{{v}}" });
  });

  test("substitutes into an action's settings without touching its handler or non-text values", () => {
    const config: MacroConfig = {
      actionStep: { action: "function", function: "{{fn}}", parameters: { text: "hi {{name}}", count: 2 } },
    };
    const result = applyMacroVariables(config, { name: "ana", fn: "x" });
    expect(result.actionStep).toEqual({
      action: "function",
      function: "{{fn}}",
      parameters: { text: "hi ana", count: 2 },
    });
    expect(config.actionStep?.parameters).toEqual({ text: "hi {{name}}", count: 2 });
  });

  test("passes picker-backed fields through unchanged", () => {
    const result = applyMacroVariables({ workflowId: "wf-1", method: "POST" }, { anything: "x" });
    expect(result.workflowId).toBe("wf-1");
    expect(result.method).toBe("POST");
  });
});

describe("chatCommandParts", () => {
  test("reads the command word and its text from separate fields", () => {
    expect(chatCommandParts({ command: "so", commandText: " wolfymaster " })).toEqual({
      command: "so",
      text: "wolfymaster",
    });
  });

  test("splits a typed line at the first whitespace", () => {
    expect(chatCommandParts({ command: "!sr life is a highway" })).toEqual({
      command: "sr",
      text: "life is a highway",
    });
  });

  test("treats a lone typed word as a command with no text", () => {
    expect(chatCommandParts({ command: "!lurk" })).toEqual({ command: "lurk", text: "" });
  });
});

describe("send-message and command text variables", () => {
  test("finds variables in a chat message and in command text", () => {
    expect(extractMacroVariables({ message: "hi {{who}}", commandText: "{{channel}}" })).toEqual(["who", "channel"]);
  });

  test("fills them in", () => {
    const resolved = applyMacroVariables({ message: "hi {{who}}", commandText: "{{who}}" }, { who: "chat" });
    expect(resolved.message).toBe("hi chat");
    expect(resolved.commandText).toBe("chat");
  });
});

describe("macroStepNode", () => {
  test("round trips a button's action through the step editors' shape", () => {
    const step: MacroActionStep = {
      action: "function",
      function: "woofx3:function:counter.increment",
      ref: "woofx3:action:counter.increment",
      parameters: { target: "woofx3:counter:hype", amount: 2 },
    };
    expect(macroStepFromNode(macroStepNode(step))).toEqual(step);
  });

  test("keeps an action without a function or ref as it is stored", () => {
    const step: MacroActionStep = { action: "alert", parameters: {} };
    expect(macroStepFromNode(macroStepNode(step))).toEqual(step);
    expect(macroStepNode({ action: "alert" }).parameters).toEqual({});
  });
});

describe("macroButtonLabel", () => {
  test("is the step's sentence until a label is typed", () => {
    expect(macroButtonLabel(null, "Add to Hype counter")).toBe("Add to Hype counter");
    expect(macroButtonLabel("", "Add to Hype counter")).toBe("Add to Hype counter");
    expect(macroButtonLabel("  Hype!  ", "Add to Hype counter")).toBe("Hype!");
  });

  test("is the typed label for a button with no sentence", () => {
    expect(macroButtonLabel("Say hi", "")).toBe("Say hi");
    expect(macroButtonLabel(null, "")).toBe("");
  });
});

describe("typedMacroLabel", () => {
  test("follows the sentence when the stored label is the sentence", () => {
    expect(typedMacroLabel("Add to Hype counter", "Add to Hype counter")).toBeNull();
  });

  test("keeps a label of the streamer's own", () => {
    expect(typedMacroLabel("Hype!", "Add to Hype counter")).toBe("Hype!");
    expect(typedMacroLabel("Hype!", "")).toBe("Hype!");
  });
});

describe("httpRequestProblem", () => {
  const ok = { url: "https://example.com", method: "POST", headers: "", body: "" } as const;
  test.each([
    ["nothing but a URL", {}, null],
    ["a URL to be asked for", { url: "{{where}}/go" }, null],
    ["a local address", { url: "http://192.168.1.4:8080" }, null],
    ["another scheme", { url: "file:///etc" }, "URL"],
    ["named headers", { headers: '{"X-A": "{{who}}"}' }, null],
    ["half-typed headers", { headers: '{"X-A": ' }, "Headers"],
    ["a header that isn't text", { headers: '{"X-A": 3}' }, "Headers"],
    ["headers that are a list", { headers: '["X-A"]' }, "Headers"],
    ["a body with a number to be asked for", { body: '{"volume": {{volume}}}' }, null],
    ["a half-typed body", { body: '{"volume": ' }, "body"],
    ["a body on a GET", { method: "GET", body: "{}" }, "GET"],
  ] as const)("%s", (_name, typed, expected) => {
    const problem = httpRequestProblem({ ...ok, ...typed });
    expected === null ? expect(problem).toBeNull() : expect(problem).toContain(expected);
  });
});
