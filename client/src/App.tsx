import { DESKTOP_SIGN_IN_PAGE_PATH } from "@convex/lib/twitchSignIn";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { useConvexAuth } from "convex/react";
import { Loader2 } from "lucide-react";
import { lazy, Suspense, useEffect } from "react";
import { Route, Switch, useLocation, useSearch } from "wouter";
import {
  AlertBuilderSwitch,
  AlertHistorySwitch,
  AlertLookSwitch,
  AlertRunSwitch,
  AlertsSwitch,
  CommandEditorSwitch,
  MacroActionSwitch,
  ResourceKindSwitch,
  WorkflowRunSwitch,
  WorkflowsSwitch,
} from "@/components/alerts/alerts-switch";
import { SignUpTracker } from "@/components/analytics/sign-up-tracker";
import { SessionHint } from "@/components/auth/session-hint";
import { ErrorBoundary } from "@/components/error-boundary";
import { AccountViewerName } from "@/components/layout/account-viewer-name";
import { AdminOnly } from "@/components/layout/admin-only";
import { BroadcastShell } from "@/components/layout/broadcast-shell";
import { USER_PAGE_PATH } from "@/components/layout/nav-config";
import { OnboardingGuard } from "@/components/layout/onboarding-guard";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { hostedEngineGateway, InstanceEngineScope } from "@/engine/boot/hosted";
import { EngineGatewayProvider } from "@/engine/context";
import { AdminAccessProvider } from "@/lib/admin-access";
import {
  ALERT_BUILDER_ROUTE,
  ALERT_HISTORY_ROUTE,
  ALERT_LIBRARY_EDITOR_ROUTE,
  ALERT_LOOK_ROUTE,
} from "@/lib/alert-editor-route";
import { ALERT_GROUPS_PATH, LEGACY_ALERT_GROUPS_PATH, legacyAlertGroupsRedirect } from "@/lib/alert-groups-route";
import { ALERT_RUN_ROUTE } from "@/lib/alert-run-route";
import { MODERATION_PATH } from "@/lib/chat-moderation-form";
import {
  COMMAND_EDITOR_ROUTE,
  COMMAND_GROUP_EDITOR_ROUTE,
  COMMAND_GROUP_NEW_ROUTE,
  COMMAND_GROUPS_PATH,
  COMMAND_NEW_ROUTE,
} from "@/lib/command-editor-route";
import { IS_DESKTOP } from "@/lib/desktop";
import { FeatureSourceProvider } from "@/lib/feature-source";
import { FEEDBACK_EDIT_ROUTE, FEEDBACK_NEW_PATH, FEEDBACK_PATH, FEEDBACK_POST_ROUTE } from "@/lib/feedback";
import { hostedAdminAccess } from "@/lib/hosted-admin-access";
import { hostedFeatureSource } from "@/lib/hosted-feature-source";
import { hostedMarketplaceMode } from "@/lib/hosted-marketplace-mode";
import { MACRO_ACTION_PATH } from "@/lib/macro-action";
import { MarketplaceModeProvider } from "@/lib/marketplace-mode";
import {
  LEGACY_INSTALLED_MODULE_ROUTE,
  LEGACY_INSTALLED_PATH,
  LEGACY_MODULES_PATH,
  LEGACY_MODULES_ROUTE,
  legacyModulesRedirect,
  MARKETPLACE_BROWSE_ROUTE,
  MARKETPLACE_UPLOAD_PATH,
  MODULE_SETTINGS_ROUTE,
  MODULES_MODULE_ROUTE,
  MODULES_PATH,
} from "@/lib/marketplace-route";
import { builtInKindRoutes } from "@/lib/resource-kind-route";
import { STREAM_RECAP_ROUTE, STREAM_RECAPS_PATH } from "@/lib/stream-recap-route";
import { WORKFLOW_RUN_ROUTE } from "@/lib/workflow-run-route";
import { SPONSOR_START_PATH } from "@/sponsorship/sponsorship-text";
import { convexClient as convex } from "./lib/convexClient";

