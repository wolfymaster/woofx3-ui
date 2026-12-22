import { CalendarDays, Gavel, Loader2, Megaphone, Timer, X } from "lucide-react";
import { useState } from "react";
import { CapabilityAction } from "@/components/capability-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBanUserRequest, useTimeoutUserRequest } from "@/engine/hooks/use-moderation";
import { useEnqueueShoutoutRequest, useShoutoutQueue } from "@/engine/hooks/use-shoutouts";
import type { TwitchChannel } from "@/engine/types";
import { useToast } from "@/hooks/use-toast";
import type { ViewerProfile } from "@/hooks/use-viewer-profiles";
import { describeAccountAge } from "@/lib/account-age";
import { actionErrorMessage } from "@/lib/action-error";
import { customTimeoutSeconds } from "@/lib/custom-timeout";
import type { EventSubject } from "@/lib/event-subject";
import { formatDuration } from "@/lib/resource-values";
import { cn } from "@/lib/utils";

const TIMEOUT_CHOICE_MINUTES = [1, 5, 10, 30];

interface ViewerCardProps {
  subject: EventSubject;
  /** Undefined until the lookup answers. */
  profile: ViewerProfile | undefined;
  onClose: () => void;
}

/**
 * One viewer, inside the feed row that names them: what their platform says
 * about them and what may be done about them. The row already shows their name
 * and picture, so neither is repeated here.
 */
export function ViewerCard({ subject, profile = { status: "loading" }, onClose }: ViewerCardProps) {
  const found = profile.status === "found" ? profile.channel : null;
  const platform = subject.platform === "twitch" ? "Twitch" : subject.platform;
  const login = found?.login ?? subject.viewer.login;

  return (
    <section
      className="space-y-2.5 border-t border-border py-2.5 pr-2.5 pl-[3.375rem]"
      aria-label={`About ${found?.displayName ?? login ?? "this viewer"}`}
      data-testid="viewer-card"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <ProfileBody profile={profile} platform={platform} />
        </div>
        <Button size="icon" variant="ghost" className="-mt-1 h-6 w-6 shrink-0" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          <span className="sr-only">Close viewer details</span>
        </Button>
      </div>
      <ViewerActions subject={subject} login={login} channel={found} />
    </section>
  );
}

function ProfileBody({ profile, platform }: { profile: ViewerProfile; platform: string }) {
  switch (profile.status) {
    case "loading":
      return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;
    case "failed":
      return <p className="text-xs text-destructive">{actionErrorMessage(profile.error)}</p>;
    case "missing":
      return <p className="text-xs text-muted-foreground">No {platform} profile to show for this viewer.</p>;
    case "found":
      return <Profile channel={profile.channel} platform={platform} />;
  }
}

