import { sentryVitePlugin } from "@sentry/vite-plugin";
import react from "@vitejs/plugin-react";
import path from "path";
import { defineConfig, loadEnv } from "vite";
import { userPageDevPort } from "./client/src/user-page/build/dev-server";

/**
 * `--mode desktop` builds the dashboard the woofx3 desktop app shows: desktop
 * features compiled in, written where the Tauri shell bundles it, and pointed
 * at the Convex deployment the shell itself compiles in (WOOFX3_CONVEX_URL),
 * so one variable configures both. Every other mode is the web build, where
 * `__WOOFX3_DESKTOP__` is false and desktop code drops out.
 */
const DESKTOP_MODE = "desktop";

/** The Sentry project the web build's source maps belong to. */
// stylegate:ignore ANY-LAY-007 reason="one Sentry project serves every environment; the environment tag tells them apart"
const SENTRY_ORG = "wolfymaster-media";
const SENTRY_PROJECT = "woofx3-app";

function desktopDefines(): Record<string, string> {
  const convexUrl = process.env.WOOFX3_CONVEX_URL?.trim();
  if (!convexUrl) {
    throw new Error("WOOFX3_CONVEX_URL must be set to build the desktop dashboard");
  }
  const defines: Record<string, string> = {
    __WOOFX3_DESKTOP__: "true",
    "import.meta.env.VITE_CONVEX_URL": JSON.stringify(convexUrl),
  };
  const siteUrl = process.env.WOOFX3_CONVEX_SITE_URL?.trim();
  if (siteUrl) {
    defines["import.meta.env.VITE_CONVEX_SITE_URL"] = JSON.stringify(siteUrl);
  }
  return defines;
}

export default defineConfig(async ({ mode }) => {
  const desktop = mode === DESKTOP_MODE;
  // Source maps are made only to be uploaded; the Dockerfile removes them from the image.
  const sentryAuthToken = desktop ? undefined : process.env.SENTRY_AUTH_TOKEN?.trim();
  // A wrong value (a personal API key, say) would otherwise be published in the bundle.
  const posthogKey = loadEnv(mode, import.meta.dirname).VITE_POSTHOG_KEY;
  if (posthogKey && !posthogKey.startsWith("phc_")) {
    throw new Error("VITE_POSTHOG_KEY must be a PostHog project key (phc_...)");
  }
  return {
    define: desktop ? desktopDefines() : { __WOOFX3_DESKTOP__: "false" },
    plugins: [
      react(),
      ...(process.env.NODE_ENV !== "production" && process.env.REPL_ID !== undefined
        ? [
            await import("@replit/vite-plugin-cartographer").then((m) => m.cartographer()),
            await import("@replit/vite-plugin-dev-banner").then((m) => m.devBanner()),
          ]
        : []),
      ...(sentryAuthToken
        ? [
            sentryVitePlugin({
              org: SENTRY_ORG,
              project: SENTRY_PROJECT,
              authToken: sentryAuthToken,
              telemetry: false,
            }),
          ]
        : []),
    ],
    resolve: {
      // Order matters: more-specific entries must come before less-specific
      // prefixes, otherwise vite's prefix matcher rewrites `@woofx3/api/client`
      // to `<api-dir>.ts/client` (which never resolves).
      alias: [
        { find: /^@\/(.*)$/, replacement: path.resolve(import.meta.dirname, "client", "src") + "/$1" },
        { find: /^@assets\/(.*)$/, replacement: path.resolve(import.meta.dirname, "attached_assets") + "/$1" },
        { find: /^@convex\/(.*)$/, replacement: path.resolve(import.meta.dirname, "convex") + "/$1" },
        { find: /^@shared\/(.*)$/, replacement: path.resolve(import.meta.dirname, "shared") + "/$1" },
        // `@woofx3/api` → index.ts; `@woofx3/api/<sub>` → <sub>.ts
        {
          find: /^@woofx3\/api\/(.+)$/,
          replacement: path.resolve(import.meta.dirname, "../woofx3/shared/clients/typescript/api") + "/$1.ts",
        },
        // `@woofx3/scene/<part>` → <part>/index.ts (model, editor, runtime)
        {
          find: /^@woofx3\/scene\/(.+)$/,
          replacement: path.resolve(import.meta.dirname, "../woofx3/shared/clients/typescript/scene") + "/$1/index.ts",
        },
        {
          find: /^@woofx3\/eventrules$/,
          replacement: path.resolve(import.meta.dirname, "../woofx3/shared/common/contracts/eventrules/index.ts"),
        },
        {
          find: /^@woofx3\/placement$/,
          replacement: path.resolve(import.meta.dirname, "../woofx3/shared/common/contracts/placement/index.ts"),
        },
        {
          find: /^@woofx3\/api$/,
          replacement: path.resolve(import.meta.dirname, "../woofx3/shared/clients/typescript/api/index.ts"),
        },
      ],
    },
    root: path.resolve(import.meta.dirname, "client"),
    envDir: path.resolve(import.meta.dirname),
    build: {
      outDir: desktop
        ? path.resolve(import.meta.dirname, "companion", "dist")
        : path.resolve(import.meta.dirname, "dist"),
      emptyOutDir: true,
      sourcemap: sentryAuthToken ? "hidden" : false,
    },
    server: {
      // The public user page is its own app (vite.user-page.config.ts);
      // forwarding its path to `bun run dev:user-page` keeps the dashboard from
      // answering it. The desktop build has no user page.
      proxy: desktop ? undefined : { "/u/": { target: `http://localhost:${userPageDevPort(process.env)}`, ws: true } },
      allowedHosts: ["ui.dev.woofx3.tv"],
      host: true,
      fs: {
        strict: true,
      },
    },
  };
});
