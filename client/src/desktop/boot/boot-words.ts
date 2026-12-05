import type { BootFailure, BootServiceView, ConflictNotice, PortDiagnosis } from "@/desktop/host";

/**
 * What each engine service is called to the person watching it start. Keys are the service names in the engine's
 * build/config/services.json; a service missing here shows under its own name.
 */
const SERVICE_LABELS: Record<string, string> = {
  "message-bus": "Message bus",
  migrate: "Updating your data",
  "db-proxy": "Database",
  barkloader: "Modules",
  wooflow: "Workflows",
  connectors: "Chat connections",
  sceneManager: "Alerts and overlays",
  api: "Dashboard connection",
  edge: "Web access",
};

/** The service OBS browser sources load alerts and overlays from. Must match services.json. */
export const BROWSER_SOURCE_SERVICE = "sceneManager";

export function serviceLabel(name: string): string {
  return SERVICE_LABELS[name] ?? name;
}

export type ServiceState = "starting" | "healthy" | "failed";

/** A service's state in the three words the progress screen uses. */
export function serviceState(service: BootServiceView): ServiceState {
  if (service.failed) {
    return "failed";
  }
  switch (service.status) {
    case null:
    case "starting":
      return "starting";
    case "healthy":
    case "completed":
      return "healthy";
    case "unhealthy":
    case "stopped":
    case "skipped":
      return "failed";
    default: {
      const unhandled: never = service.status;
      throw new Error(`No state for the service status ${JSON.stringify(unhandled)}`);
    }
  }
}

/** What is holding the port, as far as the engine could tell. */
export function portHolder(diagnosis: PortDiagnosis): string {
  if (diagnosis.process !== null) {
    const { name, pid } = diagnosis.process;
    return pid === null ? name : `${name} (process ${pid})`;
  }
  if (diagnosis.reserved) {
    return "Reserved by Windows (Hyper-V, WSL or Docker)";
  }
  return "Could not tell what is using it";
}

/** Which setting chose the port, or null when the engine did not say. */
export function portSetting(diagnosis: PortDiagnosis): string | null {
  const key = diagnosis.key;
  switch (diagnosis.source) {
    case "env":
      return key === null ? "An environment variable" : `The ${key} environment variable`;
    case "dotenv":
      return key === null ? "The engine's .env file" : `${key} in the engine's .env file`;
    case "file":
      return key === null ? "The engine's .woofx3.json file" : `${key} in the engine's .woofx3.json file`;
    case "persisted":
      return "The browser source port woofx3 saved the first time it ran";
    case "dynamic":
      return "A port woofx3 picked for this start";
    case null:
      return key;
    default: {
      const unhandled: never = diagnosis.source;
      throw new Error(`No wording for the port source ${JSON.stringify(unhandled)}`);
    }
  }
}

/** What the person loses until the conflict is resolved. */
export function conflictConsequence(diagnosis: PortDiagnosis): string {
  if (diagnosis.service === BROWSER_SOURCE_SERVICE) {
    return "Your alerts and overlays in OBS will not work until this is fixed.";
  }
  return "woofx3 cannot finish starting until this is fixed.";
}

/** Concrete ways to free the port, the likeliest first. */
export function resolveSteps(diagnosis: PortDiagnosis): string[] {
  const steps: string[] = [];
  if (diagnosis.process !== null) {
    steps.push(`Close ${diagnosis.process.name}, then press Retry.`);
  } else if (diagnosis.reserved) {
    steps.push("Restart your computer, which usually releases ports Windows has reserved, then press Retry.");
  } else {
    steps.push("Close programs you opened recently that might use this port, then press Retry.");
    steps.push("Restarting your computer frees every port.");
  }
  if (diagnosis.changePortOffered) {
    steps.push("Or use a different port. Your OBS browser sources then need their new addresses.");
  } else if (diagnosis.key !== null && diagnosis.source !== "persisted" && diagnosis.source !== "dynamic") {
    steps.push(`Or change ${diagnosis.key} to a port nothing else uses.`);
  }
  return steps;
}

/** What the conflict screen adds after a step that did not resolve it. */
export function conflictNoticeText(notice: ConflictNotice): string {
  switch (notice) {
    case "freshDiagnosis":
      return "The port is still in use. This is what woofx3 found when it checked again.";
    case "retryTimedOut":
      return "woofx3 did not answer the retry in time. Try again.";
    case "changeTimedOut":
      return "woofx3 did not answer the port change in time. Try again.";
    default: {
      const unhandled: never = notice;
      throw new Error(`No wording for the conflict notice ${JSON.stringify(unhandled)}`);
    }
  }
}

export interface FailureText {
  title: string;
  /** Plain words about what happened. */
  message: string;
  /** The engine's own account, for support. */
  detail: string | null;
}

/** Why the boot failed, in plain words. */
export function failureText(failure: BootFailure | null): FailureText {
  if (failure === null) {
    return { title: "woofx3 could not start", message: "Something stopped it before it was ready.", detail: null };
  }
  switch (failure.kind) {
    case "spawnFailed":
      return {
        title: "woofx3 could not start",
        message: "Its engine could not be started on this computer.",
        detail: failure.reason,
      };
    case "serviceFailed": {
      const part = failure.service === null ? "Its engine" : serviceLabel(failure.service);
      const diagnosis = failure.diagnosis;
      if (diagnosis !== null) {
        return {
          title: "woofx3 could not start",
          message: `${part} could not use port ${diagnosis.port} (${portHolder(diagnosis)}).`,
          detail: `${failure.message} (${diagnosis.error})`,
        };
      }
      return { title: "woofx3 could not start", message: `${part} could not start.`, detail: failure.message };
    }
    case "engineExited":
      return {
        title: "woofx3 stopped while starting",
        message: "Its engine stopped before it was ready.",
        detail: failure.reason,
      };
    case "startupTimedOut":
      return {
        title: "woofx3 is taking too long to start",
        message: "Its engine did not finish starting in time.",
        detail: null,
      };
    default: {
      const unhandled: never = failure;
      throw new Error(`No wording for the boot failure ${JSON.stringify(unhandled)}`);
    }
  }
}

/** The banner's sentence naming the optional services that are down. */
export function degradedText(downServices: string[]): string {
  const names = downServices.map(serviceLabel);
  const list = names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const verb = names.length === 1 ? "is" : "are";
  return `${list} ${verb} not running, so parts of woofx3 that need ${names.length === 1 ? "it" : "them"} will not work.`;
}
