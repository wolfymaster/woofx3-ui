import type { WorkflowCatalogTrigger } from "@/engine/types";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { joinWith } from "@/lib/builder/event-settings";
import { ownStart, withStart } from "@/lib/builder-start";
import { splitCommandInput } from "@/lib/command-input";
import { argumentNames, commandActionVariables } from "@/lib/command-variables";

const DATA_REF = /^\$\{trigger\.data\.(.+)\}$/;

/**
 * The catalog with one command described as what starts it, so the builder can say it in a
 * sentence and offer what was typed to the steps. It comes before the installed ones, which cover
 * every command at once, and is in none of the lists to pick from.
 *
 * `event` is the one the command's steps hold; `input` is the command as its field holds it.
 */
export function withCommandStart(catalog: BuilderCatalog, event: string, input: string): BuilderCatalog {
  return withStart(catalog, commandStart(event, input));
}

function commandStart(event: string, input: string): WorkflowCatalogTrigger {
  const { command, argumentPattern } = splitCommandInput(input);
  const inputs = argumentNames(argumentPattern);
  const typed = command === "" ? "a command" : `!${command}`;
  return ownStart({
    event,
    name: "Chat command",
    sentence: `someone types ${joinWith("and", [typed, ...inputs])}`,
    emits: commandActionVariables(argumentPattern).map(({ value, label, type, description }) => {
      const path = DATA_REF.exec(value)?.[1];
      if (path === undefined) {
        throw new Error(`"${value}" is not something a command says`);
      }
      return { path, type, label: inputs.includes(label) ? label : label.toLowerCase(), description };
    }),
    icon: "MessageSquare",
  });
}
