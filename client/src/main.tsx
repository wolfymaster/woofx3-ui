import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { ConsentBanner } from "@/components/analytics/consent-banner";
import { Analytics } from "@/lib/analytics";
import { AnalyticsContext } from "@/lib/analytics-context";
import { appLogger } from "@/lib/app-logger";
import { logPolicyViolations } from "@/lib/content-policy";
import { IS_DESKTOP } from "@/lib/desktop";
import { consoleSink, createAppLogger } from "@/lib/logger";
import { LoggerProvider } from "@/lib/logger-context";
import { initSentry } from "@/lib/sentry";
import { startThemeSync } from "@/lib/theme/sync";
import "./index.css";

// The desktop build starts at its mode choice; the web build is the hosted
// app alone. IS_DESKTOP is a build constant, so each build carries only its
// own root.
const Root = IS_DESKTOP ? lazy(() => import("./desktop/DesktopApp")) : lazy(() => import("./App"));

// Reading localStorage throws when the browser blocks site storage; the app must still load.
function analyticsStorage(): Pick<Storage, "getItem" | "setItem"> {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => undefined };
  }
}

const container = document.getElementById("root");
if (container === null) {
  throw new Error("index.html has no #root element to render the app into");
}

// The dashboard's remote sinks are added here, not in app-logger: the public user page shares that module, and its
// bundle carries no error tracking. The desktop app reports nothing.
const logger = IS_DESKTOP
  ? appLogger
  : createAppLogger([
      consoleSink,
      ...initSentry(import.meta.env.VITE_SENTRY_DSN, import.meta.env.VITE_SENTRY_ENVIRONMENT, import.meta.env.DEV),
    ]);

logPolicyViolations(document, logger);

// Unset leaves analytics off: no banner, no requests. The desktop app never has it.
const analytics = IS_DESKTOP
  ? Analytics.disabled()
  : new Analytics({
      key: import.meta.env.VITE_POSTHOG_KEY ?? "",
      host: import.meta.env.VITE_POSTHOG_HOST,
      load: () => import("posthog-js").then((module) => module.default),
      storage: analyticsStorage(),
      signals: navigator as Navigator & { globalPrivacyControl?: boolean },
    });
analytics.boot();

startThemeSync();
if (IS_DESKTOP) {
  import("./desktop/external-links").then(
    ({ installDesktopExternalLinks }) => installDesktopExternalLinks(appLogger),
    (error: unknown) => appLogger.error("Couldn't set up opening links in the browser", { error })
  );
}
createRoot(container).render(
  <LoggerProvider logger={logger}>
    <AnalyticsContext.Provider value={analytics}>
      <Suspense fallback={null}>
        <Root />
      </Suspense>
      <ConsentBanner />
    </AnalyticsContext.Provider>
  </LoggerProvider>
);
