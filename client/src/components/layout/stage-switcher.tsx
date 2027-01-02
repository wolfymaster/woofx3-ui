import { useStore } from "@nanostores/react";
import { atom } from "nanostores";
import { useEffect } from "react";
import { Link } from "wouter";
import { Uptime } from "@/components/common/uptime";
import { Button } from "@/components/ui/button";
import { useLiveState } from "@/engine/hooks/use-live-state";
import { $commandBarHidden } from "@/lib/stores";
import { cn } from "@/lib/utils";
import type { NavSection } from "./nav-config";
import { STAGES } from "./stage-nav";

interface LeftOff {
  /** Paths name things of one engine, so they mean nothing on another. */
  instanceId: string | undefined;
  /** The page each stage was left on, by stage id. */
  paths: Record<string, string>;
}

const $leftOff = atom<LeftOff>({ instanceId: undefined, paths: {} });

/** Remembers the open page as the one its stage reopens on, until the engine changes or the tab reloads. */
export function useRememberStagePage(stage: NavSection | undefined, location: string, instanceId: string | undefined) {
  const stageId = stage?.id;
  useEffect(() => {
    const known = $leftOff.get();
    const paths = known.instanceId === instanceId ? known.paths : {};
    $leftOff.set({ instanceId, paths: stageId ? { ...paths, [stageId]: location } : paths });
  }, [stageId, location, instanceId]);
}

/** Setup, Live and Post-stream. Only a click changes stage; a stream starting or ending never does. */
export function StageSwitcher({ current }: { current: NavSection | undefined }) {
  const { paths } = useStore($leftOff);
  const live = useLiveState();
  const isLive = live?.isLive ?? false;
  const commandBarHidden = useStore($commandBarHidden);

  return (
    <nav aria-label="Stages" className="flex shrink-0 items-center gap-1">
      {STAGES.map((stage) => {
        const isCurrent = stage.id === current?.id;
        const onAir = isLive && stage.href === "/";
        return (
          <Button
            key={stage.id}
            asChild
            variant={isCurrent ? "secondary" : "ghost"}
            size="sm"
            className={cn("h-8 gap-2 px-2 sm:px-3", isCurrent && "bg-background shadow-sm")}
            data-testid={`stage-${stage.id}`}
          >
            <Link href={isCurrent ? stage.href : (paths[stage.id] ?? stage.href)} aria-current={isCurrent || undefined}>
              {onAir ? (
                <span className="h-2 w-2 rounded-full bg-red-500" />
              ) : (
                <stage.icon className="hidden h-4 w-4 sm:block" />
              )}
              {stage.label}
              {onAir && <span className="sr-only">, on air</span>}
              {/* The open dashboard has the time in its command bar; a phone has no room for it here. */}
              {onAir && live?.startedAt && (!isCurrent || commandBarHidden) && (
                <Uptime startedAt={live.startedAt} className="hidden font-system-mono sm:inline" />
              )}
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}
