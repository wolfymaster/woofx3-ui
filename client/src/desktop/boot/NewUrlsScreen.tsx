import { Check, Copy, Loader2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PortChange, UserCommand } from "@/desktop/host";
import { useCopy } from "@/desktop/use-copy";
import { systemClock } from "@/lib/engine-session/system";
import { useLogger } from "@/lib/logger-context";
import { BootFrame } from "./BootFrame";
import type { ReadySession } from "./boot-screen";
import { type BrowserSource, formatSourceList, loadBrowserSources } from "./browser-sources";

type SourcesRead =
  | { status: "waiting" }
  | { status: "loading" }
  | { status: "read"; sources: BrowserSource[] }
  | { status: "failed"; reason: string };

/** The browser sources, read once the engine's api answers on `session`. */
function useBrowserSources(session: ReadySession | null): SourcesRead {
  const logger = useLogger();
  const [read, setRead] = useState<SourcesRead>({ status: "waiting" });
  useEffect(() => {
    if (session === null) {
      setRead({ status: "waiting" });
      return;
    }
    let stopped = false;
    setRead({ status: "loading" });
    loadBrowserSources(session, systemClock).then(
      (sources) => {
        if (!stopped) {
          setRead({ status: "read", sources });
        }
      },
      (err: unknown) => {
        logger.error("Couldn't list the browser sources after the port changed", { error: err });
        if (!stopped) {
          setRead({ status: "failed", reason: err instanceof Error ? err.message : String(err) });
        }
      }
    );
    return () => {
      stopped = true;
    };
  }, [session, logger]);
  return read;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const { copied, copy } = useCopy();
  return (
    <Button size="sm" variant="outline" onClick={() => copy(text)} aria-label={label}>
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

function SourceList({ sources }: { sources: BrowserSource[] }) {
  const all = useCopy();
  if (sources.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">You have no browser sources yet, so there is nothing to update.</p>
    );
  }
  return (
    <div className="space-y-2">
      <ul aria-label="New browser source addresses" className="space-y-2">
        {sources.map((source) => (
          <li key={source.url} className="flex items-center gap-2 rounded-md border border-border p-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{source.sceneName}</p>
              <p className="truncate font-mono text-xs text-muted-foreground" title={source.url}>
                {source.url}
              </p>
            </div>
            <CopyButton text={source.url} label={`Copy the address for ${source.sceneName}`} />
          </li>
        ))}
      </ul>
      <Button size="sm" variant="secondary" onClick={() => all.copy(formatSourceList(sources))}>
        {all.copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {all.copied ? "Copied" : "Copy all"}
      </Button>
      {all.failure !== null && <p className="text-sm text-red-400">Could not copy: {all.failure}</p>}
    </div>
  );
}

/**
 * The browser source port moved: the addresses OBS must load from now on, ready to copy, and the person's word that
 * OBS is updated, which lets the app open. A list that cannot be read is said plainly and does not hold the app.
 */
export function NewUrlsScreen({
  portChange,
  session,
  engineReady,
  send,
}: {
  portChange: PortChange | null;
  session: ReadySession | null;
  engineReady: boolean;
  send: (command: UserCommand) => void;
}) {
  const titleId = useId();
  const read = useBrowserSources(session);
  const done = read.status === "read" || read.status === "failed";
  return (
    <BootFrame titleId={titleId} testId="boot-new-urls">
      <h1 id={titleId} className="text-lg font-semibold">
        Update your browser sources in OBS
      </h1>
      <p className="text-sm">
        {portChange === null
          ? "woofx3 moved your browser sources to a new port."
          : `woofx3 moved your browser sources from port ${portChange.oldPort} to ${portChange.newPort}.`}{" "}
        OBS still loads the old addresses, so your alerts and overlays stay blank until you paste each new address into
        its browser source.
      </p>
      {(read.status === "waiting" || read.status === "loading") && (
        <output aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {engineReady ? "Reading your browser sources…" : "Waiting for woofx3 to finish starting…"}
        </output>
      )}
      {read.status === "failed" && (
        <p role="alert" className="text-sm text-amber-300">
          woofx3 could not list your browser sources ({read.reason}). Once the app opens, each overlay shows its new
          address on its page.
        </p>
      )}
      {read.status === "read" && <SourceList sources={read.sources} />}
      <div className="flex flex-wrap gap-2 pt-2">
        <Button onClick={() => send("urlsAcknowledged")} disabled={!done} autoFocus={done}>
          I have updated OBS
        </Button>
      </div>
    </BootFrame>
  );
}
