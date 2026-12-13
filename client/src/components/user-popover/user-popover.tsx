import { useStore } from "@nanostores/react";
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { Gavel, Loader2, Megaphone, Timer } from "lucide-react";
import { useState } from "react";
import { CapabilityAction } from "@/components/capability-action";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useBanUserRequest, useTimeoutUserRequest } from "@/engine/hooks/use-moderation";
import { useTwitchViewerRequest } from "@/engine/hooks/use-supporters";
import { useSendShoutoutRequest } from "@/engine/hooks/use-twitch-chat";
import type { TwitchChannel } from "@/engine/types";
import { useToast } from "@/hooks/use-toast";
import { describeAccountAge } from "@/lib/account-age";
import { actionErrorMessage } from "@/lib/action-error";
import type { EventSubject } from "@/lib/event-subject";
import { $popoverSubject, closeUserPopover } from "./user-popover-store";

/** The timeout the popover's button applies; the moderation page offers other lengths. */
const QUICK_TIMEOUT_SECONDS = 600;
const QUICK_TIMEOUT_LABEL = "10 minutes";

/**
 * The right-hand panel for one viewer: who they are on their platform, and
 * what the caller may do about them. Mounted once in the app shell and
 * opened by `openUserPopover`.
 */
export function UserPopover() {
  const subject = useStore($popoverSubject);
  return (
    <Sheet open={subject !== null} onOpenChange={(open) => !open && closeUserPopover()}>
      <SheetContent side="right" className="w-80 sm:max-w-sm" data-testid="user-popover">
        {subject && <ViewerPanel subject={subject} />}
      </SheetContent>
    </Sheet>
  );
}

function ViewerPanel({ subject }: { subject: EventSubject }) {
  const lookUp = useTwitchViewerRequest();
  const profile = useQuery({
    queryKey: ["user-popover", "profile", subject.platform, subject.viewer.id],
    queryFn: () => lookUp({ twitchUserId: subject.viewer.id }),
    staleTime: PROFILE_STALE_MS,
  });
  const name = profile.data?.displayName ?? subject.viewer.login ?? "Viewer";

  return (
    <>
      <SheetHeader>
        <SheetTitle>{name}</SheetTitle>
        <SheetDescription>{subject.platform === "twitch" ? "Twitch" : subject.platform}</SheetDescription>
      </SheetHeader>
      <div className="mt-4 space-y-4">
        <ProfileBody profile={profile} platform={subject.platform} />
        <ViewerActions subject={subject} login={profile.data?.login ?? subject.viewer.login} />
      </div>
    </>
  );
}

function ProfileBody({
  profile,
  platform,
}: {
  profile: Pick<UseQueryResult<TwitchChannel | null>, "isPending" | "isError" | "error" | "data">;
  platform: string;
}) {
  if (profile.isPending) {
    return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;
  }
  if (profile.isError) {
    return <p className="text-sm text-destructive">{actionErrorMessage(profile.error)}</p>;
  }
  if (profile.data === null) {
    return <p className="text-sm text-muted-foreground">This account was not found on {platform}.</p>;
  }
  return <Profile channel={profile.data} />;
}

/** A viewer's profile changes rarely; reopening within this window reads the cache. */
const PROFILE_STALE_MS = 60_000;

function Profile({ channel }: { channel: TwitchChannel }) {
  const age = channel.createdAt === null ? null : describeAccountAge(channel.createdAt, Date.now());
  return (
    <div className="space-y-3" data-testid="user-popover-profile">
      <div className="flex items-center gap-3">
        <Avatar className="h-12 w-12">
          {channel.profileImageUrl && <AvatarImage src={channel.profileImageUrl} alt="" />}
          <AvatarFallback>{channel.displayName.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{channel.displayName}</p>
          <p className="truncate text-xs text-muted-foreground">@{channel.login}</p>
        </div>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {age && channel.createdAt && (
          <>
            <dt className="text-muted-foreground">Account age</dt>
            <dd title={channel.createdAt}>{age}</dd>
          </>
        )}
        {channel.broadcasterType && (
          <>
            <dt className="text-muted-foreground">Channel</dt>
            <dd className="capitalize">{channel.broadcasterType}</dd>
          </>
        )}
      </dl>
      {channel.description && <p className="text-xs text-foreground/80">{channel.description}</p>}
    </div>
  );
}

function ViewerActions({ subject, login }: { subject: EventSubject; login: string | null }) {
  const { toast } = useToast();
  const timeout = useTimeoutUserRequest();
  const ban = useBanUserRequest();
  const shoutout = useSendShoutoutRequest();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmingBan, setConfirmingBan] = useState(false);

  if (login === null) {
    return null;
  }

  const run = async (id: string, done: string, act: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await act();
      toast({ title: done });
      setConfirmingBan(false);
    } catch (error) {
      toast({ title: actionErrorMessage(error), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2" data-testid="user-popover-actions">
      <CapabilityAction platform={subject.platform} action="chat.shoutout">
        {({ disabled, reason }) => (
          <Button
            size="sm"
            variant="outline"
            className="w-full justify-start gap-2"
            disabled={disabled || busy !== null}
            title={reason ?? undefined}
            onClick={() => void run("shoutout", `Shouted out ${login}`, () => shoutout(login))}
          >
            <Megaphone className="h-4 w-4" />
            Shout out
          </Button>
        )}
      </CapabilityAction>
      <CapabilityAction platform={subject.platform} action="moderation.timeout">
        {({ disabled, reason }) => (
          <Button
            size="sm"
            variant="outline"
            className="w-full justify-start gap-2"
            disabled={disabled || busy !== null}
            title={reason ?? undefined}
            onClick={() =>
              void run("timeout", `Timed out ${login} for ${QUICK_TIMEOUT_LABEL}`, () =>
                timeout(login, QUICK_TIMEOUT_SECONDS)
              )
            }
          >
            <Timer className="h-4 w-4" />
            Time out {QUICK_TIMEOUT_LABEL}
          </Button>
        )}
      </CapabilityAction>
      <CapabilityAction platform={subject.platform} action="moderation.ban">
        {({ disabled, reason }) =>
          confirmingBan ? (
            <div className="space-y-2 rounded-md border border-destructive/50 p-2">
              <p className="text-xs">Ban {login} from chat until someone unbans them?</p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="destructive"
                  className="flex-1"
                  disabled={disabled || busy !== null}
                  onClick={() => void run("ban", `Banned ${login}`, () => ban(login))}
                >
                  Ban
                </Button>
                <Button size="sm" variant="outline" onClick={() => setConfirmingBan(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="w-full justify-start gap-2 text-destructive hover:text-destructive"
              disabled={disabled || busy !== null}
              title={reason ?? undefined}
              onClick={() => setConfirmingBan(true)}
            >
              <Gavel className="h-4 w-4" />
              Ban…
            </Button>
          )
        }
      </CapabilityAction>
    </div>
  );
}