function Profile({
  channel,
  platform,
  now = Date.now(),
}: {
  channel: TwitchChannel;
  platform: string;
  now?: number;
}) {
  const age = channel.createdAt === null ? null : describeAccountAge(channel.createdAt, now);
  return (
    <div className="space-y-1.5" data-testid="viewer-card-profile">
      {channel.description ? (
        <p className="line-clamp-3 break-words text-xs text-foreground/80" title={channel.description}>
          {channel.description}
        </p>
      ) : (
        <p className="text-xs italic text-muted-foreground">No description.</p>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {age && (
          <Badge variant="outline" className="gap-1 text-[10px] font-normal" title={channel.createdAt ?? undefined}>
            <CalendarDays className="h-3 w-3" />
            {platform} account · {age} old
          </Badge>
        )}
        {channel.broadcasterType && (
          <Badge variant="secondary" className="text-[10px] capitalize">
            {channel.broadcasterType}
          </Badge>
        )}
      </div>
    </div>
  );
}

const ACTION_CLASS = "h-7 shrink-0 gap-1.5 px-2 text-xs";

/**
 * The card's moderation buttons. Timeout lengths take the Time out button's
 * place, and Ban confirms in place, growing away from its right edge so the
 * pointer stays on it.
 */
interface ViewerActionsProps {
  subject: EventSubject;
  login: string | null;
  /** The viewer's profile, which the shoutout queue needs; null until it is read. */
  channel: TwitchChannel | null;
}

function ViewerActions({ subject, login, channel }: ViewerActionsProps) {
  const { toast } = useToast();
  const timeout = useTimeoutUserRequest();
  const ban = useBanUserRequest();
  const enqueueShoutout = useEnqueueShoutoutRequest();
  const queue = useShoutoutQueue();
  const queued = channel !== null && (queue?.some((entry) => entry.login === channel.login) ?? false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmingBan, setConfirmingBan] = useState(false);
  const [choosingTimeout, setChoosingTimeout] = useState(false);

  if (login === null) {
    return null;
  }

  const run = async (id: string, done: string, act: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await act();
      toast({ title: done });
      setConfirmingBan(false);
      setChoosingTimeout(false);
    } catch (error) {
      toast({ title: actionErrorMessage(error), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const timeOut = (seconds: number) => {
    void run("timeout", `Timed out ${login} for ${formatDuration(seconds * 1000)}`, () => timeout(login, seconds));
  };

  return (
    <div className="flex items-start gap-2" data-testid="viewer-card-actions">
      <CapabilityAction platform={subject.platform} action="chat.shoutout">
        {({ disabled, reason }) => (
          <Button
            size="sm"
            variant="default"
            className={ACTION_CLASS}
            disabled={disabled || busy !== null || channel === null || queued}
            title={reason ?? (queued ? "Already in the shoutout queue" : "Add to the shoutout queue")}
            onClick={() => {
              if (channel !== null) {
                void run("shoutout", `Added ${login} to the shoutout queue`, () => enqueueShoutout(channel));
              }
            }}
          >
            <Megaphone className="h-3.5 w-3.5" />
            Shout out
          </Button>
        )}
      </CapabilityAction>
      <CapabilityAction platform={subject.platform} action="moderation.timeout">
        {({ disabled, reason }) =>
          choosingTimeout ? (
            <TimeoutChoices
              disabled={disabled || busy !== null}
              onChoose={timeOut}
              onClose={() => setChoosingTimeout(false)}
            />
          ) : (
            <Button
              size="sm"
              variant="secondary"
              className={ACTION_CLASS}
              disabled={disabled || busy !== null}
              title={reason ?? undefined}
              onClick={() => setChoosingTimeout(true)}
            >
              <Timer className="h-3.5 w-3.5" />
              Time out
            </Button>
          )
        }
      </CapabilityAction>
      <CapabilityAction platform={subject.platform} action="moderation.ban">
        {({ disabled, reason }) => (
          <Button
            size="sm"
            variant="destructive"
            className={cn(ACTION_CLASS, "ml-auto min-w-0 shrink")}
            disabled={disabled || busy !== null}
            title={reason ?? undefined}
            onClick={(event) => {
              if (!confirmingBan) {
                // Some browsers do not focus a clicked button, and leaving it is what cancels.
                event.currentTarget.focus();
                setConfirmingBan(true);
                return;
              }
              // The second click of a double click is not a confirmation.
              if (event.detail > 1) {
                return;
              }
              void run("ban", `Banned ${login}`, () => ban(login));
            }}
            onBlur={() => setConfirmingBan(false)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setConfirmingBan(false);
              }
            }}
          >
            <Gavel className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{confirmingBan ? `Ban ${login}` : "Ban"}</span>
          </Button>
        )}
      </CapabilityAction>
    </div>
  );
}

interface TimeoutChoicesProps {
  disabled: boolean;
  onChoose: (seconds: number) => void;
  onClose: () => void;
}

function TimeoutChoices({ disabled, onChoose, onClose }: TimeoutChoicesProps) {
  const [custom, setCustom] = useState<string | null>(null);
  const customSeconds = custom === null ? null : customTimeoutSeconds(custom);

  return (
    <fieldset
      className="flex min-w-0 flex-wrap items-center gap-1 animate-in fade-in slide-in-from-left-4 motion-reduce:animate-none"
      data-testid="viewer-card-timeouts"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          onClose();
        }
      }}
    >
      <legend className="sr-only">Time out for</legend>
      <Timer className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      {custom === null ? (
        <>
          {TIMEOUT_CHOICE_MINUTES.map((minutes) => (
            <Button
              key={minutes}
              size="sm"
              variant="secondary"
              className={ACTION_CLASS}
              disabled={disabled}
              // The first length appears under the pointer, so a double click on Time out must not pick it.
              onClick={(event) => event.detail <= 1 && onChoose(minutes * 60)}
            >
              {minutes}m
            </Button>
          ))}
          <Button
            size="sm"
            variant="secondary"
            className={ACTION_CLASS}
            disabled={disabled}
            onClick={() => setCustom("")}
          >
            Custom
          </Button>
        </>
      ) : (
        <form
          className="flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (customSeconds !== null && !disabled) {
              onChoose(customSeconds);
            }
          }}
        >
          <Input
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            className="h-8 w-52 text-sm"
            placeholder="90s, 10m, 1h30m or 1:30"
            aria-label="Timeout length"
            aria-invalid={custom !== "" && customSeconds === null}
            autoFocus
          />
          <Button type="submit" size="sm" className={ACTION_CLASS} disabled={disabled || customSeconds === null}>
            Time out
          </Button>
        </form>
      )}
      <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={onClose}>
        <X className="h-3.5 w-3.5" />
        <span className="sr-only">Cancel time out</span>
      </Button>
    </fieldset>
  );
}
