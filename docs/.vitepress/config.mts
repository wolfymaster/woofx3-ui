import { defineConfig } from "vitepress";

// The site is served at docs.woofx3.tv behind a router that maps /engine to the woofx3 repo's docs site, which builds
// with base "/engine/". Both are set from the environment so a build can be previewed under any host and path.
const DEFAULT_ORIGIN = "https://docs.woofx3.tv";
const base = process.env.DOCS_BASE ?? "/";
const origin = (process.env.DOCS_ORIGIN ?? DEFAULT_ORIGIN).replace(/\/+$/, "");

if (!base.startsWith("/") || !base.endsWith("/")) {
  throw new Error(`DOCS_BASE must start and end with "/", got "${base}"`);
}

export default defineConfig({
  title: "woofx3 docs",
  description: "The woofx3 guide for streamers, and the developer documentation for the dashboard",
  base,
  cleanUrls: true,
  appearance: "force-dark",
  srcExclude: ["**/superpowers/**", "internal/**"],
  // The engine docs are a separate site on the same host, so links to them are absolute and unchecked here.
  ignoreDeadLinks: [/^https:\/\/docs\.woofx3\.tv\/engine\//],
  sitemap: { hostname: `${origin}${base}` },
  themeConfig: {
    // The wordmark in the theme's nav title slot replaces the text title.
    siteTitle: false,
    // Keep in step with the nav in woofx3's docs/.vitepress/config.mts: both sites carry the same top nav.
    nav: [
      { text: "Guide", link: "/" },
      { text: "Developers", link: "/developers/" },
      { text: "Engine", link: `${DEFAULT_ORIGIN}/engine/` },
      { text: "woofx3.tv", link: "https://woofx3.tv" },
      { text: "GitHub", link: "https://github.com/wolfymaster/woofx3-ui" },
    ],
    sidebar: {
      "/guide/": [
        {
          text: "Guide",
          items: [
            { text: "Getting started", link: "/guide/getting-started" },
            { text: "Alerts", link: "/guide/alerts" },
            { text: "Chat commands", link: "/guide/commands" },
            { text: "Reactions and starter packs", link: "/guide/reactions" },
            { text: "Scenes and overlays", link: "/guide/scenes" },
            { text: "Modules", link: "/guide/add-ons" },
            { text: "Plans and awake hours", link: "/guide/plans" },
            { text: "The desktop app", link: "/guide/desktop-app" },
          ],
        },
      ],
      "/developers/ui/": [
        {
          text: "Product UI",
          collapsed: false,
          items: [
            { text: "Shell & routing", link: "/developers/ui/overview" },
            { text: "Dashboard", link: "/developers/ui/dashboard" },
            { text: "Quick actions", link: "/developers/ui/quick-actions" },
            { text: "Alert triggers", link: "/developers/ui/alerts" },
            { text: "Stream recaps", link: "/developers/ui/stream-recaps" },
            { text: "User page editor", link: "/developers/ui/user-page" },
            { text: "Feedback", link: "/developers/ui/feedback" },
            { text: "Notifications", link: "/developers/ui/notifications" },
            { text: "Chat commands", link: "/developers/ui/commands" },
            { text: "Chat moderation", link: "/developers/ui/chat-moderation" },
            { text: "API keys", link: "/developers/ui/api-keys" },
            { text: "Marketplace", link: "/developers/ui/marketplace" },
            { text: "Modules", link: "/developers/ui/modules" },
            { text: "Workflows", link: "/developers/ui/workflows" },
            { text: "Media", link: "/developers/ui/assets" },
            { text: "Scenes & overlays", link: "/developers/ui/scenes" },
            { text: "Admin & team", link: "/developers/ui/admin-team" },
            { text: "Account portal", link: "/developers/ui/account-portal" },
            { text: "Importing from Firebot and Streamer.bot", link: "/developers/ui/setup-imports" },
            { text: "Auth & onboarding", link: "/developers/ui/auth-onboarding" },
            { text: "Viewer sign-in", link: "/developers/ui/viewer-sign-in" },
            { text: "Companion app", link: "/developers/ui/companion" },
            { text: "User pages", link: "/developers/ui/user-pages" },
            { text: "Convex & HTTP", link: "/developers/ui/convex-surface" },
          ],
        },
      ],
      "/developers/patterns/": [
        {
          text: "UI codebase",
          collapsed: false,
          items: [
            { text: "Overview", link: "/developers/patterns/" },
            { text: "configSchema contract", link: "/developers/patterns/config-schema" },
            { text: "In-app help", link: "/developers/patterns/in-app-help" },
            { text: "Dashboard widgets", link: "/developers/patterns/dashboard-widgets" },
            { text: "Scene editor sync", link: "/developers/patterns/scene-editor-sync" },
            { text: "Feature flags", link: "/developers/patterns/feature-flags" },
            { text: "Engine gateway", link: "/developers/patterns/engine-gateway" },
            { text: "Entitlements", link: "/developers/patterns/entitlements" },
            { text: "Ops API", link: "/developers/patterns/ops-api" },
          ],
        },
      ],
    },
    search: { provider: "local" },
    socialLinks: [{ icon: "github", link: "https://github.com/wolfymaster/woofx3-ui" }],
  },
  vite: {
    css: {
      // The docs site uses no Tailwind. Without this, Vite walks up and picks up
      // the app's postcss.config.js, which needs tailwindcss from the root
      // node_modules -- so the docs build would depend on a root install.
      postcss: { plugins: [] },
    },
  },
});
