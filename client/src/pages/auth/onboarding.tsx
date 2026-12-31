import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { PLACEHOLDER_NAME } from "@convex/lib/firstRun";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import { Loader2, MonitorPlay, Server } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { AUTH_CARD_CLASS, AuthLayout } from "@/components/auth/auth-layout";
import { RegistrationTokenField } from "@/components/registration-token-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { actionErrorMessage } from "@/lib/action-error";
import { parseCheckoutReturn } from "@/lib/checkout-return";
import { IS_DESKTOP } from "@/lib/desktop";
import { useLogger } from "@/lib/logger-context";
import {
  ACCOUNT_PATH,
  enginesForOnboarding,
  NEW_ENGINE_PARAM,
  type OnboardingRoute,
  onboardingRoute,
  RECONNECT_PARAM,
  SELF_HOSTED_PARAM,
} from "@/lib/onboarding-route";
import { takeReferral } from "@/lib/referral-capture";
import { connectFailureMessage, registrationTokenArgs } from "@/lib/registration-token";
import { $currentInstanceId } from "@/lib/stores";
import { WebPlanStep } from "./onboarding-plans";
import { SelfHostedStep } from "./onboarding-self-hosted";

/**
 * Where a user sets up an engine, on the way to setup. The page asks one
 * question, how to run the engine, and makes nothing until it is answered: an
 * organization, an engine and a trial only ever follow a press, so someone who
 * only looks around (or only came to sponsor) is left a plain user. The form
 * is for an engine the user runs themselves, reached from the question, from a
 * link on the connect screen, or the only option on a deployment with no
 * managed engines.
 *
 * All state lives in Convex, so coming back here mid-build goes straight on to
 * wherever setup is.
 */
