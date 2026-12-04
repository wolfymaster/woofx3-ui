import { AlertTriangle, Check, Copy, X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { systemClock } from "@/lib/engine-session/system";
import { cn } from "@/lib/utils";
import {
  errorCount,
  formatReport,
  formatTimestamp,
  isErrorLine,
  isProblemStatus,
  probeView,
  type Tone,
  visibleLines,
} from "./debug-view";
import type { DebugSnapshot } from "./host";
import { useDebugSnapshot } from "./use-debug-snapshot";

/** How long "Copied" stays on the copy button. */
const COPIED_NOTICE_MS = 2000;

const TONE_CLASS: Record<Tone, string> = {
  ok: "text-green-400",
  bad: "text-red-400",
  neutral: "text-muted-foreground",
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-t border-border pt-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-0.5">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-all">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function EngineSection({ snapshot }: { snapshot: DebugSnapshot }) {
  const { engine } = snapshot;
  if (engine === null) {
    return <p className="text-muted-foreground">This app runs no local engine.</p>;
  }
  return (
    <div className="space-y-2">
      <p>
        <span className="text-muted-foreground">phase </span>
        <span className="font-semibold">{engine.phase}</span>
        {engine.attempt !== null && engine.attempt > 0 && (
          <span className="text-amber-400"> (restart {engine.attempt} since the last stable run)</span>
        )}
      </p>
      {engine.detail !== null && <p className="break-words text-amber-300">{engine.detail}</p>}
      {engine.killFailure !== null && (
        <p className="break-words text-red-400">Could not stop its processes: {engine.killFailure}</p>
      )}
      {engine.services.length === 0 ? (
        <p className="text-muted-foreground">No service has reported yet.</p>
      ) : (
        <table className="w-full max-w-md text-left" data-testid="debug-services">
          <tbody>
            {engine.services.map((service) => (
              <tr key={service.name} className={cn(isProblemStatus(service.status) && "text-red-400")}>
                <td className="pr-4">{service.name}</td>
                <td className="flex items-center gap-1">
                  {isProblemStatus(service.status) && <AlertTriangle className="h-3 w-3" aria-hidden />}
                  {service.status}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function LogsSection({ snapshot, errorsOnly }: { snapshot: DebugSnapshot; errorsOnly: boolean }) {
  if (snapshot.logsProblem !== null) {
    return <p className="text-amber-300">{snapshot.logsProblem}</p>;
  }
  if (snapshot.logs.length === 0) {
    return <p className="text-muted-foreground">No log files have been written yet.</p>;
  }
  return (
    <div className="space-y-3">
      {snapshot.logs.map((file) => {
        const lines = visibleLines(file, errorsOnly);
        const errors = errorCount(file);
        return (
          <details key={file.service} open={errors > 0}>
            <summary className="cursor-pointer">
              <span className="font-semibold">{file.service}</span>
              <span className="text-muted-foreground"> {file.file}</span>
              {errors > 0 && <span className="text-red-400"> {errors} error line(s)</span>}
            </summary>
            {file.problem !== null && <p className="text-red-400">{file.problem}</p>}
            {file.earlierOmitted && <p className="text-muted-foreground">Earlier lines are not shown.</p>}
            {lines.length === 0 && file.problem === null && (
              <p className="text-muted-foreground">
                {errorsOnly ? "No error lines in the tail." : "The file is empty."}
              </p>
            )}
            <ul className="space-y-0.5">
              {lines.map((line, index) => (
                // The tail has no ids and never reorders, so the position identifies a line.
                // biome-ignore lint/suspicious/noArrayIndexKey: see above
                <li key={index} className={cn("break-words", isErrorLine(line) && "text-red-400")}>
                  <span className="text-muted-foreground">{line.time ?? ""} </span>
                  {line.level !== null && <span className="uppercase">{line.level} </span>}
                  {line.message}
                  {line.fields !== null && <span className="text-muted-foreground"> {line.fields}</span>}
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}

function Report({ snapshot, errorsOnly }: { snapshot: DebugSnapshot; errorsOnly: boolean }) {
  const probe = probeView(snapshot.probe);
  const { app, paths, session } = snapshot;
  return (
    <div className="space-y-4">
      <Section title="App">
        <Rows
          rows={[
            ["product", app.product],
            ["version", app.version],
            ["platform", `${app.os} ${app.arch}`],
            ["mode", `${app.mode} (${app.modeChosen ? "chosen" : "build default"})`],
          ]}
        />
      </Section>
      <Section title="Engine">
        <EngineSection snapshot={snapshot} />
      </Section>
      <Section title="Readiness (/ready)">
        <p className={cn("font-semibold", TONE_CLASS[probe.tone])}>{probe.headline}</p>
        <Rows rows={probe.rows} />
      </Section>
      <Section title="Window session">
        <p>
          <span className="font-semibold">{session.kind}</span>
          {session.detail !== null && <span className="break-words text-muted-foreground"> {session.detail}</span>}
        </p>
      </Section>
      <Section title="Paths">
        {paths === null ? (
          <p className="text-muted-foreground">This app runs no local engine.</p>
        ) : (
          <Rows
            rows={[
              ["data", paths.dataDir],
              ["logs", paths.logsDir],
              ["api", paths.apiUrl],
              ["port", String(paths.apiPort)],
            ]}
          />
        )}
      </Section>
      <Section title="Recent logs">
        <LogsSection snapshot={snapshot} errorsOnly={errorsOnly} />
      </Section>
    </div>
  );
}

/** Copies `text`, and says so for a moment. */
function useCopy(): { copied: boolean; failure: string | null; copy: (text: string) => void } {
  const [copied, setCopied] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) {
      return;
    }
    return systemClock.schedule(COPIED_NOTICE_MS, () => setCopied(false));
  }, [copied]);
  const copy = useCallback((text: string) => {
    navigator.clipboard.writeText(text).then(
      () => {
        setFailure(null);
        setCopied(true);
      },
      (reason: unknown) => setFailure(reason instanceof Error ? reason.message : String(reason))
    );
  }, []);
  return { copied, failure, copy };
}

/**
 * The developer overlay: everything the host knows about this run of the engine, refreshed while it is open.
 * Written for the person debugging a boot, so it is dense and unworded for a viewer.
 */
export function DebugOverlay({ onClose }: { onClose: () => void }) {
  const read = useDebugSnapshot();
  const [errorsOnly, setErrorsOnly] = useState(false);
  const { copied, failure, copy } = useCopy();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const snapshot = read.status === "read" ? read.snapshot : null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Developer diagnostics"
      className="auth-brand dark fixed inset-0 z-[100] overflow-auto bg-black p-4 font-mono text-xs text-foreground"
      data-testid="debug-overlay"
    >
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-sm font-semibold">Developer diagnostics</h1>
          {snapshot !== null && (
            <span className="text-muted-foreground">updated {formatTimestamp(snapshot.takenAtMs)}</span>
          )}
          <label className="ml-auto flex items-center gap-1.5">
            <input type="checkbox" checked={errorsOnly} onChange={(event) => setErrorsOnly(event.target.checked)} />
            Errors only
          </label>
          <Button
            size="sm"
            variant="outline"
            disabled={snapshot === null}
            onClick={() => snapshot !== null && copy(formatReport(snapshot))}
          >
            {copied ? <Check className="mr-1 h-3 w-3" /> : <Copy className="mr-1 h-3 w-3" />}
            {copied ? "Copied" : "Copy report"}
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close diagnostics">
            <X className="h-4 w-4" />
          </Button>
        </header>
        {failure !== null && <p className="text-red-400">Could not copy to the clipboard: {failure}</p>}
        {read.status === "loading" && <p className="text-muted-foreground">Reading the host…</p>}
        {read.status === "failed" && (
          <p className="break-words text-red-400">The host could not produce a snapshot: {read.error}</p>
        )}
        {read.status === "read" && read.error !== null && (
          <p className="break-words text-amber-300">
            The latest read failed, so this is the previous one: {read.error}
          </p>
        )}
        {snapshot !== null && <Report snapshot={snapshot} errorsOnly={errorsOnly} />}
      </div>
    </div>
  );
}
