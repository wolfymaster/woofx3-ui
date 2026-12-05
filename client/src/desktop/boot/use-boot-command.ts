import { useCallback } from "react";
import { sendBootCommand, type UserCommand } from "@/desktop/host";
import { useLogger } from "@/lib/logger-context";

/**
 * Sends the person's choice to the engine's boot. The boot screen follows from the boot's next view, so a send
 * that fails is only logged: the screen stays as it is, and the person can choose again.
 */
export function useBootCommand(): (command: UserCommand) => void {
  const logger = useLogger();
  return useCallback(
    (command: UserCommand) => {
      sendBootCommand(command).catch((err: unknown) => {
        logger.error("Couldn't send a choice to the engine's boot", { command, error: err });
      });
    },
    [logger]
  );
}