const AdminAppearance = lazy(() => import("@/pages/admin/appearance"));
const AdminBackup = lazy(() => import("@/pages/admin/backup"));
const AdminEngine = lazy(() => import("@/pages/admin/engine"));
const AdminIntegrations = lazy(() => import("@/pages/admin/integrations"));
const AdminStorage = lazy(() => import("@/pages/admin/storage"));
const LibraryAlertEditor = lazy(() => import("@/pages/library-alert-editor"));
const AlertGroups = lazy(() => import("@/pages/alert-groups"));
const Assets = lazy(() => import("@/pages/assets"));
const AcceptInvite = lazy(() => import("@/pages/auth/accept-invite"));
const Login = lazy(() => import("@/pages/auth/login"));
const ForgotPassword = lazy(() => import("@/pages/auth/forgot-password"));
const Onboarding = lazy(() => import("@/pages/auth/onboarding"));
const Register = lazy(() => import("@/pages/auth/register"));
const TwitchCallback = lazy(() => import("@/pages/auth/twitch-callback"));
const TwitchDesktopSignIn = lazy(() => import("@/pages/auth/twitch-desktop"));
const CommandGroupEditor = lazy(() => import("@/pages/command-group-editor"));
const Commands = lazy(() => import("@/pages/commands"));
const Moderation = lazy(() => import("@/pages/moderation"));
const Dashboard = lazy(() => import("@/pages/dashboard"));
const Feedback = lazy(() => import("@/pages/feedback"));
const FeedbackNew = lazy(() => import("@/pages/feedback-new"));
const FeedbackPost = lazy(() => import("@/pages/feedback-post"));
const FeedbackEdit = lazy(() => import("@/pages/feedback-edit"));
const Learning = lazy(() => import("@/pages/learning"));
const Logs = lazy(() => import("@/pages/logs"));
const MarketplaceSection = lazy(() => import("@/pages/marketplace-section"));
const ModuleInstall = lazy(() => import("@/pages/module-install"));
const Modules = lazy(() => import("@/pages/modules"));
const NotFound = lazy(() => import("@/pages/not-found"));
const Scenes = lazy(() => import("@/pages/scenes"));
const Setup = lazy(() => import("@/pages/setup"));
const StreamRecap = lazy(() => import("@/pages/stream-recap"));
const StreamRecaps = lazy(() => import("@/pages/stream-recaps"));
const Supporters = lazy(() => import("@/pages/supporters"));
const Team = lazy(() => import("@/pages/team"));
const TeamInvite = lazy(() => import("@/pages/team-invite"));
const ProfileSettings = lazy(() => import("@/pages/settings/profile"));
const UserPage = lazy(() => import("@/pages/user-page"));

// In the desktop app, signing in makes the computer the instance's companion.
// IS_DESKTOP is a build constant, so the web build carries none of it.
const DesktopAppLink = IS_DESKTOP ? lazy(() => import("@/desktop/AppLink")) : null;
const DesktopRelayWatch = IS_DESKTOP ? lazy(() => import("@/desktop/RelayWatch")) : null;
const DesktopLocalConnectionsGuide = IS_DESKTOP ? lazy(() => import("@/desktop/LocalConnectionsGuide")) : null;

// The account portal is web only: the desktop app never shows
// billing, so its build carries no /account route (account-portal/boundary.test.ts).
const AccountPortal = IS_DESKTOP ? null : lazy(() => import("@/account-portal/AccountPortal"));
// /sponsor/start is web only for the same reason (account-portal/boundary.test.ts).
const SponsorStart = IS_DESKTOP ? null : lazy(() => import("@/sponsorship/SponsorStart"));
/** `/account` and every path under it. */
const ACCOUNT_PORTAL_ROUTE = /^\/account(?:\/.*)?$/;

function SplashScreen() {
  return (
    <div className="h-screen w-full flex items-center justify-center bg-background">
      <div className="text-center">
        <Loader2 className="h-8 w-8 mx-auto animate-spin text-muted-foreground mb-4" />
        <p className="text-sm text-muted-foreground">Loading...</p>
      </div>
    </div>
  );
}

// Fills only the content area, so the shell stays mounted while a page chunk loads.
function PageLoading() {
  return (
    <div className="h-full w-full flex items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

// The error boundary sits outside the Suspense so a page chunk that fails to
// load (a stale deploy whose hashed chunk is gone) is caught here, not above the shell.
function PageBoundary({ resetKey, children }: { resetKey: string; children: React.ReactNode }) {
  return (
    <ErrorBoundary resetKey={resetKey}>
      <Suspense fallback={<PageLoading />}>{children}</Suspense>
    </ErrorBoundary>
  );
}

// Redirects unauthenticated users to login
function AuthGuard({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      const current = window.location.pathname + window.location.search;
      const nextParam = current === "/" ? "" : `?next=${encodeURIComponent(current)}`;
      navigate(`/auth/login${nextParam}`);
    }
  }, [isAuthenticated, isLoading, navigate]);

  if (isLoading) return <SplashScreen />;
  if (!isAuthenticated) return null;
  return <>{children}</>;
}

