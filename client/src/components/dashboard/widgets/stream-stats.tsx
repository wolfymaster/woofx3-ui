import { Clock, Gamepad2, Gift, HandHeart, Heart, Radio, UserPlus, Users, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { Uptime } from "@/components/common/uptime";
import { useLiveState } from "@/engine/hooks/use-live-state";
import { useRecentRecaps } from "@/engine/hooks/use-stream-recap";
import { useOpenSessionRefresh } from "@/hooks/use-open-session-refresh";
import { streamStatsTotals } from "@/lib/session-summary";

// Every number here is read from a path other parts of the dashboard share: the
// channel facts from the `instanceLiveState` row the stream-status widget reads,
// and the totals from the recap Recent Streams shows, so the two always agree.

function StatRow({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </span>
      <span className="text-sm font-semibold tabular-nums">{value}</span>
    </div>
  );
}

export function StreamStatsWidget() {
  const liveState = useLiveState();
  useOpenSessionRefresh();
  const newest = useRecentRecaps(1)?.[0];

  const isLive = liveState?.isLive ?? false;
  const startedAt = liveState?.startedAt;
  const totals = streamStatsTotals(newest, isLive);
  const figure = (value: number | undefined) => value?.toLocaleString() ?? "—";

  const uptime = isLive && startedAt ? <Uptime startedAt={startedAt} /> : "—";

  return (
    <div className="h-full flex flex-col overflow-auto">
      <div className="shrink-0 px-3 py-2 border-b border-border">
        <div className="flex items-center gap-2">
          <Radio className={`h-4 w-4 ${isLive ? "text-red-500" : "text-muted-foreground"}`} />
          <span
            className={`text-xs font-semibold uppercase tracking-wider ${isLive ? "text-red-500" : "text-muted-foreground"}`}
          >
            {isLive ? "Live" : "Offline"}
          </span>
        </div>
        {liveState?.streamTitle && (
          <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{liveState.streamTitle}</p>
        )}
      </div>

      <div className="divide-y divide-border">
        <StatRow icon={Users} label="Viewers" value={(liveState?.viewerCount ?? 0).toLocaleString()} />
        <StatRow icon={Clock} label="Uptime" value={uptime} />
        <StatRow icon={Gamepad2} label="Category" value={liveState?.gameName || "—"} />
      </div>

      <div className="shrink-0 px-3 pt-3 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground">
        {isLive ? "This stream" : "Last stream"}
      </div>
      <div className="divide-y divide-border">
        <StatRow icon={UserPlus} label="Follows" value={figure(totals?.follows)} />
        <StatRow icon={Heart} label="Subs" value={figure(totals?.subs)} />
        <StatRow icon={HandHeart} label="Gifted subs" value={figure(totals?.giftedSubs)} />
        <StatRow icon={Gift} label="Bits" value={figure(totals?.bits)} />
        <StatRow icon={Zap} label="Raids" value={figure(totals?.raids)} />
      </div>
    </div>
  );
}
