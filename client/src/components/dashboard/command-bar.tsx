import { COUNTER_KIND } from "@shared/resource-kinds";
import { Check, Clapperboard, Flag, Loader2, Maximize2, Plus, Radio, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { Uptime } from "@/components/common/uptime";
import { LiveThumbnail } from "@/components/dashboard/live-thumbnail";
import { StreamPlayerDialog } from "@/components/dashboard/stream-player-dialog";
import { MarkerSection } from "@/components/dashboard/widgets/stream-info";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useEngineScope } from "@/engine/context";
import { useActionAccess } from "@/engine/hooks/use-action-access";
import { useCreateClipRequest } from "@/engine/hooks/use-clips";
import { usePinCounterRequest, usePinnedCounters, useUnpinCounterRequest } from "@/engine/hooks/use-dashboard";
import { useLiveState } from "@/engine/hooks/use-live-state";
import {
  useRefreshResourceValuesRequest,
  useResourceInstancesOfKind,
  useResourceValues,
} from "@/engine/hooks/use-module-resources";
import { useTwitchLink } from "@/engine/hooks/use-twitch-link";
import type { InstanceLiveState, ModuleResourceInstance } from "@/engine/types";
import { useToast } from "@/hooks/use-toast";
import { TRY_AGAIN } from "@/lib/copy";
import { resourceName, resourceSettings } from "@/lib/resource-instance";
import { counterGoals, counterValue, goalProgress } from "@/lib/resource-values";
import { cn } from "@/lib/utils";

/** The resource kind the bar's cards are drawn from; must match the woofx3 module's counter kind. */

const COUNTERS_PATH = "/stream/counters";

function StreamPreviewThumbnail({ isLive, login, title }: { isLive: boolean; login: string | null; title?: string }) {
  const [enlarged, setEnlarged] = useState(false);

  return (
    <>
      {/* Fixed 16:9 wherever it shows — the one element in the bar that never reflows to
          its container's shape. A phone leaves the bar no room for it, so it hides there. */}
      <button
        type="button"
        disabled={!isLive || !login}
        onClick={() => setEnlarged(true)}
        className="relative hidden shrink-0 w-[118px] aspect-video rounded-md overflow-hidden bg-black group disabled:cursor-default sm:block"
        data-testid="button-command-bar-preview"
      >
        {isLive && login ? (
          <>
            <LiveThumbnail login={login} alt={title ?? "Stream preview"} className="w-full h-full object-cover" />
            <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/40 transition-colors">
              <Maximize2 className="h-4 w-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </>
        ) : (
          <div className="h-full w-full flex items-center justify-center">
            <Radio className="h-5 w-5 text-muted-foreground/50" />
          </div>
        )}
      </button>

      {login && <StreamPlayerDialog open={enlarged} onOpenChange={setEnlarged} channel={login} title={title} />}
    </>
  );
}

function StatusPill({ isLive }: { isLive: boolean }) {
  return (
    <div
      className={cn(
        "shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider",
        isLive ? "bg-red-500/15 text-red-500" : "bg-muted text-muted-foreground"
      )}
      data-testid="status-command-bar-live"
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", isLive ? "bg-red-500 animate-pulse" : "bg-muted-foreground")} />
      {isLive ? "Live" : "Offline"}
    </div>
  );
}

/**
 * What one card shows about a counter. All of it is derived — the number, the
 * name and the goals live on the counter resource itself, so a card can never
 * disagree with the counter's own page.
 */
interface CounterCardData {
  canonicalId: string;
  name: string;
  /** The counter's own page, where its goals are set. */
  href: string;
  value: number;
  /** The goal being worked toward: the smallest above the value. Null with no goals, or all of them passed. */
  goal: number | null;
  /** How far along a bar running from where the counter starts to its largest goal, 0 to 1. Null with no goals. */
  fraction: number | null;
}

function toCardData(row: ModuleResourceInstance, value: unknown): CounterCardData {
  const settings = resourceSettings(row);
  const current = counterValue(value, settings);
  const goals = counterGoals(value, settings);
  const progress = goals.length > 0 ? goalProgress(current, counterValue(null, settings), goals) : null;

  return {
    canonicalId: row.canonicalId,
    name: resourceName(row),
    href: `${COUNTERS_PATH}/${row.resourceInstanceId}`,
    value: current,
    goal: progress?.next?.goal ?? null,
    fraction: progress?.fraction ?? null,
  };
}

