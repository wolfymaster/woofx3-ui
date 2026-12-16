import type { DebugLogFile, DebugLogLine, DebugProbe, DebugServiceStatus, DebugSnapshot } from "./host";

/** Service statuses that mean the service is not doing its job. */
const PROBLEM_STATUSES: ReadonlySet<DebugServiceStatus> = new Set<DebugServiceStatus>([
  "unhealthy",
  "stopped",
  "skipped",
]);

/** Log levels that count as errors for the errors-only view. */
const ERROR_LEVELS: ReadonlySet<string> = new Set(["error", "fatal", "panic", "critical"]);

const RAW_ERROR_WORDS = /\b(error|panic|fatal|failed|exception)\b/i;

export function isProblemStatus(status: DebugServiceStatus): boolean {
  return PROBLEM_STATUSES.has(status);
}

/** Whether a log line is an error: by its level, or for unstructured text, by what it says. */
export function isErrorLine(line: DebugLogLine): boolean {
  if (line.level !== null) {
    return ERROR_LEVELS.has(line.level);
  }
  return RAW_ERROR_WORDS.test(line.message);
}

export function visibleLines(file: DebugLogFile, errorsOnly: boolean): DebugLogLine[] {
  return errorsOnly ? file.lines.filter(isErrorLine) : file.lines;
}

export function errorCount(file: DebugLogFile): number {
  return file.lines.filter(isErrorLine).length;
}

export type Tone = "ok" | "bad" | "neutral";

export interface ProbeView {
  tone: Tone;
  headline: string;
  rows: Array<[label: string, value: string]>;
}

const yesNo = (value: boolean): string => (value ? "yes" : "no");

/** What the engine's /ready answer says, as rows a developer can read at a glance. */
export function probeView(probe: DebugProbe): ProbeView {
  switch (probe.kind) {
    case "notLocal":
      return { tone: "neutral", headline: "Not asked: this app runs no local engine.", rows: [] };
    case "failed":
      return { tone: "bad", headline: probe.reason, rows: [["url", probe.url]] };
    case "answered": {
      const rows: Array<[string, string]> = [
        ["url", probe.url],
        ["http status", String(probe.httpStatus)],
      ];
      const ready = probe.ready;
      if (!ready) {
        rows.push(["body", probe.body ?? "(empty)"]);
        return { tone: "bad", headline: `HTTP ${probe.httpStatus}, but not a readiness report`, rows };
      }
      rows.push(
        ["engine version", ready.version ?? "unknown"],
        ["migrations applied", ready.migrationsApplied ?? "none"],
        ["migrations latest", ready.migrationsLatest ?? "unknown"],
        ["migrations pending", ready.migrationsPending === null ? "unknown" : String(ready.migrationsPending)],
        ["db-proxy reachable", yesNo(ready.dbProxy)],
        ["barkloader heartbeat", yesNo(ready.barkloader)]
      );
      return {
        tone: ready.ready ? "ok" : "bad",
        headline: ready.ready ? "Ready" : "Answered, but not ready",
        rows,
      };
    }
  }
}

export function formatTimestamp(epochMs: number): string {
  return new Date(epochMs).toISOString();
}

function lineText(line: DebugLogLine): string {
  const parts = [line.time ?? "", (line.level ?? "").toUpperCase(), line.message];
  const text = parts.filter((part) => part !== "").join(" ");
  return line.fields ? `${text} ${line.fields}` : text;
}

/** Everything in the snapshot as plain text, for pasting into a bug report. */
export function formatReport(snapshot: DebugSnapshot): string {
  const out: string[] = [];
  const section = (title: string): void => {
    out.push("", `== ${title} ==`);
  };
  out.push(`woofx3 debug report, ${formatTimestamp(snapshot.takenAtMs)}`);

  section("App");
  const { app } = snapshot;
  out.push(
    `product: ${app.product}`,
    `version: ${app.version}`,
    `platform: ${app.os} ${app.arch}`,
    `mode: ${app.mode} (${app.modeChosen ? "chosen" : "build default"})`
  );

  section("Engine");
  if (snapshot.engine === null) {
    out.push("none: this app runs no local engine");
  } else {
    const engine = snapshot.engine;
    out.push(`phase: ${engine.phase}`);
    if (engine.attempt !== null) {
      out.push(`restarts since last stable run: ${engine.attempt}`);
    }
    if (engine.detail !== null) {
      out.push(`detail: ${engine.detail}`);
    }
    if (engine.killFailure !== null) {
      out.push(`could not stop its processes: ${engine.killFailure}`);
    }
    out.push(
      engine.services.length === 0
        ? "services: none reported yet"
        : `services:\n${engine.services.map((service) => `  ${service.name}: ${service.status}`).join("\n")}`
    );
  }

  section("Readiness (/ready)");
  const probe = probeView(snapshot.probe);
  out.push(probe.headline, ...probe.rows.map(([label, value]) => `${label}: ${value}`));

  section("Window session");
  out.push(`${snapshot.session.kind}${snapshot.session.detail === null ? "" : `: ${snapshot.session.detail}`}`);

  section("Paths");
  if (snapshot.paths === null) {
    out.push("none: this app runs no local engine");
  } else {
    out.push(
      `data: ${snapshot.paths.dataDir}`,
      `logs: ${snapshot.paths.logsDir}`,
      `api: ${snapshot.paths.apiUrl}`,
      `port: ${snapshot.paths.apiPort}`
    );
  }

  section("Logs");
  if (snapshot.logsProblem !== null) {
    out.push(snapshot.logsProblem);
  }
  for (const file of snapshot.logs) {
    out.push("", `-- ${file.service} (${file.file})${file.earlierOmitted ? ", earlier lines omitted" : ""}`);
    if (file.problem !== null) {
      out.push(file.problem);
    }
    out.push(...file.lines.map(lineText));
  }
  return out.join("\n");
}
