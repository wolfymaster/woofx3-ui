import { api } from "@convex/_generated/api";
import { useMutation } from "convex/react";
import { Loader2, Server } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { AUTH_CARD_CLASS } from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useLogger } from "@/lib/logger-context";
import { ACCOUNT_PATH } from "@/lib/onboarding-route";

/** The way past the plans for someone who runs woofx3 themselves. It is worded and drawn as no plan at all. */
export function RegisterSelfHostedLink({ href }: { href: string }) {
  return (
    <p className="text-center text-sm text-muted-foreground">
      Running woofx3 on your own server?{" "}
      <Link
        href={href}
        className="text-foreground underline underline-offset-4"
        data-testid="link-register-self-hosted"
      >
        Register self-hosted
      </Link>
    </p>
  );
}

/** Makes the account with no plan, trial or engine, then opens it. Their server is connected from there. */
export function SelfHostedStep() {
  const logger = useLogger();
  const [, navigate] = useLocation();
  const registerSelfHosted = useMutation(api.accounts.registerSelfHosted);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function register() {
    setBusy(true);
    setFailed(false);
    try {
      await registerSelfHosted({});
      navigate(ACCOUNT_PATH, { replace: true });
    } catch (error) {
      logger.error("Could not register a self-hosted account", { error });
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Card className={AUTH_CARD_CLASS} data-testid="screen-self-hosted">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Server className="h-5 w-5" />
          Register self-hosted
        </CardTitle>
        <CardDescription>
          You run woofx3 on your own server. There is no plan to choose and no trial to start.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Next, connect your server from your account. You can add a woofx3 we run for you at any time.
        </p>
        {failed && <p className="text-sm text-destructive">Something went wrong. Try again.</p>}
        <Button className="w-full" disabled={busy} onClick={register} data-testid="button-register-self-hosted">
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Continue to my account
        </Button>
        <Link
          href="/auth/onboarding"
          className="block text-center text-xs text-muted-foreground hover:text-foreground"
          data-testid="link-hosted-instead"
        >
          Let woofx3 run it for me instead
        </Link>
      </CardContent>
    </Card>
  );
}