function CounterCard({
  counter,
  showRemaining,
  onToggleDisplay,
  onRemove,
}: {
  counter: CounterCardData;
  showRemaining: boolean;
  onToggleDisplay: () => void;
  onRemove: () => void;
}) {
  const remaining = counter.goal === null ? null : Math.max(0, counter.goal - counter.value);

  return (
    <div
      className="shrink-0 w-[150px] rounded-lg border border-border bg-card/60 px-3 py-2"
      data-testid={`counter-card-${counter.canonicalId}`}
    >
      <div className="flex items-center justify-between gap-1">
        <Link
          href={counter.href}
          className="text-[10px] uppercase tracking-wider text-muted-foreground truncate hover:text-foreground"
          data-testid={`link-counter-${counter.canonicalId}`}
        >
          {counter.name}
        </Link>
        <button
          type="button"
          className="shrink-0 text-muted-foreground hover:text-foreground"
          onClick={onRemove}
          aria-label={`Take ${counter.name} off the command bar`}
          data-testid={`button-unpin-counter-${counter.canonicalId}`}
        >
          <X className="h-3 w-3" />
        </button>
      </div>
      {/* Clicking any card flips every card at once — one shared display mode, not per-card. */}
      <button
        type="button"
        className="w-full text-left"
        onClick={onToggleDisplay}
        data-testid={`button-toggle-counter-display-${counter.canonicalId}`}
      >
        <div className="text-sm font-bold tabular-nums">
          {showRemaining && remaining !== null ? (
            `${remaining.toLocaleString()} to go`
          ) : (
            <>
              {counter.value.toLocaleString()}
              {counter.goal !== null && (
                <span className="text-muted-foreground font-medium"> / {counter.goal.toLocaleString()}</span>
              )}
            </>
          )}
        </div>
        {/* The track stays even with no goal to fill it, so every card is the same height. */}
        <div
          className={cn(
            "mt-1 h-1 w-full rounded-full overflow-hidden",
            counter.fraction === null ? "bg-transparent" : "bg-muted"
          )}
        >
          {counter.fraction !== null && (
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${counter.fraction * 100}%` }}
            />
          )}
        </div>
      </button>
    </div>
  );
}

/** Every counter the instance has, each one on or off the bar. */
function CounterPicker({
  counters,
  pinnedIds,
  onToggle,
}: {
  counters: ModuleResourceInstance[];
  pinnedIds: Set<string>;
  onToggle: (canonicalId: string, pinned: boolean) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="shrink-0 h-[58px] w-[92px] rounded-lg border border-dashed border-border text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex items-center justify-center gap-1"
          data-testid="button-add-counter"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-0">
        {counters.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground" data-testid="text-no-counters">
            No counters yet.{" "}
            <Link href={COUNTERS_PATH} className="underline hover:text-foreground" onClick={() => setOpen(false)}>
              Make one
            </Link>{" "}
            and it can go here.
          </p>
        ) : (
          <ScrollArea className="max-h-64">
            <ul className="p-1" aria-label="Counters">
              {counters.map((row) => {
                const pinned = pinnedIds.has(row.canonicalId);
                return (
                  <li key={row.canonicalId}>
                    <button
                      type="button"
                      className="w-full flex items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted"
                      aria-pressed={pinned}
                      onClick={() => onToggle(row.canonicalId, pinned)}
                      data-testid={`button-toggle-counter-${row.resourceInstanceId}`}
                    >
                      <Check className={cn("h-4 w-4 shrink-0", pinned ? "opacity-100" : "opacity-0")} aria-hidden />
                      <span className="truncate">{resourceName(row)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** How long the stream has been on and who is watching, as far as either is known. */
function LiveNumbers({ live }: { live: InstanceLiveState }) {
  return (
    <div className="flex shrink-0 flex-col text-xs tabular-nums" data-testid="command-bar-live-numbers">
      {live.startedAt && <Uptime startedAt={live.startedAt} className="font-system-mono" />}
      {live.viewerCount !== undefined && (
        <span className="text-muted-foreground">{live.viewerCount.toLocaleString()} watching</span>
      )}
    </div>
  );
}

/** Marks this moment of the stream. Render it only while live: Twitch takes no marker offline. */
function MarkButton() {
  if (useActionAccess("twitch", "stream.info.manage") !== "ready") {
    return null;
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" className="shrink-0 gap-1.5" data-testid="button-mark-this">
          <Flag className="h-4 w-4" />
          Mark this
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3">
        <MarkerSection />
      </PopoverContent>
    </Popover>
  );
}

interface CommandBarProps {
  /**
   * Whether the bar shares a row with the panel tabs. It then also has the
   * stream's time, viewers and Mark this, which that layout shows nowhere else.
   */
  besideTabs: boolean;
  /** Hides the bar for this browser — see $commandBarHidden in lib/stores.ts. */
  onDismiss: () => void;
}

/**
 * Full-width strip above the dashboard panels: stream preview, live pill,
 * counters, and a Clip button. Everything here reads the same live state
 * the stream-status and stream-preview widgets do, and the gateway shares
 * one read between them, so this is one data path, not a second.
 */
export function CommandBar({ besideTabs, onDismiss }: CommandBarProps) {
  const { toast } = useToast();
  const { instanceId } = useEngineScope();

  const liveState = useLiveState();
  const twitchLink = useTwitchLink();
  const counters = useResourceInstancesOfKind(COUNTER_KIND);
  const values = useResourceValues();
  const pinnedIds = usePinnedCounters();
  const pinCounter = usePinCounterRequest();
  const unpinCounter = useUnpinCounterRequest();
  const refreshValues = useRefreshResourceValuesRequest();
  const createClip = useCreateClipRequest();

  const [showRemaining, setShowRemaining] = useState(false);
  const [clipping, setClipping] = useState(false);

  const isLive = liveState?.isLive ?? false;
  const login = twitchLink ? twitchLink.platformUsername.toLowerCase() : null;

  // Counter values arrive by webhook while the dashboard is open; this fills in
  // any written before it was, or while a webhook went missing.
  useEffect(() => {
    if (!instanceId) {
      return;
    }
    refreshValues(COUNTER_KIND).catch(() => {
      // The mirror still shows the last known numbers; the next change updates it.
    });
  }, [instanceId, refreshValues]);

  const sortedCounters = useMemo(
    () => [...(counters ?? [])].sort((a, b) => resourceName(a).localeCompare(resourceName(b))),
    [counters]
  );

  // A pin whose counter has since been deleted resolves to nothing and is dropped.
  const cards = useMemo(() => {
    const byCanonicalId = new Map((counters ?? []).map((row) => [row.canonicalId, row]));
    return (pinnedIds ?? []).flatMap((canonicalId) => {
      const counter = byCanonicalId.get(canonicalId);
      return counter ? [toCardData(counter, values?.[counter.canonicalId] ?? null)] : [];
    });
  }, [counters, pinnedIds, values]);

  const shownIds = useMemo(() => new Set(cards.map((card) => card.canonicalId)), [cards]);

  const togglePinned = async (canonicalId: string, pinned: boolean) => {
    if (!instanceId) {
      return;
    }
    try {
      await (pinned ? unpinCounter(canonicalId) : pinCounter(canonicalId));
    } catch {
      toast({
        title: pinned ? "Couldn't take that counter off the bar" : "Couldn't put that counter on the bar",
        description: TRY_AGAIN,
        variant: "destructive",
      });
    }
  };

  const handleClip = async () => {
    if (!instanceId) {
      return;
    }
    setClipping(true);
    try {
      const { editUrl } = await createClip();
      // Twitch creates the clip as a draft — it isn't published until it's
      // trimmed in their editor, so send the user straight there.
      window.open(editUrl, "_blank", "noopener,noreferrer");
      toast({ title: "Clip created", description: "Opened Twitch's clip editor to trim and publish it." });
    } catch {
      toast({
        title: "Couldn't create the clip",
        description: TRY_AGAIN,
        variant: "destructive",
      });
    } finally {
      setClipping(false);
    }
  };

  return (
    <Card
      className={cn(
        "p-2 flex items-center gap-3",
        besideTabs ? "min-w-0 xl:flex-1" : "shrink-0 mx-4 mt-4 mb-0",
        // Live adds more than a phone's width holds, so the buttons take a second line there.
        besideTabs && isLive && "max-sm:flex-wrap"
      )}
      data-testid="dashboard-command-bar"
    >
      <StreamPreviewThumbnail isLive={isLive} login={login} title={liveState?.streamTitle} />
      <StatusPill isLive={isLive} />
      {besideTabs && liveState?.isLive && <LiveNumbers live={liveState} />}

      <div
        className={cn("flex-1 min-w-0 flex items-center gap-2 scroll-strip-x py-0.5", besideTabs && "max-sm:basis-20")}
      >
        {cards.map((card) => (
          <CounterCard
            key={card.canonicalId}
            counter={card}
            showRemaining={showRemaining}
            onToggleDisplay={() => setShowRemaining((prev) => !prev)}
            onRemove={() => void togglePinned(card.canonicalId, true)}
          />
        ))}
        {instanceId && (
          <CounterPicker
            counters={sortedCounters}
            pinnedIds={shownIds}
            onToggle={(canonicalId, pinned) => void togglePinned(canonicalId, pinned)}
          />
        )}
      </div>

      {besideTabs && isLive && <MarkButton />}
      <Button
        size="sm"
        className="shrink-0 gap-1.5"
        onClick={() => void handleClip()}
        disabled={clipping || !instanceId || !twitchLink}
        data-testid="button-create-clip"
      >
        {clipping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clapperboard className="h-4 w-4" />}
        Clip
      </Button>
      <button
        type="button"
        className="shrink-0 text-muted-foreground hover:text-foreground"
        onClick={onDismiss}
        aria-label="Hide command bar"
        data-testid="button-hide-command-bar"
      >
        <X className="h-4 w-4" />
      </button>
    </Card>
  );
}
