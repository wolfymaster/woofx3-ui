import type {
  BootFailure,
  BootServiceView,
  BootView,
  ConflictNotice,
  LocalEngineSession,
  PortChange,
  PortConflict,
  PortDiagnosis,
} from "@/desktop/host";

export type ReadySession = Extract<LocalEngineSession, { kind: "ready" }>;

/**
 * What the window shows while the local engine boots, and the app once it may open. One screen per boot state;
 * the app opens only once the boot is ready or degraded and the host has registered with the engine.
 */
export type BootScreen =
  /** `problem` says, in plain words, why the start is not moving, when it is not. */
  | { screen: "progress"; services: BootServiceView[]; problem: string | null }
  /** The engine holds the boot on a port. `checking` while the engine looks at the port again. */
  | { screen: "portConflict"; diagnosis: PortDiagnosis | null; notice: ConflictNotice | null; checking: boolean }
  | { screen: "confirmPortChange"; diagnosis: PortDiagnosis | null }
  | { screen: "changingPort" }
  /**
   * The browser source port moved. `session` is set once the engine's api answers, which it does only after the
   * engine finished booting (`engineReady`).
   */
  | { screen: "newUrls"; portChange: PortChange | null; session: ReadySession | null; engineReady: boolean }
  | { screen: "failed"; failure: BootFailure | null }
  /** `downServices` names the optional services that are down; empty when every service is up. */
  | { screen: "app"; session: ReadySession; downServices: string[] }
  | { screen: "stopping" }
  | { screen: "stopped" };

const STOPPED_ADVICE = "Close woofx3 and open it again. If it keeps stopping, contact support.";

function readySession(session: LocalEngineSession | undefined): ReadySession | null {
  return session?.kind === "ready" ? session : null;
}

/** The engine finished booting, so the app opens once the host has registered with it. */
function appOrRegistering(session: LocalEngineSession | undefined, downServices: string[]): BootScreen {
  switch (session?.kind) {
    case "ready":
      return { screen: "app", session, downServices };
    case undefined:
    case "starting":
      return { screen: "progress", services: [], problem: null };
    case "failed":
      return {
        screen: "progress",
        services: [],
        problem: `woofx3 started, but the dashboard could not connect to it yet. It keeps trying. (${session.reason})`,
      };
    case "stopped":
      return { screen: "progress", services: [], problem: `woofx3 stopped. ${STOPPED_ADVICE} (${session.reason})` };
    case "notLocal":
      return { screen: "progress", services: [], problem: "woofx3 is not running on this computer." };
    default: {
      const unhandled: never = session;
      throw new Error(`No boot screen for the session ${JSON.stringify(unhandled)}`);
    }
  }
}

function conflictScreen(view: Extract<BootView, { kind: "portConflict" }>, session: LocalEngineSession | undefined) {
  const step: PortConflict = view.step;
  switch (step) {
    case "deciding":
    case "retrying":
      return {
        screen: "portConflict",
        diagnosis: view.diagnosis,
        notice: view.notice,
        checking: step === "retrying",
      } satisfies BootScreen;
    case "confirmingChange":
      return { screen: "confirmPortChange", diagnosis: view.diagnosis } satisfies BootScreen;
    case "changing":
      return { screen: "changingPort" } satisfies BootScreen;
    case "showingUrls":
      return {
        screen: "newUrls",
        portChange: view.portChange,
        session: view.engineReady ? readySession(session) : null,
        engineReady: view.engineReady,
      } satisfies BootScreen;
    default: {
      const unhandled: never = step;
      throw new Error(`No boot screen for the port conflict step ${JSON.stringify(unhandled)}`);
    }
  }
}

/** The screen for where the boot stands (`undefined` before the host has said) and the host's session. */
export function bootScreen(view: BootView | undefined, session: LocalEngineSession | undefined): BootScreen {
  if (view === undefined) {
    return { screen: "progress", services: [], problem: null };
  }
  switch (view.kind) {
    case "starting":
      return { screen: "progress", services: view.services, problem: null };
    case "portConflict":
      return conflictScreen(view, session);
    case "ready":
      return appOrRegistering(session, []);
    case "degraded":
      return appOrRegistering(session, view.downServices);
    case "failed":
      return { screen: "failed", failure: view.failure };
    case "stopping":
      return { screen: "stopping" };
    case "stopped":
      return { screen: "stopped" };
    default: {
      const unhandled: never = view;
      throw new Error(`No boot screen for the boot view ${JSON.stringify(unhandled)}`);
    }
  }
}

/** Whether the boot can still change on its own, so the window keeps asking the host for it. */
export function bootIsOver(view: BootView | undefined): boolean {
  return view?.kind === "ready" || view?.kind === "stopped";
}
