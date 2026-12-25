// Mail about an account that is not a one-time code: an invitation to a team, and a notice that a password changed.
// Messages are queued as transactional email through the maintenance API; the template names must exist there and be
// mapped to an ESP template that takes the same variables.

export const EMAIL_REQUEST_TIMEOUT_MS = 10_000;

export const ACCOUNT_EMAIL_TEMPLATES = {
  invitation: "account-org-invitation",
  passwordChanged: "account-password-changed",
} as const;

export type EmailVariables = Record<string, string | number>;

export interface EmailMessage {
  template: string;
  to: string;
  variables: EmailVariables;
  /** The organization the message is about, so operators find it in that organization's email history. */
  accountId?: string;
  /** The person the message is about, likewise, whatever address they have later. */
  userRef?: string;
  /** A repeat of the same key queues nothing new, so a retried request cannot mail twice. */
  idempotencyKey: string;
}

export class MaintenanceAccountMailer {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const response = await fetch(`${this.baseUrl}/v1/email/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": message.idempotencyKey,
      },
      body: JSON.stringify({
        template: message.template,
        to: message.to,
        variables: message.variables,
        accountId: message.accountId,
        userRef: message.userRef,
      }),
      signal: AbortSignal.timeout(EMAIL_REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`the email service answered ${response.status}`);
    }
  }
}

/**
 * The deployment's mailer, or null when it has no email service credentials.
 * The key needs the `email:send` scope; `MAINTENANCE_EMAIL_KEY` wins over the shared `MAINTENANCE_API_KEY`.
 */
export function accountMailerFromEnv(env: Record<string, string | undefined>): MaintenanceAccountMailer | null {
  const baseUrl = env.MAINTENANCE_API_URL;
  const apiKey = env.MAINTENANCE_EMAIL_KEY || env.MAINTENANCE_API_KEY;
  if (!baseUrl || !apiKey) {
    return null;
  }
  return new MaintenanceAccountMailer(baseUrl.replace(/\/+$/, ""), apiKey);
}

export type InviteRole = "admin" | "member";

const INVITE_ROLE_NAMES: Record<InviteRole, string> = { admin: "an admin", member: "a member" };

export function invitationMessage(request: {
  to: string;
  accountId: string;
  token: string;
  siteUrl: string;
  inviterName: string;
  engineName: string;
  role: InviteRole;
}): EmailMessage {
  return {
    template: ACCOUNT_EMAIL_TEMPLATES.invitation,
    to: request.to,
    variables: {
      inviterName: request.inviterName,
      orgName: request.engineName,
      roleName: INVITE_ROLE_NAMES[request.role],
      inviteUrl: `${request.siteUrl}/auth/accept-invite?token=${encodeURIComponent(request.token)}`,
    },
    accountId: request.accountId,
    idempotencyKey: `org-invitation:${request.token}`,
  };
}

export function passwordChangedMessage(request: {
  to: string;
  userId: string;
  siteUrl: string;
  changedAtMs: number;
}): EmailMessage {
  return {
    template: ACCOUNT_EMAIL_TEMPLATES.passwordChanged,
    to: request.to,
    variables: { resetUrl: `${request.siteUrl}/auth/forgot-password` },
    userRef: request.userId,
    idempotencyKey: `password-changed:${request.userId}:${request.changedAtMs}`,
  };
}
