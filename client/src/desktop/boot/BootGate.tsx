import type { ReactNode } from "react";
import type { LocalEngineSession } from "@/desktop/host";
import { type BootScreen, bootScreen, type ReadySession } from "./boot-screen";
import { ChangingPortScreen } from "./ChangingPortScreen";
import { ConfirmPortChangeScreen } from "./ConfirmPortChangeScreen";
import { DegradedBanner } from "./DegradedBanner";
import { FailedScreen } from "./FailedScreen";
import { NewUrlsScreen } from "./NewUrlsScreen";
import { PortConflictScreen } from "./PortConflictScreen";
import { ProgressScreen } from "./ProgressScreen";
import { StoppingScreen } from "./StoppingScreen";
import { useBootCommand } from "./use-boot-command";
import { useBootView } from "./use-boot-view";

type Send = ReturnType<typeof useBootCommand>;

/** The component for one boot screen. `app` renders the running app for a ready session. */
export function renderBootScreen(screen: BootScreen, send: Send, app: (session: ReadySession) => ReactNode): ReactNode {
  switch (screen.screen) {
    case "progress":
      return <ProgressScreen services={screen.services} problem={screen.problem} />;
    case "portConflict":
      return (
        <PortConflictScreen
          diagnosis={screen.diagnosis}
          notice={screen.notice}
          checking={screen.checking}
          send={send}
        />
      );
    case "confirmPortChange":
      return <ConfirmPortChangeScreen diagnosis={screen.diagnosis} send={send} />;
    case "changingPort":
      return <ChangingPortScreen />;
    case "newUrls":
      return (
        <NewUrlsScreen
          portChange={screen.portChange}
          session={screen.session}
          engineReady={screen.engineReady}
          send={send}
        />
      );
    case "failed":
      return <FailedScreen failure={screen.failure} send={send} />;
    case "app":
      return (
        <>
          {app(screen.session)}
          {screen.downServices.length > 0 && <DegradedBanner downServices={screen.downServices} send={send} />}
        </>
      );
    case "stopping":
      return <StoppingScreen stopped={false} />;
    case "stopped":
      return <StoppingScreen stopped />;
    default: {
      const unhandled: never = screen;
      throw new Error(`No component for the boot screen ${JSON.stringify(unhandled)}`);
    }
  }
}

/**
 * Shows the local engine's boot until it is ready or degraded and the host has registered with it, then the app
 * `children` renders for that session.
 */
export function BootGate({
  session,
  children,
}: {
  session: LocalEngineSession | undefined;
  children: (session: ReadySession) => ReactNode;
}) {
  const view = useBootView();
  const send = useBootCommand();
  return renderBootScreen(bootScreen(view, session), send, children);
}