export default function Onboarding() {
  const logger = useLogger();
  const [, navigate] = useLocation();
  const search = useSearch();
  const { isAuthenticated } = useConvexAuth();

  const ensureFirstRun = useMutation(api.setup.ensureFirstRun);
  const ensureMyAccount = useMutation(api.accounts.ensureMyAccount);
  const captureReferral = useMutation(api.referrals.capture);
  const createInstance = useMutation(api.instances.create);
  const updateInstance = useMutation(api.instances.update);
  const registerInstance = useAction(api.registration.registerInstance);
  const managedEngines = useQuery(api.provisioning.isAvailable);
  const previewEngine = useQuery(api.previewEngine.get);
  const memberInstances = useQuery(api.instances.listForCurrentUser);
  const organizations = useQuery(api.organizations.mine, {});
  const checkoutReturn = parseCheckoutReturn(search);
  const confirmingCheckoutId = checkoutReturn.kind === "done" ? checkoutReturn.checkoutId : null;
  const wantsNewEngine = new URLSearchParams(search).has(NEW_ENGINE_PARAM);
  const wantsSelfHosted = !IS_DESKTOP && new URLSearchParams(search).has(SELF_HOSTED_PARAM);
  const instances = useMemo(
    () => memberInstances && enginesForOnboarding(memberInstances, wantsNewEngine || wantsSelfHosted),
    [memberInstances, wantsNewEngine, wantsSelfHosted]
  );

  // Held from the first render: leaving the page drops the query before the page itself goes.
  const [reconnectId] = useState(() => (IS_DESKTOP ? new URLSearchParams(search).get(RECONNECT_PARAM) : null));
  const reconnecting = memberInstances?.find((engine) => engine?._id === reconnectId && engine.hosting !== "managed");

  const [typedUrl, setInstanceUrl] = useState<string | null>(null);
  const instanceUrl = typedUrl ?? reconnecting?.url ?? "localhost:8080";
  const [registrationToken, setRegistrationToken] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [pairingFailed, setPairingFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choseManaged, setChoseManaged] = useState(false);
  const [chosePairedEngine, setChosePairedEngine] = useState(false);
  const started = useRef<OnboardingRoute | null>(null);

  const route =
    !isAuthenticated || instances === undefined || managedEngines === undefined || previewEngine === undefined
      ? null
      : reconnecting && !reconnecting.engineRegistered
        ? "own-engine-form"
        : onboardingRoute({
            instances,
            wantsOwnEngine: IS_DESKTOP && new URLSearchParams(search).has("external"),
            wantsSelfHosted,
            choseManaged,
            chosePairedEngine,
            hasPreviewEngine: previewEngine !== null,
            managedAvailable: managedEngines.available,
          });

  /** Connects a used engine again, keeping its name and everything on it. */
  async function reconnectEngine(engine: { _id: Id<"instances">; url: string }) {
    setError(null);
    setConnecting(true);
    try {
      const url = instanceUrl.trim();
      if (url !== engine.url) {
        await updateInstance({ instanceId: engine._id, url });
      }
      const result = await registerInstance({ instanceId: engine._id, ...registrationTokenArgs(registrationToken) });
      if (!result.ok) {
        logger.warn("Server refused registration", { error: result.error });
        setError(connectFailureMessage(registrationToken));
        return;
      }
      $currentInstanceId.set(engine._id);
      navigate("/", { replace: true });
    } catch (err) {
      logger.error("Could not reconnect the engine", { error: err });
      setError(actionErrorMessage(err));
    } finally {
      setConnecting(false);
    }
  }

  async function connectEngine(url: string): Promise<boolean> {
    setError(null);
    setConnecting(true);
    try {
      const accountId = await ensureMyAccount({});
      const instanceId = await createInstance({ accountId, name: PLACEHOLDER_NAME, url: url.trim() });
      const result = await registerInstance({ instanceId, ...registrationTokenArgs(registrationToken) });
      if (!result.ok) {
        logger.warn("Server refused registration", { error: result.error });
        setError(connectFailureMessage(registrationToken));
        return false;
      }
      $currentInstanceId.set(instanceId);
      navigate("/setup", { replace: true });
      return true;
    } catch (err) {
      logger.error("Could not connect the engine", { error: err });
      setError(connectFailureMessage(registrationToken));
      return false;
    } finally {
      setConnecting(false);
    }
  }

  useEffect(() => {
    const code = isAuthenticated ? takeReferral() : null;
    if (code !== null) {
      captureReferral({ code }).catch((err: unknown) => logger.warn("Could not record the referral", { error: err }));
    }
  }, [isAuthenticated, captureReferral, logger]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: each route starts once, guarded by `started`.
  useEffect(() => {
    if (route === "setup" && reconnecting) {
      $currentInstanceId.set(reconnecting._id);
      navigate("/", { replace: true });
      return;
    }
    if (route === "setup" && instances) {
      const current =
        instances.find((instance) => instance.engineRegistered) ??
        instances.find((instance) => instance.hosting === "managed") ??
        instances[0];
      $currentInstanceId.set(current._id);
      navigate("/setup", { replace: true });
      return;
    }
    if (
      started.current === route ||
      route === null ||
      route === "own-engine-form" ||
      route === "self-hosted" ||
      route === "choose"
    ) {
      return;
    }
    started.current = route;
    if (route === "paired-engine" && previewEngine) {
      setInstanceUrl(previewEngine.url);
      void connectEngine(previewEngine.url).then((connected) => setPairingFailed(!connected));
      return;
    }
    ensureFirstRun({})
      .then((instanceId) => {
        $currentInstanceId.set(instanceId);
        navigate("/setup/connect", { replace: true });
      })
      .catch((err: unknown) => {
        logger.error("Could not prepare setup", { error: err });
        setError("Something went wrong getting you set up. Reload the page to try again.");
      });
  }, [route, instances, reconnecting, previewEngine, ensureFirstRun, navigate, logger]);

  // On the web the plan comes first; an organization that already has one (a trial or a payment) goes on to the engine.
  const hasPlan = organizations?.some((org) => org.subscription !== null) ?? false;
  useEffect(() => {
    if (!IS_DESKTOP && route === "choose" && hasPlan && confirmingCheckoutId === null) {
      setChoseManaged(true);
    }
  }, [route, hasPlan, confirmingCheckoutId]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (reconnecting) {
      await reconnectEngine(reconnecting);
      return;
    }
    await connectEngine(instanceUrl);
  }

  function chooseOwnEngine() {
    const params = new URLSearchParams(search);
    params.set("external", "1");
    navigate(`/auth/onboarding?${params}`);
  }

  if (!isAuthenticated) {
    return null;
  }

  const wide = route === "choose" && !IS_DESKTOP;
  const showForm = route === "own-engine-form" || (route === "paired-engine" && pairingFailed);

  const cardClass = IS_DESKTOP ? undefined : AUTH_CARD_CLASS;

  const body = (
    <>
      {route === "choose" && !error && !IS_DESKTOP && (
        <WebPlanStep
          confirmingCheckoutId={confirmingCheckoutId}
          organizations={organizations}
          onStartTrial={() => setChoseManaged(true)}
          onPaid={() => setChoseManaged(true)}
          onGiveUp={() => navigate("/auth/onboarding", { replace: true })}
          hasPreviewEngine={previewEngine !== null && previewEngine !== undefined}
          onUsePreviewEngine={() => setChosePairedEngine(true)}
        />
      )}

      {route === "choose" && !error && IS_DESKTOP && (
        <Card className={cardClass}>
          <CardHeader>
            <CardTitle>Set up woofx3</CardTitle>
            <CardDescription>woofx3 runs your alerts, overlays and chat commands.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {managedEngines?.available && (
              <Button
                className="w-full"
                onClick={() => setChoseManaged(true)}
                data-testid="button-choose-managed-engine"
              >
                Let woofx3 run it for you
              </Button>
            )}
            {previewEngine && (
              <Button
                className="w-full"
                variant={managedEngines?.available ? "outline" : "default"}
                onClick={() => setChosePairedEngine(true)}
                data-testid="button-connect-preview-engine"
              >
                Use this preview&apos;s woofx3
              </Button>
            )}
            <Button
              className="w-full"
              variant="outline"
              onClick={chooseOwnEngine}
              data-testid="button-choose-own-engine"
            >
              I run my own server
            </Button>
          </CardContent>
        </Card>
      )}

      {route === "self-hosted" && <SelfHostedStep />}

      {!showForm && route !== "choose" && route !== "self-hosted" && !error && (
        <output className="flex justify-center py-6" aria-label="Getting you set up">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </output>
      )}

      {!showForm && error && <p className="text-sm text-destructive text-center">{error}</p>}

      {showForm && (
        <Card className={cardClass}>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-muted">
                <Server className="h-5 w-5" />
              </div>
              <div>
                <CardTitle>{reconnecting ? `Reconnect ${reconnecting.name}` : "Connect your server"}</CardTitle>
                <CardDescription>
                  {reconnecting
                    ? "It lost its connection. Everything on it is kept."
                    : "Use a server you run yourself instead of woofx3's."}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="instance-url">Server address</Label>
                <Input
                  id="instance-url"
                  value={instanceUrl}
                  onChange={(event) => setInstanceUrl(event.target.value)}
                  placeholder="localhost:8080"
                  className="mt-1 font-mono"
                  required
                />
                <p className="text-xs text-muted-foreground mt-1">Where your server runs, like localhost:8080.</p>
              </div>
              <RegistrationTokenField value={registrationToken} onChange={setRegistrationToken} />

              {error && <p className="text-sm text-destructive">{error}</p>}

              <Button type="submit" className="w-full" disabled={connecting} data-testid="button-connect-engine">
                {connecting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                {connecting ? "Connecting…" : "Connect"}
              </Button>

              {managedEngines?.available && !reconnecting && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setChoseManaged(true);
                  }}
                  className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
                  data-testid="button-create-managed-engine"
                >
                  Don&apos;t have one? Let woofx3 run it for you
                </button>
              )}
            </form>
          </CardContent>
        </Card>
      )}

      {!IS_DESKTOP && route !== "self-hosted" && (
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Not now?{" "}
          <Link href={ACCOUNT_PATH} className="underline" data-testid="link-go-to-account">
            Go to my account
          </Link>
        </p>
      )}
    </>
  );

  if (!IS_DESKTOP) {
    return <AuthLayout width={wide ? "wide" : "narrow"}>{body}</AuthLayout>;
  }
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="flex items-center justify-center gap-3 mb-8">
          <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary text-primary-foreground">
            <MonitorPlay className="h-5 w-5" />
          </div>
          <span className="font-bold text-2xl tracking-tight">woofx3</span>
        </div>
        {body}
      </div>
    </div>
  );
}
