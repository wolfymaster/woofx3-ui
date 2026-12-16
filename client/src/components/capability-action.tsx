import type { AccessStatus, ActionId } from "@woofx3/api/action-access";
import type { PlatformId } from "@woofx3/api/platform-gateway.gen";
import type { ReactNode } from "react";
import { Link } from "wouter";
import { useActionAccess } from "@/engine/hooks/use-action-access";

/** Where a viewer connects or reconnects a platform account. */
const CONNECT_PATH = "/admin/integrations";

const DISABLED_REASONS: Record<Exclude<AccessStatus, "ready" | "not-allowed" | "unsupported">, string> = {
  "not-linked": "Connect your account to use this.",
  "needs-reconnect": "Reconnect your account to grant the missing permission.",
  unavailable: "This platform is not connected to the engine right now.",
};

/** Whether a control is left out: the caller may not, the platform cannot, or the facts are not known. */
export function isHiddenAccess(status: AccessStatus | null): status is null | "not-allowed" | "unsupported" {
  return status === null || status === "not-allowed" || status === "unsupported";
}

export interface CapabilityActionState {
  disabled: boolean;
  /** Why the control is disabled; null when it is not. */
  reason: string | null;
}

export interface CapabilityActionViewProps {
  /** Null while the facts are not known. */
  status: AccessStatus | null;
  /** Renders the control from the state it must take. */
  children: (state: CapabilityActionState) => ReactNode;
}

export interface CapabilityActionProps extends Omit<CapabilityActionViewProps, "status"> {
  platform: PlatformId;
  action: ActionId;
}

/**
 * Renders an action control the way the policy says: hidden when the caller
 * may not or the platform cannot, disabled with a way to fix it when the
 * account needs connecting, disabled with the reason when the platform is
 * down, and enabled otherwise.
 */
export function CapabilityAction({ platform, action, children }: CapabilityActionProps) {
  return <CapabilityActionView status={useActionAccess(platform, action) ?? null}>{children}</CapabilityActionView>;
}

export function CapabilityActionView({ status, children }: CapabilityActionViewProps) {
  if (isHiddenAccess(status)) {
    return null;
  }
  if (status === "ready") {
    return <>{children({ disabled: false, reason: null })}</>;
  }
  const reason = DISABLED_REASONS[status];
  const fixable = status === "not-linked" || status === "needs-reconnect";
  return (
    <>
      {children({ disabled: true, reason })}
      {fixable ? (
        <Link href={CONNECT_PATH} className="text-primary text-xs underline-offset-2 hover:underline">
          {reason}
        </Link>
      ) : null}
    </>
  );
}
