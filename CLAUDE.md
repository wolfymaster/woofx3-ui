# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

woofx3-ui is a multi-tenant SaaS control plane for managing live stream automation via woofx3 instances. It is NOT the woofx3 engine itself — that lives at `~/code/wolfymaster/woofx3/api`. This repo provides auth, instance registry, asset management, module catalog, workflow builder, scene editor, and browser source overlay rendering. Only Twitch is supported currently, but the data model is platform-abstracted.

### Architecture and design documentation

Narrative docs for **how the UI is structured**, **how major screens use Convex vs the engine transport**, and **where to record patterns** live under **`docs/`** as a **VitePress** site (`docs/package.json`). This file is the contract for engine↔UI identity and rules; the docs site walks routes, shells, and current data paths in more detail.

- **Entry:** `docs/index.md`
- **Product areas (routes, guards, per-feature behavior):** `docs/developers/ui/` — start with `docs/developers/ui/overview.md`
- **Patterns and design notes:** `docs/developers/patterns/`

```bash
bun run docs          # VitePress dev server (from repo root)
bun run docs:build    # Static build output under docs/.vitepress/dist
```

### Two-Layer Architecture

- **Convex** (this repo's backend): multi-tenant data — users, accounts, instances, assets, module repository, workflow UI state, scenes, alert queue, browser source keys. All backend functions live in `convex/` at the project root. All UI data is populated via the convex backend. This backend proxies requests to the woofx3 instance based on the known instanceId.
- **woofx3 instances** (external): per-deployment workflow engine, module runtime, chat commands, stream event processing. 

### Multi-Tenant Model

```
User  ──(member of 1+)──▶  Account  ──(has 1+)──▶  Instance
                           (tenant)               (1 engine
                                                   deployment)
```

- **User**: a person with login credentials. Can be a member of one or more Accounts (via account sharing).
- **Account** (tenant): the top-level billing/ownership unit. Has one or more woofx3 Instances. Multiple users can be granted access to an Account; what each sees on an Instance depends on their engine role.
- **Instance**: represents a single woofx3 engine deployment at a URL. The Convex `_id` of the instance record **is** the `instanceId` — assigned by the UI and sent to the engine during the registration handshake.
- **Platform Link**: Twitch OAuth tokens (and future platforms), scoped to an Instance.

Almost everything in the UI is scoped to the currently selected Instance. An engine is single-tenant: it holds one set of data, so engine calls carry no tenant or application id — the credentials a request authenticates with already identify the engine. Behaviour that differs by platform or channel belongs in workflow trigger conditions, not in a scoping id.

## Engine ↔ UI Communication Architecture

There is exactly **one woofx3 UI** (multi-tenant Convex backend) and **N woofx3 engine instances** (each single-tenant — one engine per user deployment). They communicate via two channels only.

### Identity: instanceId

`instanceId` is the Convex `_id` of the instance record. Convex is its only authority. It identifies which engine deployment a request or callback belongs to; Convex routes an incoming callback to its instance by the callback's Bearer token. The engine has no id of its own to hand back.

### Registration Handshake (Onboarding)

Before any other communication can happen, the engine must be registered. This occurs once during onboarding when the user provides their engine URL:

1. The UI saves the engine URL and Convex creates the `instance` record. The Convex `_id` **is** the `instanceId`.
2. Convex connects to the engine via capnweb HTTP batch RPC and calls `gateway.ping()` to verify connectivity.
3. Convex calls `gateway.registerClient(description, callbackUrl, callbackToken)`:
   - `description`: `"woofx3-dashboard"`
   - `callbackUrl`: `https://<CONVEX_SITE_URL>/api/webhooks/woofx3`
   - `callbackToken`: per-instance generated secret (the engine includes this as `Authorization: Bearer <token>` on every callback)
4. The engine creates a client record and responds with:
   ```json
   { "clientId": "<uuid>", "clientSecret": "<64 hex chars>" }
   ```
5. Convex stores `clientId`, `clientSecret`, and `webhookSecret` (the callbackToken) on the instance record. The `clientSecret` is returned only once — if lost, the client must re-register.
6. From this point, **every Convex→Engine RPC call** authenticates via `gateway.authenticate(clientId, clientSecret)`, and **every Engine→Convex callback** includes the `callbackToken` as a Bearer token.

### Channel 1: UI → Engine (Convex Proxy)

```
Browser → Convex Action → capnweb HTTP batch RPC → Engine ApiGateway → Api
```

- Convex connects to the engine's `ApiGateway` via capnweb HTTP batch and calls `gateway.authenticate(clientId, clientSecret)` to obtain an `Api` stub.
- capnweb promise pipelining means authentication + the first API call happen in a single HTTP batch round trip.
- **capnweb HTTP batch constraint**: Each `newHttpBatchRpcSession` is single-use — the entire batch is sent on the first `await`, and the session is consumed. Never `await` authenticate separately from the API call. Chain them: `const result = await createEngineRpcSession(...).someMethod()`. Multiple independent API calls require separate sessions.
- **Never call the engine directly from the browser.**
- **Never use `WoofxTransport` for Convex-proxied calls.** `WoofxTransport` is reserved for real-time browser↔engine WebSocket channels only (e.g. live workflow status streams).

### Channel 2: Engine → UI (Events and Requests)

```
Engine → POST <eventsUrl> (maintenance event queue) → relay, every few seconds → POST /api/engine-events/batch
Engine → POST <callbackUrl> (/api/webhooks/woofx3), requests only
```

- **Events** go to the client's events target: the woofx3 maintenance event queue, with a per-instance events token. The queue keeps them until Convex acknowledges them, and its relay posts them in batches, signed with `MAINTENANCE_WEBHOOK_SECRET`, to `POST /api/engine-events/batch`. One mutation applies a whole batch, so Convex usage grows with batches, not with engines. `engineEventQueue.moveToQueue` sets the target after registration, or at the first sync after the engine advertises `callbacks.eventsTarget`.
- Each event is applied by `applyEngineEvent` (`convex/lib/engineEvents/dispatch.ts`), one plain function per event type, inside the batch's transaction. It must be **idempotent**: events are deduplicated on the envelope id, and upserts still key on the entity `id`.
- **Requests** are the callbacks the engine waits on for an answer in the response body. They stay on the single shared endpoint `POST /api/webhooks/woofx3`, authenticated by the per-instance `callbackToken` as `Authorization: Bearer <token>`. `twitch.token.requested` returns the linked Twitch account's current access token (`twitchIntegration.grantTokenToEngine`): Convex alone holds the refresh token and the Twitch app secret, and renews the token for the engine. An engine too old for an events target still posts its events there, and they are applied through the same `receiveEngineEvent` as a batch's.

### Channel 3: Engine → Companion (the bridge)

```
Engine endpoint dialer → wss://<companion hostname>/bridge/<moduleId>/<endpointId> → edge relay → companion's outbound WSS → 127.0.0.1 on the streamer's PC
```

- A cloud engine reaches a module's local endpoint (OBS) through the companion when Convex routes that endpoint there with `setRelayConfig`.
- Convex only mints the short-lived relay credentials (signed with `RELAY_SIGNING_KEY`, which never leaves Convex) and tells the engine which endpoints use the bridge. The engine asks for its credential with the `relay.credential.requested` callback; bridged traffic never passes through Convex.
- The companion decides what it dials: only addresses it discovered or the streamer confirmed, for modules installed on its instance. The engine never sends it an address.

### Account Sharing

Multiple users can be members of the same Account. Account membership grants full access to that account's Instance. Sharing is managed entirely in Convex — the engine has no concept of users or accounts. Adding or removing a user from an account requires no changes to the engine.

### Key Rules

| Rule | Reason |
|------|--------|
| `instanceId` is the Convex `_id` of the instance record | No separate generation step; Convex is the authority |
| Engine stores exactly one `instanceId`, one `webhookUrl`, one `webhookSecret` | Each engine is single-tenant; fixed for the lifetime of the deployment |
| Proxied requests and callbacks carry no tenant or application id | Each engine is single-tenant; its credentials already identify it |
| Convex resolves the instance before processing: by Bearer token for requests, by the queue-attested instance and token hash for events | Both endpoints are public-facing; the per-instance tokens are the trust boundary |
| UI-only metadata (trigger/action display settings) never enters the engine DB | Engine DB is engine-concerns only; Convex persists UI fields on webhook callback arrival |
| Account sharing changes only Convex membership — never the engine | Engine has no user/account concept |
| App secrets and refresh tokens for apps woofx3 owns (Twitch) never leave Convex | An engine may be self-hosted; it asks Convex for access tokens instead |

## Commands

```bash
bun run dev          # Start Vite dev server
bun run build        # Production build
bun run check        # TypeScript type checking
bunx convex dev      # Run Convex backend in dev mode (needed alongside `bun run dev`)
bunx convex deploy   # Deploy Convex backend to production
bunx biome check .   # Lint and format check
bunx biome check --write .  # Auto-fix lint/format issues
```

Always use `bun`/`bunx`, never `npm`/`npx`/`node`.

### Worktrees and verification

Toolchains are pinned in `mise.toml`. Create worktrees with the engine repo's `scripts/worktree.sh new <branch>`, which puts this repo and a matching engine worktree side by side under `~/code/wt/<branch>/`, so `../woofx3` resolves to the same branch. Start the dev server on the task's port from `../ports.env` (`bun run dev -- --port $WOOFX3_UI_PORT --strictPort`).

Verify changes with `scripts/check.sh`. It runs CI's lint, type checks, tests and build for what changed against `master`, plus `companion/core` when that changed. It prints one PASS/FAIL line per check with a log path. `--quick` skips tests and the build; `--all` checks everything.

### stylegate: style and quality gate

[stylegate](https://github.com/wolfymaster/stylegate) reviews changes against versioned rules: its general rules, layered with this repository's own in `.stylegate/rules/` (`WUI-*`). It runs locally only, never in CI. Its LLM rules run on the logged-in `claude` CLI's subscription (`provider: claude_code`), never with an API key. Always run it through `scripts/stylegate.sh`, which finds the stylegate checkout next to this repository's main clone (`~/code/stylegate`) and its rules. Drafts are enforced and warnings fail.

- **Every turn:** the Stop hook in `.claude/settings.json` runs the deterministic rules on uncommitted changes and blocks on findings. `scripts/stylegate.sh quick` runs the same check by hand.
- **Before opening a feature PR:** run `scripts/stylegate.sh review` (the whole branch against `origin/master`, LLM rules included) and resolve every finding.
- **Resolving a finding:** fix a real violation. Mark a justified exception with `// stylegate:ignore <RULE-ID> reason="..."` on the line above it. Never silence a wrong finding to get a pass: it is a false positive, a defect in the rule.
- **Record every decision** stylegate shaped, in the local ledger (outside the repository, shared by all worktrees):
  ```bash
  scripts/stylegate.sh decisions add --rule <RULE-ID> --outcome <outcome> --at <path:line> --summary "<what was decided and why>"
  ```
  Outcomes: `fixed` (code changed to follow a rule), `shaped` (a design chosen to follow a rule before any finding), `exception`, `false_positive`, and `missed` (a real problem stylegate stayed silent on; `--rule` optional).
- **Report it:** when a feature is done, include the output of `scripts/stylegate.sh decisions summary` in your report to the user, with noteworthy hits and misses.
- **Improve the rules:** fix a false positive or a miss where it belongs. A general rule is fixed in the stylegate repository. A convention specific to this repository becomes or improves a `WUI-*` draft rule in `.stylegate/rules/`, with violation and near-miss examples, validated with `scripts/stylegate.sh rules lint` and run against real history before you rely on it. `scripts/stylegate.sh rules explain <ID>` shows any rule.

## Testing Pull Requests

Pull requests are browser-tested in their preview environment with [Kernel](https://kernel.sh) cloud browsers. Never use local Playwright or headless Chromium. `docs/internal/ops/previews.md` covers previews in depth.

### Preview deployments

Label a pull request `preview` (branches in this repo only; forks get no preview). `.github/workflows/preview.yml` then runs on the label and on every push or description edit:

- Convex preview deployment `pr-<n>`, seeded by `convex/seeds/preview.ts`. It is replaced on every push, so test accounts do not survive a push.
- Image `ghcr.io/wolfymaster/woofx3-ui:pr-<n>-<sha7>`, served at `https://pr-<n>-woofx3-ui.woofx3.com`.
- A sticky PR comment with the URLs (marker `<!-- woofx3:preview-ui -->`; read it with `gh pr view <n> --json comments`).

The engine comes from a line `engine-version: <tag>` alone on its line in the PR description (backticks around the value are fine; trailing text after it is rejected), else the `preview` environment's `ENGINE_VERSION`, else `latest`. `none` gives no engine. Any engine image tag works, including an engine PR build `pr-<n>-<sha7>`. The engine is served at `https://<tag, dots as dashes>.woofx3.com` and shared by every preview on that tag.

To test against an unmerged engine PR: label it (in `wolfymaster/woofx3`) `preview-engine`. Its "Preview engine" workflow pushes `ghcr.io/wolfymaster/woofx3:pr-<n>-<sha7>` in the "Build and push the preview image" step. The final "Create or redeploy the preview engine" step currently fails (`MAINTENANCE_API_URL` is unset in the engine repo); that is expected and the image is still pushed. Put `engine-version: pr-<n>-<sha7>` in the UI PR description, and update it after every engine push, since the tag changes.

### Onboarding in a preview

Preview deployments set `PREVIEW_DEPLOYMENT=true` (`convex/lib/previewDeployment.ts`), so setup needs no platform and a password account gets through it:

1. Register at `/auth/register` (email and password; there is no name field) with a throwaway address like `pr<n>-tester@example.com`. People sign in with the seeded test account instead (`docs/internal/ops/previews.md`, "The test account").
2. Onboarding asks how to run the engine: click "Connect this preview's engine" (`button-connect-preview-engine`). The paired engine connects, and the user lands on "Connect your streaming platform" (`/setup/connect`).
3. Click "Skip for now" (`button-twitch-skip`). The Twitch module still installs, and setup continues at `/setup/overlay`.

### Kernel

The CLI is `~/.local/bin/kernel`, authenticated through `KERNEL_API_KEY` in the environment (`kernel browsers --help` for the full surface).

```bash
kernel browsers create --name <name> --start-url <preview url> -o json   # → session_id, browser_live_view_url
kernel browsers playwright execute <session-id> -o json < step.ts       # Playwright TS on stdin
kernel browsers delete <id-or-name>                                     # always clean up
```

- Share `browser_live_view_url` with the user so they can watch.
- Executed code has `page`, `context` and `browser` and may `return` a value. The default executor binds `page` to the active tab and state persists between calls, so drive a flow step by step.
- Screenshots: `return (await page.screenshot()).toString("base64")` and decode locally.
- Batch the checks for several changes into one session rather than one session per change.

## Convex Guidelines

**Always read `convex/_generated/ai/guidelines.md` first** when working on Convex code. Key rules:
- Use `internalQuery`/`internalMutation`/`internalAction` for private functions. Public `query`/`mutation`/`action` are exposed to the internet.
- Always include argument validators on all Convex functions.
- Do NOT use `.filter()` on queries — use `.withIndex()` instead.
- Prefer `.take(n)` over `.collect()` to avoid unbounded reads.
- Actions cannot access `ctx.db`. Use `ctx.runQuery`/`ctx.runMutation` from actions.
- Never put `"use node";` in files that export queries or mutations.
- `fetch()` works in the default Convex runtime — no `"use node";` needed for it.
- File-based routing: `convex/foo.ts` export `bar` → `api.foo.bar` (public) or `internal.foo.bar` (internal).

## Path Aliases

```
@/           → client/src/
@shared/     → shared/
@convex/     → convex/
@assets/     → attached_assets/
@woofx3/api  → ../woofx3/shared/clients/typescript/api/api.ts
@woofx3/scene/*  → ../woofx3/shared/clients/typescript/scene/*/index.ts  (model, editor)
@woofx3/cloudevents/*  → ../woofx3/shared/common/typescript/cloudevents/*  (tsconfig.json only; tests)
```

Configured in `tsconfig.json`, `convex/tsconfig.json`, and `vite.config.ts`. Always use these — never use relative paths that cross directory boundaries.

`@woofx3/api` resolves to a sibling `woofx3` checkout and gives both Convex and client code access to the engine's shared type package (`Woofx3EngineGateway`, `Woofx3EngineApi`, etc.). `convex/lib/engineInstanceUrl.ts` bridges the shared shape into capnweb's proxy typing via `interface EngineApi extends RpcTarget, Woofx3EngineApi {}`. Per-file RPC interfaces (e.g. `WoofxEngineRpc` in `workflowCatalog.ts`) still exist and will be retired as the shared type package catches up to what the engine exposes.

## Code conventions

### Programming principles

- **Tiger Style** ([tigerstyle.dev](https://tigerstyle.dev/)): fail fast; use assertions and checks so the app does not stay in an undesirable state (TypeScript: narrow types, early returns, `assert`/`invariant` helpers where appropriate; Convex: validate args and reject invalid states).
- **Explicit over implicit**: clear names, types, and data flow over magic strings and hidden coupling.
- **Comments**: must make sense to someone who has only the repository — no access to the conversation, the task, the PR, or prior versions of the file. Describe what the code does and why it's shaped this way, never what changed. The code is the primary documentation of *what*, so a comment earns its place mostly by saying *why*, and only when the why cannot be recovered from reading the code. Prefer a better name, or a smaller function, over a comment explaining a worse one.
  - Keep: an invariant, a trade-off and what was traded away, a constraint imposed from outside, a choice that looks wrong until you know the reason.
  - Cut: anything that restates the line below it; change narration (*"was X"*, *"renamed from Y"*, *"previously"*, *"now also"*); PR or issue numbers. Change rationale goes in the commit message or PR description. Git and the tracker already hold that history, and unlike them a comment is never updated when the thing it describes moves on — so it rots in place and starts lying.
  - Cross-file references are OK only for real coupling (*"must match X in Y"*).
  - A comment naming a field, value or file that no longer exists is worse than no comment: the reader searches for it, finds nothing, and trusts the rest less.
- **Optimize for the reader**: straightforward code beats clever one-liners.
- **Composition over inheritance**: build UI and modules from small pieces; rely on TypeScript interfaces/types and component composition (e.g. Shadcn patterns) rather than deep class hierarchies.
- **Proven patterns**: use well-regarded architecture and design patterns when they fit this stack (layering, hooks, transport boundaries, idempotent webhooks, etc.).
- **Less code, more foresight**: design APIs and boundaries that tolerate future change; avoid speculative features.
- **Iterate with git**: if something feels wrong, commit or branch and try another shape—comparison is cheap.
- **No Co-Authored-By lines**: never add `Co-Authored-By` trailers to commits. AI agents do not get credit for work.
- **No plan documents in the repository**: effort plans, phase breakdowns, task lists and design notes for work in flight live outside the repository. `docs/` describes how the app works, not what is planned for it. A release branch gets its first commit from its first feature PR, not from a plan.
- **No links to private or tool-hosted pages**: never put claude.ai artifacts, mockups or chat-shared plans in a commit message, a pull request title, description or comment, or a committed file. Readers of the repository cannot open them. Put what matters into the PR description or the docs instead.
- **Verify before moving on**: run `bun run check`, `bunx biome check .`, and any tests or Convex checks relevant to your edits; keep them passing before layering new behavior.
- **Have fun**: the best code is often written when you can be creative and express yourself—pair that with the discipline above.

### Repository conventions

- **Formatting**: Biome — 2-space indent, double quotes, semicolons, trailing commas (ES5), 120 char line width.
- **Braces on all branches and loops**: `if (!x) { return null; }` — never `if (!x) return null;`. Same for `for`, `while`, `else` — always use a block body. No exceptions.
- **Routing**: Wouter v3. Redirect with its `<Redirect to="..." />` component, or `navigate` from `useLocation` inside an effect when the redirect follows other logic.
- **Logging**: client code never calls `console` (Biome's `noConsole` enforces it); it logs through the one app logger, which it receives rather than imports. Components and hooks call `useLogger()` from `@/lib/logger-context`, and `.scoped(scope)` labels a child logger; other code takes a `Logger` (`@/lib/logger`) from its caller. Only entry points import `appLogger` from `@/lib/app-logger`, where sinks are chosen. Pass errors and context as fields (`logger.error("Failed to install module", { error })`) so remote sinks receive them structured.
- **State**: Nanostores (`$`-prefixed atoms) for UI-only state (theme, sidebar, engine URL, current instance ID). Convex for all server-persisted data.
- **Engine access**: Screens reach the engine through the engine gateway (`useEngineGateway()` and the hooks in `client/src/engine/hooks/`; see `docs/developers/patterns/engine-gateway.md`). `client/src/lib/transport/` (`WoofxTransport`, the realtime browser↔engine channel) is the Convex gateway's own and only `client/src/engine/convex/` imports it. Do NOT use `client/src/lib/rpc-client.ts` (deprecated).
- **Shadcn/ui**: Components in `client/src/components/ui/` — extend via composition, never modify directly.
- **Dashboard widgets keep a fixed height**: nothing inside a widget expands or collapses. Secondary content (history, queues, full lists, extra settings) opens in an overlay via `WidgetOverlay`, like the macro pad's editor. See `docs/developers/patterns/dashboard-widgets.md`.
- **Instance-scoped queries**: Always use `"skip"` when instanceId may be null:
  ```typescript
  const data = useQuery(api.xxx.list, instance ? { instanceId: instance._id } : "skip");
  ```

## Key Architecture Layers

### Frontend (`client/src/`)
- React 18 + TypeScript, Vite build
- Auth: `@convex-dev/auth` with Twitch OAuth (custom HTTP endpoints in `convex/http.ts`) and Password provider
- Auth flow: Login → AuthGuard → BroadcastShell (main layout) → OnboardingGuard (must reach a registered instance, owned or shared through an invitation, with a Twitch link; gates the content area only). Setup wizard at `/setup/:step`.
- Visual workflow builder uses ReactFlow (`pages/workflow-builder.tsx`)
- Scene editor for browser source overlays (`pages/scene-editor.tsx`)

### Backend (`convex/`)
- Auth via `convex/auth.ts` + `convex/auth.config.ts` (self-issued JWTs from CONVEX_SITE_URL)
- HTTP API surface in `convex/http.ts`: Twitch OAuth flow, engine requests (`/api/webhooks/woofx3`) and event batches (`/api/engine-events/batch`), browser source redirects, widget asset serving
- Alert system: the engine queues and plays alerts in its own overlay; the `/browser-source/{key}` route sends OBS there, and the engine reports each alert's lifecycle as `alert.*` callbacks mirrored into `engineAlerts`
- Storage adapters in `convex/lib/storage/` — Convex native, R2, or local file storage per instance config

### Shared (`shared/`)
- Pure code both `convex/` and `client/` import as `@shared/*`: parsers and mappers of engine data (scene JSON, widget keys, recap and supporter figures) and the rules built on them (alert widget names). The engine gateway's adapters may not import Convex modules, so a helper the direct gateway needs as well as Convex lives here, not in `convex/lib/`. Nothing here imports Convex or React.

### Companion (`companion/`)
- The woofx3 desktop app (Tauri), which lives in the tray on the streamer's PC. Its main window shows the dashboard, built with `bun run build:desktop` (`IS_DESKTOP` in `client/src/lib/desktop.ts` gates desktop-only code). It has no other window: signed in to an account, the dashboard links the app as the instance's companion by itself. It authenticates to Convex with a companion token (only its hash is stored; the `companions` row is the credential). See `docs/developers/ui/companion.md`.

## Task Management

Tasks for this project are tracked in the **Notion Backlog** (database ID: `272a5cd7-e93c-80ee-8420-e30b81942b08`). Use the Notion MCP to read and create tasks.

- When starting work, pull relevant tasks from the backlog to understand scope and priority.
- When completing a feature or fix, update the corresponding Notion task status to "Done".
- When creating new tasks for work in this repo, tag them with **Project: UI** unless the work is clearly in another project (e.g. Barkloader, Wooflow, API, Tauri, Website, Module, Shared).
- **Project: UI** tasks belong to this repo (`woofx3-ui`). All other project tags (API, Barkloader, Wooflow, Module, Tauri, Shared, etc.) belong to the woofx3 engine project at `~/code/wolfymaster/woofx3/api`.
- Available Project tags: API, Barkloader, Db, Module, Shared, Tauri, Treats, Twitch, UI, Website, Wooflow, WoofWoofWoof.
- **Task descriptions must be detailed.** When creating backlog tasks, include enough context for an agent to implement the work without additional conversation. This means: background context explaining *why* the task exists, implementation details (relevant files, functions, data flow), code samples or pseudocode where helpful, examples of expected behavior or UI, edge cases and constraints, and any supplemental details that aid implementation.

<!-- convex-ai-start -->
This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read `convex/_generated/ai/guidelines.md` first** for important guidelines on how to correctly use Convex APIs and patterns. The file contains rules that override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running `npx convex ai-files install`.
<!-- convex-ai-end -->
