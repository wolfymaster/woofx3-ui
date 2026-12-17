import { refusalReason } from "@woofx3/api/rpc";

/**
 * The text shown to a user when the registration handshake throws: the
 * engine's own sentence for a refusal (the marker is for code, not people),
 * the raw message for anything else.
 */
export function registrationFailureMessage(err: unknown): string {
  const reason = refusalReason(err);
  if (reason !== null) {
    return reason;
  }
  return err instanceof Error ? err.message : String(err);
}

/** The rule the maintenance API holds registration tokens to: 32 to 256 characters of `[A-Za-z0-9_-]`. */
const REGISTRATION_TOKEN = /^[A-Za-z0-9_-]{32,256}$/;

export function isRegistrationToken(value: string): boolean {
  return REGISTRATION_TOKEN.test(value);
}
