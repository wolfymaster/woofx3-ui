/** The registration token to send with a connect request; nothing when the field is closed or blank. */
export function registrationTokenArgs(value: string | null): { registrationToken?: string } {
  const registrationToken = value?.trim();
  return registrationToken ? { registrationToken } : {};
}

/** A server that needs a token refuses without saying so to the user, so the hint names the token either way. */
export function connectFailureMessage(token: string | null): string {
  return registrationTokenArgs(token).registrationToken
    ? "We couldn't connect to that server. Check the address and registration token and try again."
    : "We couldn't connect to that server. Check the address, and add a registration token if your server has one.";
}