/**
 * `/u/<slug>` is the public user page, a separate app the server answers
 * (deploy/Caddyfile), so an in-app link there reloads to fetch it. A dashboard
 * that was itself loaded at `/u/` was served there by mistake; it shows
 * not-found instead of reloading forever.
 */
const USER_PAGE_PREFIX = "/u/";
const LOADED_AT_USER_PAGE = window.location.pathname.startsWith(USER_PAGE_PREFIX);

function UserPageHandoff() {
  useEffect(() => {
    if (!LOADED_AT_USER_PAGE) {
      window.location.reload();
    }
  }, []);
  if (!LOADED_AT_USER_PAGE) {
    return null;
  }
  return (
    <Suspense fallback={null}>
      <NotFound />
    </Suspense>
  );
}

/** Legacy `/settings/:tab` values that still map onto an Admin screen. */
const ADMIN_PATHS = new Set(["engine", "integrations", "storage", "appearance"]);

// Wouter has no <Redirect> component; navigate in an effect instead.
function Redirect({ to }: { to: string }) {
  const [, navigate] = useLocation();

  useEffect(() => {
    navigate(to, { replace: true });
  }, [navigate, to]);

  return null;
}

/** An old `/modules` or `/marketplace/installed` path, forwarded into the Modules group (see `legacyModulesRedirect`). */
function LegacyModulesRedirect({ params }: { params: { rest?: string } }) {
  return <Redirect to={legacyModulesRedirect(params.rest, useSearch())} />;
}

/** An old `/stream/alerts/groups` path, forwarded to the Alert Groups pages (see `legacyAlertGroupsRedirect`). */
function LegacyAlertGroupsRedirect() {
  const [location] = useLocation();
  return <Redirect to={legacyAlertGroupsRedirect(location)} />;
}

