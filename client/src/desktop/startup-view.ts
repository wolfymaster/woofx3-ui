import type { LocalEngineSession, StartupStage, StepState } from "./host";

/**
 * How long a start may take before the screen says so. An update migrates the
 * engine's data first, which is the slowest start a person sees.
 */
export const SLOW_STARTUP_MS = 45_000;

/** What each step of the start is called to the person watching it. */
const STEP_LABELS: Record<StartupStage, string> = {
  data: "Preparing your data",
  features: "Starting alerts, scenes and chat tools",
  dashboard: "Opening your dashboard",
};

const STAGE_ORDER: readonly StartupStage[] = ["data", "features", "dashboard"];

export interface StepView {
  stage: StartupStage;
  label: string;
  state: StepState;
}

export interface StartupView {
  title: string;
  /** Plain words about what is happening or what to do. */
  message?: string;
  steps: StepView[];
  busy: boolean;
  /** The engine's own account of the problem, for the person to pass to support. */
  detail?: string;
}

const TROUBLE_ADVICE =
  "If this keeps happening, close woofx3 and open it again. If it still does not start, contact support and include the details below.";

/** The steps as the host sent them, or all waiting before it has said anything. */
function stepsOf(session: LocalEngineSession | undefined): StepView[] {
  const reported = session?.kind === "starting" ? session.progress.steps : [];
  return STAGE_ORDER.map((stage) => ({
    stage,
    label: STEP_LABELS[stage],
    state: reported.find((step) => step.stage === stage)?.state ?? "waiting",
  }));
}

/** What the startup screen shows for where the engine stands, after `waitedMs` of waiting. */
export function startupView(session: LocalEngineSession | undefined, waitedMs: number): StartupView {
  switch (session?.kind) {
    case undefined:
      return { title: "Starting woofx3…", steps: stepsOf(session), busy: true };
    case "starting": {
      const trouble = session.progress.trouble;
      if (trouble) {
        return {
          title: "woofx3 ran into a problem and is trying again",
          message: `Attempt ${trouble.attempt + 1}. ${TROUBLE_ADVICE}`,
          steps: stepsOf(session),
          busy: true,
          detail: trouble.detail ?? undefined,
        };
      }
      const slow = waitedMs >= SLOW_STARTUP_MS;
      return {
        title: "Starting woofx3…",
        message: slow ? "This is taking longer than usual. After an update it can take a minute or two." : undefined,
        steps: stepsOf(session),
        busy: true,
      };
    }
    case "failed":
      return {
        title: "woofx3 started, but the dashboard could not connect to it",
        message: `Trying again. ${TROUBLE_ADVICE}`,
        steps: stepsOf(undefined),
        busy: true,
        detail: session.reason,
      };
    case "stopped":
      return {
        title: "woofx3 stopped",
        message:
          "It could not finish starting and will not try again on its own. Close woofx3 and open it again. If it keeps stopping, contact support and include the details below.",
        steps: [],
        busy: false,
        detail: session.reason,
      };
    case "notLocal":
      return { title: "woofx3 is not running on this computer", steps: [], busy: false };
    case "ready":
      return { title: "", steps: [], busy: false };
  }
}
