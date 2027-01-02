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
import { DeleteAlertButton } from "./delete-alert-button";

interface AlertListRowProps {
  row: AlertRow<ListedAlert>;
  /** Why it stopped working. It can then be deleted from here, since repairing it may not be possible. */
  problem?: string;
  /** The id of what the page showing this is about, when that isn't the Alerts page. The builder goes back there. */
  openedFrom?: string;
}

/** One alert on one line: what starts it, the first things it does, and its switch. All of it opens the alert. */
export function AlertListRow({ row, problem, openedFrom }: AlertListRowProps) {
  const { id, isEnabled } = row.alert;
  return (
    <Row id={id} isEnabled={isEnabled} name={row.sentence} canDelete={problem !== undefined}>
      <Link
        href={alertBuilderPath(id, openedFrom)}
        aria-label={row.sentence}
        className="min-w-0 rounded-sm after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        data-testid={`alert-open-${id}`}
      >
        <span className="block font-medium leading-snug">{row.trigger}</span>
        {row.narrowedTo && (
          <span className="mt-0.5 line-clamp-2 block text-sm leading-snug text-muted-foreground">{row.narrowedTo}</span>
        )}
      </Link>
      {problem ? <span className="text-sm leading-snug">{problem}</span> : <GistLine gist={row.gist} />}
    </Row>
  );
}

/**
 * Everything one trigger starts: the trigger said once, then a line for each part with its own
 * switch, and with when it runs if they differ in that. What apps added comes after what the person made.
 */
export function AlertTriggerRow({ rows }: { rows: readonly AlertRow<ListedAlert>[] }) {
  const own = rows.filter(({ alert }) => !alert.isFromApp);
  const added = rows.filter(({ alert }) => alert.isFromApp);
  const [{ trigger, narrowedTo }] = rows;
  const saysWhen = rows.some((row) => row.narrowedTo !== narrowedTo);
  return (
    // The first column is as wide as in `Row`, which leaves out its padding, gaps and switch.
    <li
      className="grid gap-x-6 gap-y-1.5 py-1 md:grid-cols-[calc((100%-6.75rem)*0.4)_minmax(0,1fr)]"
      data-testid="alert-trigger-row"
    >
      <div className="pl-3 pt-2">
        <span className="block font-medium leading-snug">{trigger}</span>
        {!saysWhen && narrowedTo && (
          <span className="mt-0.5 line-clamp-2 block text-sm leading-snug text-muted-foreground">{narrowedTo}</span>
        )}
      </div>
      <div className="min-w-0">
        {own.length > 0 && <AlertParts rows={own} saysWhen={saysWhen} />}
        {added.length > 0 && (
          <AlertParts
            rows={added}
            saysWhen={saysWhen}
            title={own.length > 0 ? "Also runs, from your apps" : "From your apps"}
          />
        )}
      </div>
    </li>
  );
}

/** What each of these does, one to a line. The trigger they share is said by whatever holds them. */
export function AlertParts({
  rows,
  title,
  saysWhen = false,
  openedFrom,
}: {
  rows: readonly AlertRow<ListedAlert>[];
  title?: string;
  saysWhen?: boolean;
  /** What the builder showing these was opened from, which opening one of them keeps. */
  openedFrom?: string;
}) {
  return (
    <section>
      {title && <h3 className="px-3 pt-2 text-xs font-medium text-muted-foreground">{title}</h3>}
      <ul>
        {rows.map(({ alert: { id, isEnabled }, gist, narrowedTo, sentence }) => (
          <li
            key={id}
            className="relative flex items-center gap-4 rounded-lg px-3 py-2 transition-colors hover:bg-accent/60"
            data-testid={`alert-row-${id}`}
          >
            <Link
              href={alertBuilderPath(id, openedFrom)}
              aria-label={sentence}
              className={cn(
                "min-w-0 flex-1 rounded-sm after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring",
                !isEnabled && "opacity-60"
              )}
              data-testid={`alert-open-${id}`}
            >
              {saysWhen && (
                <span className="mb-0.5 line-clamp-2 block text-sm leading-snug text-muted-foreground first-letter:uppercase">
                  {narrowedTo || "every time"}
                </span>
              )}
              <GistLine gist={gist} />
            </Link>
            <AlertSwitch id={id} isEnabled={isEnabled} name={sentence} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One that can't be opened here: its name, and why. */
export function UnreadableAlertRow({ alert }: { alert: UnreadableAlert }) {
  return (
    <Row id={alert.id} isEnabled={alert.isEnabled} name={alert.name} canDelete>
      <span className="min-w-0 truncate font-medium leading-snug">{alert.name}</span>
      <span className="text-sm leading-snug text-muted-foreground">{alert.reason}</span>
    </Row>
  );
}

interface RowProps {
  id: string;
  isEnabled: boolean;
  /** The whole alert in words, for a screen reader. */
  name: string;
  canDelete: boolean;
  children: ReactNode;
}

function Row({ id, isEnabled, name, canDelete, children }: RowProps) {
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
      <div className="flex items-center gap-2">
        {canDelete && <DeleteAlertButton engineWorkflowId={id} name={name} />}
        <AlertSwitch id={id} isEnabled={isEnabled} name={name} />
      </div>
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

/** The first things an alert does, each with its icon. */
export function GistLine({ gist: { steps, more } }: { gist: Gist }) {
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
