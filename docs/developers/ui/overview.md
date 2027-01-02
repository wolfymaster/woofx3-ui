# Application shell and routing

The SPA is built with **React 18**, **Vite**, and **Wouter** for client-side routes. Global providers wrap the tree in this order (see `client/src/App.tsx`):

1. **Convex + auth** — `ConvexAuthProvider` (`@convex-dev/auth`) around the shared `ConvexReactClient` (`VITE_CONVEX_URL`); it provides the Convex client itself
2. **UI** — tooltips, theme (`useTheme`), toasts

## Route layout

| Path | Guard | Purpose |
|------|--------|---------|
| `/auth/login`, `/auth/register` | None | Sign in / sign up |
| `/auth/onboarding` | `AuthGuard` | Create account + first engine (managed, or connect an existing one) |
| Everything under the main shell | `AuthGuard` → `AppFrame` → `OnboardingGuard` | Product UI inside the app frame |

**AuthGuard** redirects unauthenticated users to `/auth/login`. **OnboardingGuard** sits inside `BroadcastShell` and gates only the content area, so the shell paints as soon as auth resolves. It asks the server where the user belongs (`access.entry`), showing a content placeholder (dashboard zone outlines on `/`) while it loads; if none of the engines the user owns or was invited to is registered, it sends an organization owner to `/auth/onboarding` and a user with no organization to `/account`, a hosted engine of a suspended organization shows the suspended page, and if the current engine has no Twitch link it sends an owner or admin to `/setup` (see [Auth and onboarding](/developers/ui/auth-onboarding#setup)). Queries that must start before the engine list arrives (the dashboard's panels, the status bar's live state) read `useInstance().optimisticInstanceId` through `useOptimisticInstanceQuery`: the id cached from the last session, which those queries answer with nothing when the caller is not a member. What is left after onboarding (the overlay in the streaming app, a test alert, import, starter packs, optional platforms) lives in the dashboard's Todo panel; see [Dashboard](/developers/ui/dashboard#getting-started-checklist).

Protected routes render inside **`BroadcastShell`** (`client/src/components/layout/broadcast-shell.tsx`): primary nav, utility links (Team, Admin), engine switcher, the [quick actions](./quick-actions.md) palette (⌘K), and stream status UI (currently a placeholder that does not yet call the real transport).

### The stage layout

`AppFrame` (`client/src/components/layout/app-frame.tsx`) picks the hosted app's frame: `BroadcastShell`, or `StageShell` for viewers with the `layout.stages` feature flag. `StageShell` arranges the same pages by stage of streaming, with a switcher for Setup, Live and Post-stream in the bottom bar and Team, Admin and Help in the account menu. Paths are the same in both, and both are put together from the same banners, header actions and connection status (`shell-*.tsx`). Its menu is `stage-nav.ts`, which rearranges the entries of `nav-config.ts`; a test holds that every page is in both menus once, so a new page needs a place in each.

Setup groups related pages under one entry: Chat is Commands, Schedules and Moderation, for example. Such an entry lists its pages as `tabs`, and `StageShell` draws them as a row above the open page (`page-tabs.tsx`), so no page knows about it. `pageTabs` leaves the row out inside an editor and for a page on its own. What the engine adds (Alert Groups, the resource kinds of installed modules) becomes a tab too, and quick actions still names every page by itself. Setup opens on **Overview** (`/stream/overview`), which holds the [getting started checklist](/developers/ui/dashboard#getting-started-checklist); without the flag that address leads to the dashboard.

The answer is taken once per page load and kept per engine in the browser (`use-stage-layout.ts`), so the frame neither flashes nor changes while someone is streaming: a flag change shows on the load after the one that learns of it. Local mode keeps the `nav-config.ts` menu in its own frame, `LocalShell`, and has no flag.

## Navigation structure

The menu is declared in one place — `client/src/components/layout/nav-config.ts`. Sections with `children` own a URL prefix and render a left sidebar (`section-sidebar.tsx`) beside the page; sections without children are a single route. Every rail — the subnav and the per-page list sidebars (modules, widget catalog) — shares one width and surface through `SIDEBAR_RAIL` in `sidebar-rail.ts`, so the rail does not change size or color between pages. The subnav collapses to icons only via the button at its foot — the state lives in the `$sidebarCollapsed` Nanostore, so it persists per browser and is shared by every section.

| Section | Route prefix | Sub-items |
|---------|--------------|-----------|
| Dashboard | `/` | — |
| Stream | `/stream` | Alerts, Commands, Counters, Scenes, Timers, Queues, Supporters, Media, Workflows |
| Marketplace | `/marketplace` | — (the page renders its own category sidebar) |
| Help | `/help` | Learning, Logs, Feedback |
| Admin | `/admin` | Engine, Integrations, API keys (flag `admin.apiKeys`), Storage, Appearance |

Admin and Team are not in the primary nav — they are the icon buttons in the header's utility cluster (`UTILITY_SECTIONS`), but Admin renders the same section sidebar as Stream and Help.

`/stream`, `/help`, and `/admin` redirect to their first sub-item. Learning is a placeholder screen. [Feedback](./feedback) is the product-wide voting board.

**Counters, Timers and Queues** are first-party pages for the resource kinds the bundled `woofx3` module provides. Each is a `components/resources/resource-kind-page.tsx` — engines in a rail, the chosen one at `<page>/<instance id>`, creation and settings from the kind's own schema — plus the kind's value display and controls. Every control runs the kind's own action through `hooks/use-resource-action.ts`, exactly what a workflow step or chat command would run, and the value shown is the engine's, mirrored into `resourceValues` from its storage-changed webhook. A timer is stored as the moment it ends while running, so the page counts it down itself; `lib/resource-values.ts` reads each kind's stored shape. A dashboard run reports no result back, so the Queues page checks a new entry against the queue's capacity and duplicate rule before sending it.

Below its controls, each page shows both directions of its wiring. **What changes it** (`components/resources/resource-action-editors.tsx`) lists every trigger, on any event, with a step that runs one of the kind's actions against this engine — a chat command that adds to a counter, a raid that adds time to a timer. The actions are found by declaration, mirroring the triggers below: any action with a `resource_ref` parameter for the kind (`lib/resource-actions.ts`). Adding one asks for the trigger and the action together, and the new trigger starts with that step aimed at the engine and *no* other parameters, so Increment counter keeps honouring the counter's own `Counts by` rather than being pinned to 1.

Below that, each page offers the triggers the kind's events declare — Counter changed; Timer started, paused and ended; Added to queue and Next in queue — as the same trigger list the Alerts screen uses, with a `pin` that shows only the triggers pinned to this engine (`components/resources/resource-trigger-editors.tsx`). They are found by declaration, not listed per kind: any eventbus trigger with a `resource_ref` condition field for the kind appears (`lib/resource-triggers.ts`). Each trigger is a workflow of its own, so what a page saves is what the Alerts screen and the workflow builder show; see [Alert triggers](./alerts.md). A timer that repeats is a Timer ended trigger whose steps do something and then start the timer again. The pre-restructure top-level paths (`/alerts`, `/commands`, `/assets`, `/scenes`, `/scenes/:id`, `/workflows`, `/workflows/:id`, `/settings/:tab`) redirect to their new homes.

**Editors are routes, not dialogs.** A dialog is awkward on a phone and has no back button, no shareable link and nowhere to put a second level of editing, so anything you work in gets its own path; modals are left for confirmations. Alerts puts a library alert at `/stream/alert-library/:id` and one recorded run at `/stream/alert-run/:engineRunId`, both beside Alerts rather than under it, because everything below `/stream/alerts/` is read as a menu path. Chat commands nest theirs (list, command, groups list, group) so the Commands menu entry stays active throughout; see [Chat commands](./commands.md) for the full set. Paths come from `lib/alert-editor-route.ts`, `lib/alert-run-route.ts` and `lib/command-editor-route.ts` — build them there, not by hand.

Edits that span more than one of those routes are held in a draft store outside the component tree (`lib/command-drafts.ts` for one command), so leaving the page for a nested editor does not lose them, and the owning screen's Save covers everything done under it.

**Alerts** (`/stream/alerts`) opens on a dashboard rather than an empty state: four counters (alerts, played, failed, success rate over the last 24 hours), an hour-by-hour activity chart, the recent dispatch feed, and a card that fires a test event — `components/alerts/dashboard/`. Counters and chart come from `engineAlerts.overview`; the feed from `engineAlerts.listForInstance`. A feed row says who did what — "wolfy_fan redeemed Hydrate", with the viewer's message underneath — read from the event the alert's envelope carries through its trigger's `emits.summary` and `emits.details`, which the module declares (`lib/alert-summary.ts`, `hooks/use-describe-alert.ts`). A trigger without a summary reads as the identity its `emits` marks plus the trigger name; the dashboard's [Events widget](./dashboard.md#events) reads the same way, and words events no alert played through the same summaries. The feed reads the engine's **alert** log, not its workflow runs: a run can succeed while the alert it published never reaches an overlay, and this screen is about the second. Each row replays through `alertActions.replay` (the engine re-publishes the stored envelope, marks the original `replayed`, and both changes arrive back as webhooks) and drills into the run that fired it at `/stream/alert-run/:engineRunId` (`lib/alert-run-route.ts`), which shows that one run as a trace — the trigger event, the run, each step and the overlay alerts it published on one time axis, with the selected span's fields and payloads (inputs, outputs, event data, alert parameters) pulled out below, and a replay — `components/alert-run/`, laid out by `lib/run-trace.ts` — and its back arrow returns to the dashboard. The feed's header carries the queue controls (`components/alerts/alert-queue-controls.tsx`, also on the Events dashboard widget): **Skip** stops the alert playing now (`alertActions.skipCurrent`) and **Clear queue** drops every alert still waiting (`alertActions.clearQueue`) after an inline confirm; the one playing keeps playing. Neither is gated on the log, which cannot tell a waiting alert from a playing one (every alert is recorded `sent` and `playing` has no webhook). Choosing a kind of event on the left rail replaces the dashboard with that event's triggers, each a workflow of its own edited in the step editor; see [Alert triggers](./alerts.md). A trigger's alert step holds its own alert. On an engine with an alert library (`compositions.alerts`), the step's alert editor has a Library tab (copy a stored alert onto the canvas) and Save to library (store a copy), and a library alert is edited on its own page. See [Chat commands: The alert library](./commands.md#the-alert-library).

**Supporters** (`/stream/supporters`) ranks the viewers who cheer and gift subs — lifetime or for one picked stream, top 25, with a "gave at least N" filter — and looks one viewer up (by a name on the board, or any Twitch login resolved through Helix) to show their lifetime totals and their totals for the last five live streams, with a copyable thank-you line and a Shout out button that joins the existing shoutout queue. It reads everything through the engine gateway (`streamOps` and `shoutouts`). In the hosted app those are `convex/supporters.ts` actions that read the engine's analytics RPCs and hand the result straight back: per-viewer figures are never written to a Convex table, because the engine's analytics design keeps per-viewer detail on the streamer's own machine and the multi-tenant store holds summaries only. In the desktop app's local mode the gateway reads the same RPCs directly, looks a viewer up with the engine's `twitchGetUsers` (which needs a Twitch link), and reads whether the link may shout out from its scopes. In local mode the shoutout queue is the desktop app's own. Anonymous cheers and gifts rank nobody. Page logic (ranking, ranges, the thank-you text) is in `lib/supporters.ts`.

There is no separate Debug page any more: `/debug` and `/help/debug` redirect to Alerts. Test events are fired from the dashboard's card or from the lightning icon beside each event, which opens a side sheet; both render the same `components/test-events/test-event-picker.tsx`. Its trigger picker (`trigger-picker.tsx`) is a searchable combobox over every alert trigger, grouped the way the rail is (platform, then each `alert.*` segment), with the clicked one preselected — a query matches the trigger's name, its menu path or its event type. Its settings sit below, above a Trigger button.

What those settings are is decided by the trigger, not by the UI: `components/test-events/registry.ts` gives a trigger that declares an `emits` shape a generated form (`shape-test-event-form.tsx`, built by `lib/test-event-fields.ts` — a labelled control per declared path, seeded from its `example`, from an `examplePayload` the trigger's config carries, or from the choices that config declares), and a trigger that declares nothing the raw JSON editor. There are deliberately no per-event forms. Either way, JSON is one toggle away for the payload a form cannot express. Twitch triggers fire through `debug.simulateTwitchEvent` so the engine stamps the platform; anything else is published as-is through `debug.fireTrigger`.

**Error boundaries** reset on `location` change so a bad screen does not brick the whole app.

## Engine scope

Most Convex-backed screens use **`useInstance()`** (`client/src/hooks/use-instance.ts`): it reads `instances.listForCurrentUser`, picks the Nanostore-selected `currentInstanceId` or falls back to the first engine, and exposes `instance`, `setInstance`, and loading state. Cloud queries and mutations pass its `instance._id`. Engine reads and requests go through the engine gateway instead, and take the engine from **`useEngineScope().instanceId`** (see [Engine gateway](/developers/patterns/engine-gateway)).

## Where data comes from (today)

The codebase is intentionally **hybrid**:

- **Convex** (`useQuery` / `useMutation` / `useAction`) — multi-tenant control-plane data: accounts, engines, workflows metadata, assets, module catalog, dashboard layout, engine health checks, etc. Engine-proxied reads (e.g. `moduleEngine.listEngineModules`, `workflowCatalog.fetchMerged`) are Convex **actions** that talk to the engine over capnweb on the server side.
- **No browser ↔ engine connection.** A hosted browser never holds an instance's engine credentials, so engine reads and writes (event log, database records, workflow runs, module installs) are Convex actions that check the caller's role and call the engine. Pushed stream events are forwarded by the engine to Convex as callbacks and read by the browser through `eventLog.useStreamEventsSubscription`; the connected indicator is a probe Convex makes (`session.useLiveConnection`).
- **`transientEvents`** (Convex realtime subscription) — the bridge the UI uses to observe async engine operations correlated via an operation-specific key. Any flow that RPCs the engine and later receives a webhook callback (module install, uninstall, future async operations) emits progress/success/error events to this table; components subscribe by `correlationKey` and get realtime pushes the moment the webhook handler writes.
When you touch a screen, check imports: engine data comes through `@/engine/hooks/*` (the engine gateway, see [Engine gateway](../patterns/engine-gateway.md)), and cloud data through `convex/react`. `client/src/engine/boundary.test.ts` holds the line between screens and the adapters.

## Related docs

- [Dashboard](./dashboard.md)
- [Chat commands](./commands.md)
- [Marketplace](./marketplace.md)
- [Modules](./modules.md)
- [Workflows](./workflows.md)
- [Media](./assets.md)
- [Scenes](./scenes.md)
- [Admin & team](./admin-team.md)
- [Account portal](./account-portal.md)
- [Auth & onboarding](./auth-onboarding.md)
- [Convex & HTTP surface](./convex-surface.md)
