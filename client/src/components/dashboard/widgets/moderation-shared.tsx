import type { AccessStatus } from "@woofx3/api/action-access";
import type { ReactNode } from "react";
import { TwitchConnectNotice } from "@/components/common/twitch-connect-notice";

const PERMISSION_NAMES = {
  addBlockedTerm: "block terms",
  removeBlockedTerm: "remove blocked terms",
  timeout: "time out users",
  ban: "ban and unban",
  chatSettings: "change chat modes",
} as const;

/** Why a section's controls are disabled, or nothing when they are enabled or left out. */
export function CapabilityNote({
  status,
  capability,
}: {
  status: AccessStatus | null;
  capability: keyof typeof PERMISSION_NAMES;
}) {
  const action = PERMISSION_NAMES[capability];
  const testId = `moderation-note-${capability}`;
  if (status === "needs-reconnect") {
    return (
      <div data-testid={testId}>
        <TwitchConnectNotice to={action} reconnect />
      </div>
    );
  }
  if (status === "not-linked") {
    return (
      <div data-testid={testId}>
        <TwitchConnectNotice to="use this" />
      </div>
    );
  }
  if (status === "unavailable") {
    return (
      <p className="text-xs text-muted-foreground" data-testid={testId}>
        Twitch is not connected to the engine right now.
      </p>
    );
  }
  return null;
}

export function SectionHeading({ children }: { children: ReactNode }) {
  return <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{children}</span>;
}
