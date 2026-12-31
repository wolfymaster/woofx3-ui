import { type ReactNode, useState } from "react";
import { Link } from "wouter";
import { StopIcon } from "@/components/builder/stop-line";
import { Switch } from "@/components/ui/switch";
import { useSetWorkflowEnabledRequest } from "@/engine/hooks/use-workflows";
import { useToast } from "@/hooks/use-toast";
import { alertBuilderPath } from "@/lib/alert-editor-route";
import type { AlertRow, Gist } from "@/lib/builder/alert-list";
import type { ListedAlert, UnreadableAlert } from "@/lib/builder/saved-alerts";
import type { Stop } from "@/lib/builder/sentence";
import { cn } from "@/lib/utils";

/** One alert on one line: what starts it, the first things it does, and its switch. All of it opens the alert. */
export function AlertListRow({ row }: { row: AlertRow<ListedAlert> }) {
  const { id, isEnabled } = row.alert;
  return (
    <Row id={id} isEnabled={isEnabled} name={row.sentence}>
      <Link
        href={alertBuilderPath(id)}
        aria-label={row.sentence}
        className="min-w-0 rounded-sm after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        data-testid={`alert-open-${id}`}
      >
        <span className="block font-medium leading-snug">{row.trigger}</span>
        {row.narrowedTo && (
          <span className="mt-0.5 line-clamp-2 block text-sm leading-snug text-muted-foreground">{row.narrowedTo}</span>
        )}
      </Link>
      <GistLine gist={row.gist} />
    </Row>
  );
}

/** One that can't be opened here: its name, and why. */
export function UnreadableAlertRow({ alert }: { alert: UnreadableAlert }) {
  return (
    <Row id={alert.id} isEnabled={alert.isEnabled} name={alert.name}>
      <span className="min-w-0 truncate font-medium leading-snug">{alert.name}</span>
      <span className="text-sm leading-snug text-muted-foreground">{alert.reason}</span>
    </Row>
  );
}

function Row({ id, isEnabled, name, children }: { id: string; isEnabled: boolean; name: string; children: ReactNode }) {
  return (
    <li
      className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-lg px-3 py-3 transition-colors hover:bg-accent/60"
      data-testid={`alert-row-${id}`}
    >
      <div
        className={cn(
          "grid min-w-0 items-center gap-x-6 gap-y-1.5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]",
          !isEnabled && "opacity-60"
        )}
      >
        {children}
      </div>
      <AlertSwitch id={id} isEnabled={isEnabled} name={name} />
    </li>
  );
}

function AlertSwitch({ id, isEnabled, name }: { id: string; isEnabled: boolean; name: string }) {
  const { toast } = useToast();
  const setEnabled = useSetWorkflowEnabledRequest();
  const [isSwitching, setIsSwitching] = useState(false);

  const turn = async (isOn: boolean) => {
    setIsSwitching(true);
    try {
      await setEnabled(id, isOn);
    } catch (error) {
      toast({
        title: isOn ? "Couldn't turn this alert on" : "Couldn't turn this alert off",
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setIsSwitching(false);
    }
  };

  return (
    <Switch
      checked={isEnabled}
      disabled={isSwitching}
      onCheckedChange={(isOn) => void turn(isOn)}
      aria-label={`On: ${name}`}
      className="relative z-10"
      data-testid={`alert-switch-${id}`}
    />
  );
}

function GistLine({ gist: { steps, more } }: { gist: Gist }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm leading-snug">
      {steps.map(({ options, sometimes }) => (
        <span key={options[0].nodeId} className="flex min-w-0 max-w-full items-center gap-1.5">
          {sometimes && <span className="shrink-0 text-muted-foreground">Sometimes</span>}
          {options.map((stop, index) => (
            <span key={stop.nodeId} className="flex min-w-0 items-center gap-1.5">
              {index > 0 && <span className="shrink-0 text-muted-foreground">or</span>}
              <StopIcon stop={stop} className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="truncate first-letter:uppercase">{wordsOf(stop)}</span>
            </span>
          ))}
        </span>
      ))}
      {more > 0 && <span className="shrink-0 text-muted-foreground">+{more} more</span>}
    </span>
  );
}

function wordsOf(stop: Stop): string {
  return stop.parts.map((part) => part.text).join("");
}
