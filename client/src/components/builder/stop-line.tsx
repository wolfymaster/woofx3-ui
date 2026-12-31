import { createContext, useContext, useEffect, useRef } from "react";
import { TONE_STYLE } from "@/components/alert-run/tone-style";
import type { Stop, Story } from "@/lib/builder/sentence";
import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/workflow-run-timeline";
import { BuilderIcon } from "./builder-icon";

/** For the stops no module names an icon for. */
const KIND_ICONS: Record<Stop["kind"], string> = {
  trigger: "zap",
  action: "play",
  lookup: "search",
  condition: "split",
  wait: "hourglass",
  other: "circle-dashed",
};

export function StopIcon({ stop, className }: { stop: Stop; className?: string }) {
  return <BuilderIcon name={stop.icon ?? KIND_ICONS[stop.kind]} className={className} />;
}

const WIRE = "absolute border-border";

interface Pressable {
  /** The stop being asked about. */
  current: string | null;
  onStop: (nodeId: string) => void;
  /** How each stop went, when the line shows a time it played. Undefined for one that did not run. */
  toneOf?: (stop: Stop) => Tone | undefined;
}

const PressableContext = createContext<Pressable>({ current: null, onStop: () => undefined });

/**
 * How the steps connect, left to right. A condition splits the line in two: "Yes" carries
 * straight on and "No" drops below, and both meet again when something follows. "No" is
 * left out while nothing needs it, since a condition never needs an otherwise.
 */
export function StopLine({ story, current, onStop, toneOf }: { story: Story } & Pressable) {
  const line = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the stop that is current is read from the page
  useEffect(() => {
    // The line scrolls inside itself, so on a phone the stop being asked about can be past its edge.
    line.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [current]);
  return (
    <PressableContext.Provider value={{ current, onStop, toneOf }}>
      <div ref={line} className="overflow-x-auto pb-2 pt-3" data-testid="builder-line">
        <div className="flex w-max">
          <StopList stops={[story.trigger, ...story.steps]} isInside={false} startsLine />
        </div>
      </div>
    </PressableContext.Provider>
  );
}

function StopList({
  stops,
  isInside,
  startsLine = false,
}: {
  stops: readonly Stop[];
  /** In one side of a condition that joins up again, so the line runs on past the last stop. */
  isInside: boolean;
  startsLine?: boolean;
}) {
  return stops.map((stop, index) => {
    const isLast = index === stops.length - 1;
    const joins = !isLast || isInside || (stop.no?.length ?? 0) > 0;
    return (
      <div key={stop.nodeId || "open"} className="flex">
        <StopCell stop={stop} hasBefore={!startsLine || index > 0} hasAfter={joins || stop.yes !== undefined} />
        {stop.yes && <Fork yes={stop.yes} no={stop.no ?? []} joins={joins} endsLine={isLast && !isInside} />}
      </div>
    );
  });
}

function StopCell({ stop, hasBefore, hasAfter }: { stop: Stop; hasBefore: boolean; hasAfter: boolean }) {
  const { current, onStop, toneOf } = useContext(PressableContext);
  const isCurrent = !stop.open && stop.nodeId === current;
  const face = cn(
    "relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border bg-card text-primary-text ring-[6px] ring-background",
    stop.kind === "trigger" && !stop.open && "border-primary/25 shadow-[inset_0_0_0_4rem_hsl(var(--primary)/0.1)]",
    stop.open && "border-dashed text-lg text-muted-foreground",
    isCurrent && "border-primary"
  );
  const wires = (
    <>
      {hasBefore && <span className={cn(WIRE, "left-0 right-1/2 top-7 border-t-2")} />}
      {hasAfter && <span className={cn(WIRE, "left-1/2 right-0 top-7 border-t-2")} />}
    </>
  );
  const cell = "relative flex w-28 shrink-0 flex-col items-center pb-4 text-center sm:w-32";
  const label = "mt-3 line-clamp-2 px-1.5 text-sm font-medium leading-tight";
  if (stop.open) {
    return (
      <div className={cell} data-stop="">
        {wires}
        <span className={face}>?</span>
        <span className={label}>
          <span className="sr-only">Not chosen yet</span>
        </span>
      </div>
    );
  }
  const tone = toneOf?.(stop);
  return (
    <button
      type="button"
      onClick={() => onStop(stop.nodeId)}
      aria-pressed={isCurrent}
      className={cn(cell, "group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
      data-stop={stop.nodeId}
      data-testid={`stop-${stop.nodeId}`}
    >
      {wires}
      <span className={cn(face, "transition-colors", !isCurrent && "group-hover:border-foreground/30")}>
        <StopIcon stop={stop} className={cn("h-6 w-6", toneOf && !tone && "opacity-40")} />
        {tone && <ToneMark tone={tone} />}
      </span>
      <span className={cn(label, toneOf && !tone && "text-muted-foreground")}>{stop.label}</span>
      {toneOf && !tone && <span className="sr-only">Didn't run</span>}
    </button>
  );
}

const TONE_WORDS: Record<Tone, string> = {
  running: "Still going",
  success: "Worked",
  failure: "Didn't work",
  neutral: "Didn't run",
};

function ToneMark({ tone }: { tone: Tone }) {
  const { icon: Icon, color, spin } = TONE_STYLE[tone];
  return (
    <span className={cn("absolute -right-2 -top-2 rounded-full bg-background", color)}>
      <Icon className={cn("h-5 w-5", spin && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
      <span className="sr-only">{TONE_WORDS[tone]}</span>
    </span>
  );
}

function Fork({
  yes,
  no,
  joins,
  endsLine,
}: {
  yes: readonly Stop[];
  no: readonly Stop[];
  joins: boolean;
  endsLine: boolean;
}) {
  return (
    <div className="flex">
      <div className="flex flex-col">
        <Path name="Yes" stops={yes} joins={joins} drop={joins ? "down" : "none"} />
        {joins && <Path name="No" stops={no} joins={joins} drop="up" />}
      </div>
      {joins && endsLine && (
        <span className="relative w-8">
          <span className={cn(WIRE, "left-0 right-2.5 top-7 border-t-2")} />
          <span className="absolute right-0 top-[23px] h-2.5 w-2.5 rounded-full border-2 border-border bg-background" />
        </span>
      )}
    </div>
  );
}

/** `drop` is which way the split leaves this row: the two halves meet between the rows, however tall each one is. */
function Path({
  name,
  stops,
  joins,
  drop,
}: {
  name: string;
  stops: readonly Stop[];
  joins: boolean;
  drop: "down" | "up" | "none";
}) {
  const riser = drop === "down" ? "top-7 bottom-0" : "top-0 h-7";
  return (
    <div className="relative flex min-h-24 shrink-0 grow">
      {drop !== "none" && <span className={cn(WIRE, riser, "left-1 border-l-2")} />}
      <span className="relative w-12 shrink-0">
        <span className={cn(WIRE, "right-0 top-7 border-t-2", drop === "up" ? "left-1" : "left-0")} />
        <span className="absolute left-3 top-1.5 text-xs font-medium text-muted-foreground">{name}</span>
      </span>
      <StopList stops={stops} isInside={joins} />
      {joins && (
        <>
          <span className="relative min-w-6 flex-1">
            <span className={cn(WIRE, "left-0 top-7 border-t-2", drop === "up" ? "right-1" : "right-0")} />
          </span>
          <span className={cn(WIRE, riser, "right-1 border-l-2")} />
        </>
      )}
    </div>
  );
}
