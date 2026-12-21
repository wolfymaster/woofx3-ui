# Agent guidance (woofx3-ui)

Orientation for automated coding agents working in this repository. **Authoritative contracts and tables:** read **`CLAUDE.md`** (engine↔UI handshake, `instanceId` / `applicationId`, webhook rules, task management).

## What this is

Multi-tenant **control plane** (React + Vite + Convex): auth, instances, assets, module catalog, workflows UI, scenes, browser overlays. **Not** the woofx3 engine — engine code lives in the sibling mono-repo (`~/code/wolfymaster/woofx3`). Twitch-only today; model is platform-abstracted.

- **Convex** — multi-tenant backend; proxies to each customer’s engine by `instanceId`.
- **Engine instances** — separate deployments; speak to the UI via Convex actions (server `fetch`) and **webhooks** back to Convex.

## Documentation (architecture and design)

Narrative docs live under **`docs/`** (VitePress, `docs/package.json`). They describe routes, shells, and how screens use Convex vs legacy TanStack Query paths.

- Entry: `docs/index.md` — product tour: `docs/developers/ui/overview.md` — patterns/ADRs: `docs/developers/patterns/`

```bash
bun run docs
bun run docs:build
```

## Engine ↔ UI — rules agents must follow

- **`instanceId`** = Convex `instances` document `_id`. **`applicationId`** = engine-internal; Convex stores the value returned after registration. Neither side invents the other's ID.
- **UI → engine (mutations that should be trusted):** browser → **Convex action** → engine HTTP API. **Do not** call the engine from the browser for these paths.
- **All engine API calls from Convex use capnweb HTTP batch RPC** via `createEngineRpcSession(url, clientId, clientSecret)` in `convex/lib/engineInstanceUrl.ts`. This creates a gateway, calls `gateway.authenticate()`, and returns the Api stub — all pipelined in one batch.
- **capnweb HTTP batch is single-use**: the batch fires on the first `await` and the session is consumed. Never `await` authenticate separately — chain the API call: `await createEngineRpcSession(...).someMethod()`. Multiple independent calls need separate sessions. Convex does not support WebSocket, so `newWebSocketRpcSession` cannot be used in Convex actions.
- **The browser never connects to the engine.** An instance's client id and secret are a service token that only Convex holds: no query or action may return them to a browser. Engine calls go through Convex actions (`convex/engineLive.ts`, `instanceEngine` in `convex/lib/instanceEngine.ts`), and pushed stream events reach the browser as `stream.event.pushed` callbacks stored by Convex.
- **Engine → UI:** events go through the woofx3 maintenance event queue, which posts them in batches to `/api/engine-events/batch`; each event handler is a plain function called from `convex/lib/engineEvents/dispatch.ts` and must be **idempotent**. Requests the engine waits on POST to `/api/webhooks/woofx3` with an `Authorization: Bearer <callbackToken>` header.

Account sharing is **Convex-only**; the engine has no user/account model.

## Commands

Use **`bun`** / **`bunx`** (not npm/npx/node for project scripts).

```bash
bun run dev
bun run build
bun run check
bunx convex dev
bunx convex deploy
bunx biome check .
bunx biome check --write .
```

Verify with **`scripts/check.sh`**: it runs CI's checks for what changed and prints one PASS/FAIL line each (`--quick` skips tests and the build). Create worktrees with `../woofx3/scripts/worktree.sh new <branch>` so the engine checkout sits beside this one; see `CLAUDE.md`.

## Convex

<!-- convex-ai-start -->
This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read `convex/_generated/ai/guidelines.md` first** for important guidelines on how to correctly use Convex APIs and patterns. The file contains rules that override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running `npx convex ai-files install`.
<!-- convex-ai-end -->

Summary (see `CLAUDE.md` for the full list): `internal*` for private APIs; validators on all functions; **indexes** instead of `.filter()` on queries; prefer `.take(n)`; actions use `ctx.runQuery` / `ctx.runMutation`; no `"use node"` in query/mutation files; `fetch()` is fine in default runtime.

## Path aliases

`@/` → `client/src/`, `@shared/` → `shared/`, `@convex/` → `convex/`, `@assets/` → `attached_assets/` (see `tsconfig.json` / `vite.config.ts`).

## Code conventions (short)

**Programming principles** (expanded in **`CLAUDE.md`**):

- **Tiger Style**: fail fast; assert and validate; do not stay in undesirable states.
- **Explicit** over implicit; **sparse** comments that say *why* and make sense with only the repository (never narrate what changed — that goes in the commit/PR); **optimize for the reader**.
- **Braces** on all `if` / `else` / `for` / `while` bodies.
- **Composition** and TypeScript **interfaces** over inheritance; **established patterns**; **design for change** (less code you regret later).
- **Git**: second-guess bad fits—commit or branch and try another approach. **Never** add `Co-Authored-By` trailers to commits.
- **Verification**: run `bun run check`, `bunx biome check .`, and relevant tests; keep **green** before stacking new features.
- **Have fun**: creative, expressive work and solid engineering reinforce each other.

- **Biome** — 2 spaces, double quotes, semicolons, ES5 trailing commas, 120 cols.
- **Wouter v3** — redirect with `<Redirect to="..." />`, or `navigate` in an effect when the redirect follows other logic.
- **State:** Nanostores for UI-only; Convex for persisted data.
- **Engine access:** through the engine gateway (`client/src/engine/`). Do not use deprecated `rpc-client.ts`.
- **Shadcn** in `client/src/components/ui/` — compose, don’t edit primitives.
- **Instance-scoped queries:** `useQuery(api.foo.bar, instance ? { instanceId: instance._id } : "skip")`.

## Layers

- **Frontend:** `client/src/` — AuthGuard → BroadcastShell → OnboardingGuard; ReactFlow workflow builder; scene editor.
- **Backend:** `convex/` — `http.ts` (Twitch OAuth, webhooks, browser source, OBS); `lib/storage/` adapters.
- **Shared code:** `shared/` (`@shared/*`) holds pure helpers both `convex/` and `client/` use; it imports neither Convex nor React.
- **Companion:** `companion/` — tray app (Tauri) that links itself to the instance when an admin signs in to the desktop app, and authenticates to Convex with a companion token; not a UI for managing woofx3. See `docs/developers/ui/companion.md`.

## Task management

Notion backlog database `272a5cd7-e93c-80ee-8420-e30b81942b08`. New work in **this** repo → tag **Project: UI** unless clearly engine-side. Task descriptions should be self-contained for implementers.

## Engine repo path

This project types against the woofx3 engine's shared TypeScript clients
(`@woofx3/api`, `@woofx3/common`), addressed by the relative path `../woofx3`
in both `tsconfig.json` and `vite.config.ts`. TypeScript `paths` are static, so
that path cannot be made configurable directly.

`bun install` runs `scripts/ensure-engine-path.mjs`, which checks `../woofx3`
resolves to the engine repo and symlinks it from `WOOFX3_ENGINE_PATH` when it
does not:

```bash
WOOFX3_ENGINE_PATH=/path/to/woofx3 bun run setup
```

A **git worktree** of this repo needs this: `../woofx3` resolves next to the
worktree, not next to the original clone. Without it the failure is
`Cannot find module '@woofx3/api/ui-schema'`, which does not hint that the
filesystem layout is the cause.
