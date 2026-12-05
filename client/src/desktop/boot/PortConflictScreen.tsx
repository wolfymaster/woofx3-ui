import { Loader2 } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import type { ConflictNotice, PortDiagnosis, UserCommand } from "@/desktop/host";
import { BootFrame, usePrimaryFocus } from "./BootFrame";
import {
  conflictConsequence,
  conflictNoticeText,
  portHolder,
  portSetting,
  resolveSteps,
  serviceLabel,
} from "./boot-words";

function Diagnosis({ diagnosis }: { diagnosis: PortDiagnosis }) {
  const setting = portSetting(diagnosis);
  const rows: Array<[string, string]> = [
    ["Port", String(diagnosis.port)],
    ["Needed by", serviceLabel(diagnosis.service)],
    ["In use by", portHolder(diagnosis)],
  ];
  if (setting !== null) {
    rows.push(["Set by", setting]);
  }
  rows.push(["What the system said", diagnosis.error]);
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The engine holds its start on a port something else uses: what is wrong in plain words, who holds the port, and
 * the ways out. `checking` while the engine looks at the port again.
 */
export function PortConflictScreen({
  diagnosis,
  notice,
  checking,
  send,
}: {
  diagnosis: PortDiagnosis | null;
  notice: ConflictNotice | null;
  checking: boolean;
  send: (command: UserCommand) => void;
}) {
  const titleId = useId();
  const retry = usePrimaryFocus<HTMLButtonElement>();
  return (
    <BootFrame titleId={titleId} testId="boot-port-conflict">
      <h1 id={titleId} className="text-lg font-semibold">
        {diagnosis === null ? "A port woofx3 needs is in use" : `Port ${diagnosis.port} is already in use`}
      </h1>
      <p className="text-sm">
        {diagnosis === null ? "woofx3 cannot finish starting until this is fixed." : conflictConsequence(diagnosis)}
      </p>
      {notice !== null && <output className="block text-sm text-amber-300">{conflictNoticeText(notice)}</output>}
      {diagnosis !== null && <Diagnosis diagnosis={diagnosis} />}
      {diagnosis !== null && (
        <section aria-label="How to fix it" className="space-y-1">
          <h2 className="text-sm font-medium">How to fix it</h2>
          <ul className="list-disc pl-5 text-sm space-y-1">
            {resolveSteps(diagnosis).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex flex-wrap gap-2 pt-2">
        <Button ref={retry} onClick={() => send("retry")} disabled={checking}>
          {checking && <Loader2 className="animate-spin" aria-hidden="true" />}
          {checking ? "Checking…" : "Retry"}
        </Button>
        {diagnosis?.changePortOffered === true && (
          <Button variant="secondary" onClick={() => send("changePort")} disabled={checking}>
            Use a different port
          </Button>
        )}
        <Button variant="ghost" onClick={() => send("openDiagnostics")}>
          Open diagnostics
        </Button>
        <Button variant="ghost" onClick={() => send("quit")}>
          Quit woofx3
        </Button>
      </div>
      <output aria-live="polite" className="sr-only">
        {checking ? "Checking the port again" : ""}
      </output>
    </BootFrame>
  );
}
