import { api } from "@convex/_generated/api";
import { oauthErrorMessage } from "@convex/lib/oauthErrors";
import type { WaiverView } from "@convex/lib/twitchWaiver";
import { useAction } from "convex/react";
import { useCallback, useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { StatusBanner } from "@/billing/status-banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { actionErrorMessage } from "@/lib/action-error";
import { useLogger } from "@/lib/logger-context";
import { useOrganization } from "./organization-context";
import { PLANS_PATH } from "./portal-pages";
import { showsWaiverOffer, WAIVER_RETURN_TEXT, WAIVER_TEXT } from "./twitch-waiver-view";

const RETURN_PARAM = "twitch_waiver";
const ERROR_PARAM = "error";

/** How the Twitch consent page sent the person back: connected, or a failure with a code. */
function useWaiverReturn(): { linked: boolean; error: string | null } {
  const search = new URLSearchParams(useSearch());
  const [, navigate] = useLocation();
  const outcome = search.get(RETURN_PARAM);
  const code = search.get(ERROR_PARAM);
  useEffect(() => {
    if (outcome !== null) {
      navigate(PLANS_PATH, { replace: true });
    }
  }, [outcome, navigate]);
  return {
    linked: outcome === "linked",
    error: outcome === "error" ? oauthErrorMessage(code, "Twitch") : null,
  };
}

/**
 * The Twitch-subscriber waiver of the Basic plan: whether this organization's
 * Basic months are free, and the one-time connection that makes them so.
 * Renders nothing where the deployment waives nothing, the organization is on
 * another plan, or the plane cannot be reached.
 */
export function TwitchWaiverCard() {
  const { organization } = useOrganization();
  const { accountId } = organization;
  const read = useAction(api.billingWaiver.read);
  const startLink = useAction(api.billingWaiver.startLink);
  const unlink = useAction(api.billingWaiver.unlink);
  const logger = useLogger();
  const returned = useWaiverReturn();
  const [view, setView] = useState<WaiverView | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    read({ accountId }).then(
      (answer) => current && setView(answer),
      (error: unknown) => logger.warn("Could not read the Twitch waiver", { error, accountId })
    );
    return () => {
      current = false;
    };
  }, [read, accountId, logger]);

  const connect = useCallback(async () => {
    setBusy(true);
    try {
      const { authorizeUrl } = await startLink({
        accountId,
        redirectTo: PLANS_PATH,
        appOrigin: window.location.origin,
      });
      window.location.assign(authorizeUrl);
    } catch (error) {
      toast({
        title: "Couldn't start connecting Twitch",
        description: actionErrorMessage(error),
        variant: "destructive",
      });
      setBusy(false);
    }
  }, [startLink, accountId]);

  const disconnect = useCallback(async () => {
    setBusy(true);
    try {
      setView(await unlink({ accountId }));
    } catch (error) {
      toast({ title: "Couldn't disconnect Twitch", description: actionErrorMessage(error), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }, [unlink, accountId]);

  if (!showsWaiverOffer(view)) {
    return null;
  }
  const text = WAIVER_TEXT[view.status];
  return (
    <Card data-testid="card-twitch-waiver">
      <CardHeader>
        <CardTitle>{text.title}</CardTitle>
        <CardDescription data-testid="text-twitch-waiver">{text.body}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {returned.error === null ? null : (
          <StatusBanner tone="danger">
            <span data-testid="text-twitch-waiver-error">{returned.error}</span>
          </StatusBanner>
        )}
        {returned.linked ? (
          <p className="text-sm" data-testid="text-twitch-waiver-linked">
            {WAIVER_RETURN_TEXT.linked}
          </p>
        ) : null}
        {view.status === "not_linked" ? (
          <p className="text-sm text-muted-foreground">
            We only ask Twitch whether you subscribe. We never see your password or post anything for you.
          </p>
        ) : null}
        <div className="flex gap-2">
          {text.connectLabel === null ? null : (
            <Button disabled={busy} onClick={connect} data-testid="button-connect-twitch-waiver">
              {text.connectLabel}
            </Button>
          )}
          {text.canDisconnect ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={disconnect}
              data-testid="button-disconnect-twitch-waiver"
            >
              Disconnect Twitch
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