function AppRoutes() {
  const [location] = useLocation();

  return (
    <Switch>
      {/* Auth routes — accessible without authentication */}
      <Route path="/auth/login" component={Login} />
      <Route path="/auth/forgot-password" component={ForgotPassword} />
      <Route path="/auth/register" component={Register} />
      <Route path="/auth/twitch/callback" component={TwitchCallback} />
      <Route path={DESKTOP_SIGN_IN_PAGE_PATH} component={TwitchDesktopSignIn} />
      <Route path="/auth/accept-invite" component={AcceptInvite} />
      <Route path="/auth/onboarding">
        <AuthGuard>
          <Onboarding />
        </AuthGuard>
      </Route>
      <Route path="/setup/:step?">
        <AuthGuard>
          <InstanceEngineScope>
            <Setup />
          </InstanceEngineScope>
        </AuthGuard>
      </Route>
      <Route path={`${USER_PAGE_PREFIX}*`} component={UserPageHandoff} />

      {/* Outside BroadcastShell: the portal has its own slim layout and needs no engine. */}
      {AccountPortal && (
        <Route path={ACCOUNT_PORTAL_ROUTE}>
          <AuthGuard>
            <PageBoundary resetKey={location}>
              <AccountPortal />
            </PageBoundary>
          </AuthGuard>
        </Route>
      )}

      {SponsorStart && (
        <Route path={SPONSOR_START_PATH}>
          <AuthGuard>
            <PageBoundary resetKey={location}>
              <SponsorStart />
            </PageBoundary>
          </AuthGuard>
        </Route>
      )}

      {/* Protected app routes */}
      <Route>
        <AuthGuard>
          <InstanceEngineScope>
            <BroadcastShell>
              <OnboardingGuard>
                <PageBoundary resetKey={location}>
                  <Switch>
                    <Route path="/" component={Dashboard} />

                    {/* Stream section */}
                    <Route path="/stream">
                      <Redirect to="/stream/alerts" />
                    </Route>
                    <Route path={ALERT_GROUPS_PATH} component={AlertGroups} />
                    <Route path={`${ALERT_GROUPS_PATH}/*`} component={AlertGroups} />
                    <Route path={LEGACY_ALERT_GROUPS_PATH} component={LegacyAlertGroupsRedirect} />
                    <Route path={`${LEGACY_ALERT_GROUPS_PATH}/*`} component={LegacyAlertGroupsRedirect} />
                    <Route path="/stream/alerts" component={AlertsSwitch} />
                    <Route path="/stream/alerts/*" component={AlertsSwitch} />
                    <Route path={ALERT_HISTORY_ROUTE} component={AlertHistorySwitch} />
                    <Route path={ALERT_BUILDER_ROUTE} component={AlertBuilderSwitch} />
                    <Route path={ALERT_LOOK_ROUTE} component={AlertLookSwitch} />
                    <Route path={MACRO_ACTION_PATH} component={MacroActionSwitch} />
                    <Route path={ALERT_LIBRARY_EDITOR_ROUTE} component={LibraryAlertEditor} />
                    <Route path={ALERT_RUN_ROUTE} component={AlertRunSwitch} />
                    {/* Order matters: the fixed segments must be matched before :engineCommandId. */}
                    <Route path={COMMAND_GROUP_NEW_ROUTE} component={CommandGroupEditor} />
                    <Route path={COMMAND_GROUP_EDITOR_ROUTE} component={CommandGroupEditor} />
                    <Route path={COMMAND_GROUPS_PATH} component={Commands} />
                    <Route path={COMMAND_NEW_ROUTE} component={CommandEditorSwitch} />
                    <Route path={COMMAND_EDITOR_ROUTE} component={CommandEditorSwitch} />
                    <Route path="/stream/commands" component={Commands} />
                    <Route path={MODERATION_PATH} component={Moderation} />
                    {builtInKindRoutes().flatMap(({ moduleName, kind, path }) =>
                      [path, `${path}/*`].map((pattern) => (
                        <Route key={pattern} path={pattern}>
                          <ResourceKindSwitch moduleName={moduleName} kind={kind} />
                        </Route>
                      ))
                    )}
                    <Route path="/stream/resources/:module/:kind">
                      {(params) => <ResourceKindSwitch moduleName={params.module} kind={params.kind} />}
                    </Route>
                    <Route path="/stream/resources/:module/:kind/*">
                      {(params) => <ResourceKindSwitch moduleName={params.module} kind={params.kind} />}
                    </Route>
                    <Route path={STREAM_RECAPS_PATH} component={StreamRecaps} />
                    <Route path={STREAM_RECAP_ROUTE} component={StreamRecap} />
                    <Route path="/stream/scenes" component={Scenes} />
                    <Route path="/stream/scenes/:id" component={Scenes} />
                    <Route path="/stream/supporters" component={Supporters} />
                    <Route path={USER_PAGE_PATH} component={UserPage} />
                    <Route path="/stream/assets" component={Assets} />
                    <Route path="/stream/workflows" component={WorkflowsSwitch} />
                    <Route path="/stream/workflows/new" component={WorkflowsSwitch} />
                    <Route path="/stream/workflows/:id" component={WorkflowsSwitch} />
                    <Route path="/stream/workflows/:id/edit" component={WorkflowsSwitch} />
                    <Route path={WORKFLOW_RUN_ROUTE} component={WorkflowRunSwitch} />

                    {/* Modules group of the Stream tab */}
                    <Route path={MODULES_PATH} component={Modules} />
                    <Route path={MODULE_SETTINGS_ROUTE} component={Modules} />
                    <Route path={MODULES_MODULE_ROUTE} component={Modules} />
                    <Route path={LEGACY_MODULES_PATH} component={LegacyModulesRedirect} />
                    <Route path={LEGACY_MODULES_ROUTE} component={LegacyModulesRedirect} />

                    {/* Marketplace section */}
                    <Route path={MARKETPLACE_UPLOAD_PATH} component={ModuleInstall} />
                    <Route path={LEGACY_INSTALLED_PATH} component={LegacyModulesRedirect} />
                    <Route path={LEGACY_INSTALLED_MODULE_ROUTE} component={LegacyModulesRedirect} />
                    <Route path={MARKETPLACE_BROWSE_ROUTE} component={MarketplaceSection} />

                    {/* Help section */}
                    <Route path="/help">
                      <Redirect to="/help/learning" />
                    </Route>
                    <Route path="/help/learning" component={Learning} />
                    <Route path="/help/logs" component={Logs} />
                    <Route path={FEEDBACK_PATH} component={Feedback} />
                    <Route path={FEEDBACK_NEW_PATH} component={FeedbackNew} />
                    <Route path={FEEDBACK_POST_ROUTE} component={FeedbackPost} />
                    <Route path={FEEDBACK_EDIT_ROUTE} component={FeedbackEdit} />

                    {/* Admin section */}
                    <Route path="/admin">
                      <Redirect to="/admin/engine" />
                    </Route>
                    <Route path="/admin/engine">
                      <AdminOnly>
                        <AdminEngine />
                      </AdminOnly>
                    </Route>
                    <Route path="/admin/integrations">
                      <AdminOnly>
                        <AdminIntegrations />
                      </AdminOnly>
                    </Route>
                    <Route path="/admin/storage">
                      <AdminOnly>
                        <AdminStorage />
                      </AdminOnly>
                    </Route>
                    <Route path="/admin/backup">
                      <AdminOnly>
                        <AdminBackup />
                      </AdminOnly>
                    </Route>
                    <Route path="/admin/appearance">
                      <AdminOnly>
                        <AdminAppearance />
                      </AdminOnly>
                    </Route>

                    <Route path="/team">
                      <Team />
                    </Route>
                    <Route path="/team/invite">
                      <TeamInvite />
                    </Route>
                    <Route path="/settings/profile" component={ProfileSettings} />

                    {/* Legacy top-level paths, kept so existing links survive the menu restructure. */}
                    <Route path="/alerts">
                      <Redirect to="/stream/alerts" />
                    </Route>
                    <Route path="/commands">
                      <Redirect to="/stream/commands" />
                    </Route>
                    <Route path="/assets">
                      <Redirect to="/stream/assets" />
                    </Route>
                    <Route path="/workflows">
                      <Redirect to="/stream/workflows" />
                    </Route>
                    <Route path="/workflows/:id">
                      {(params) => <Redirect to={`/stream/workflows/${params.id}`} />}
                    </Route>
                    <Route path="/workflows/:id/edit">
                      {(params) => <Redirect to={`/stream/workflows/${params.id}/edit`} />}
                    </Route>
                    <Route path="/scenes">
                      <Redirect to="/stream/scenes" />
                    </Route>
                    <Route path="/scenes/:id">{(params) => <Redirect to={`/stream/scenes/${params.id}`} />}</Route>
                    {/* Runs are reached from the alert they fired, one at a time. */}
                    <Route path="/stream/alert-history">
                      <Redirect to="/stream/alerts" />
                    </Route>
                    {/* Test events moved onto the Alerts screen, beside each event. */}
                    <Route path="/debug">
                      <Redirect to="/stream/alerts" />
                    </Route>
                    <Route path="/help/debug">
                      <Redirect to="/stream/alerts" />
                    </Route>
                    <Route path="/settings/:tab?">
                      {(params) => (
                        <Redirect to={ADMIN_PATHS.has(params.tab ?? "") ? `/admin/${params.tab}` : "/admin/engine"} />
                      )}
                    </Route>

                    <Route component={NotFound} />
                  </Switch>
                </PageBoundary>
              </OnboardingGuard>
            </BroadcastShell>
          </InstanceEngineScope>
        </AuthGuard>
      </Route>
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      {/*
        Convex Auth claims any `?code=` in the address bar as its own OAuth
        code: it strips the parameter, tries to sign in with it, and signs the
        user out when that fails. No provider here uses that redirect, and the
        Twitch connect callback carries its own one-time `code`
        (pages/auth/twitch-callback.tsx), so the handling is off.
      */}
      <ConvexAuthProvider client={convex} shouldHandleCode={false}>
        <SessionHint />
        <SignUpTracker />
        <EngineGatewayProvider gateway={hostedEngineGateway}>
          <AccountViewerName>
            <MarketplaceModeProvider mode={hostedMarketplaceMode}>
              <AdminAccessProvider source={hostedAdminAccess}>
                <FeatureSourceProvider source={hostedFeatureSource}>
                  <TooltipProvider>
                    <Suspense fallback={<SplashScreen />}>
                      <AppRoutes />
                    </Suspense>
                    {DesktopAppLink && (
                      <Suspense fallback={null}>
                        <DesktopAppLink />
                      </Suspense>
                    )}
                    {DesktopRelayWatch && (
                      <Suspense fallback={null}>
                        <DesktopRelayWatch />
                      </Suspense>
                    )}
                    {DesktopLocalConnectionsGuide && (
                      <Suspense fallback={null}>
                        <DesktopLocalConnectionsGuide />
                      </Suspense>
                    )}
                    <Toaster />
                  </TooltipProvider>
                </FeatureSourceProvider>
              </AdminAccessProvider>
            </MarketplaceModeProvider>
          </AccountViewerName>
        </EngineGatewayProvider>
      </ConvexAuthProvider>
    </ErrorBoundary>
  );
}

export default App;
