import { Email } from "@convex-dev/auth/providers/Email";
import { cryptoRandomInt, hashVerificationCode, verificationMailerFromEnv } from "./emailVerification";

export const PASSWORD_RESET = {
  /** The maintenance API template that carries the code; it must exist there and be mapped to an ESP template. */
  template: "password-reset-code",
  codeLength: 8,
  codeTtlMs: 15 * 60 * 1000,
} as const;

/** Convex Auth's `reset` provider for the password flow: mails a numeric code the user types back with a new password. */
export function passwordResetProvider() {
  return Email({
    id: "password-reset",
    maxAge: PASSWORD_RESET.codeTtlMs / 1000,
    generateVerificationToken: async () => {
      let code = "";
      for (let i = 0; i < PASSWORD_RESET.codeLength; i++) {
        code += String(cryptoRandomInt(10));
      }
      return code;
    },
    sendVerificationRequest: async ({ identifier, token }) => {
      const mailer = verificationMailerFromEnv(process.env, PASSWORD_RESET);
      if (mailer === null) {
        throw new Error("password reset email is unavailable: no email service credentials");
      }
      await mailer.sendCode({
        to: identifier,
        code: token,
        idempotencyKey: `password-reset:${await hashVerificationCode(identifier, token)}`,
      });
    },
  });
}
