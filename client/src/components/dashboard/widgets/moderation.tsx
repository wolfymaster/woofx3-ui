import { Loader2, ShieldAlert } from "lucide-react";
import { TwitchConnectNotice } from "@/components/common/twitch-connect-notice";
import { useEngineGateway } from "@/engine/context";
import { useActionAccess } from "@/engine/hooks/use-action-access";
import { BlockedTermsSection } from "./moderation-blocked-terms";
import { ChatLockdownSection } from "./moderation-chat-lockdown";
import { UserActionsSection } from "./moderation-user-actions";

// Everything a streamer with no active mods needs when a spammer shows up:
// block the phrase, deal with the user, lock chat down. Ordered by how fast
// each has to happen, and every section says why it is disabled rather than
// failing on click.

export function ModerationWidget() {
  const facts = useEngineGateway().session.useAccessFacts();
  const addTerm = useActionAccess("twitch", "moderation.blockedTerms.add") ?? null;
  const removeTerm = useActionAccess("twitch", "moderation.blockedTerms.remove") ?? null;
  const timeout = useActionAccess("twitch", "moderation.timeout") ?? null;
  const ban = useActionAccess("twitch", "moderation.ban") ?? null;
  const chatSettings = useActionAccess("twitch", "moderation.chatSettings") ?? null;

  if (facts === undefined) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (facts === null || timeout === null || timeout === "not-linked") {
    return (
      <div className="flex h-full flex-col items-center justify-center p-4 text-center">
        <ShieldAlert className="mb-3 h-8 w-8 text-muted-foreground/50" />
        {facts === null || timeout === null ? (
          <p className="text-sm text-muted-foreground">Moderation is not available here.</p>
        ) : (
          <TwitchConnectNotice to="moderate chat" />
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-4 overflow-auto p-3">
        <BlockedTermsSection addStatus={addTerm} removeStatus={removeTerm} />
        <UserActionsSection timeoutStatus={timeout} banStatus={ban} />
        <ChatLockdownSection status={chatSettings} />
      </div>
    </div>
  );
}
