# Deploying

There are two environments. **Staging** follows `master`; **production** only changes when someone cuts a release.

| Environment | Deployed by | When |
|-------------|-------------|------|
| staging | `deploy-staging.yml` | Every commit that lands on `master` and passes CI |
| production | `release.yml` | When you run **Actions → Release (production) → Run workflow** |

Both call `deploy.yml`, which does the work for one commit and one environment. Running `deploy.yml` by hand (**Actions → Deploy → Run workflow**) redeploys any ref or tag to either environment, e.g. to retry a deploy that failed after the tag was cut.

## What a deploy does

1. **Deploy Convex**: `bunx convex deploy` pushes functions and schema to the environment's Convex deployment (picked by its deploy key).
2. **Build image and deploy UI**: builds the `Dockerfile`, pushes it to `ghcr.io/wolfymaster/woofx3-ui` tagged with the commit SHA and a floating tag (`staging` or `latest`), points the environment's Railway UI service at the SHA tag, and waits for Railway to report `SUCCESS`.

The UI job runs only if the Convex deploy succeeded, so a client never goes live calling functions that are not deployed yet. If the Railway deployment fails or crashes, the job fails and the run is red.

Staging has no marketplace of its own. Its Convex deployment holds the production marketplace's address (`MARKETPLACE_API_URL`), service token (`MARKETPLACE_CONVEX_TOKEN`) and buyer-token keys (`MARKETPLACE_BUYER_SIGNING_KEY`, `MARKETPLACE_BUYER_SIGNING_KEY_ID`), set once by hand with `bunx convex env set`. The deploy does not set them: the staging deploy key cannot write environment variables.

Deploys to one environment queue behind each other and are never cancelled partway.

## Releasing to production

`release.yml` runs [semantic-release](https://semantic-release.gitbook.io) on `master` and then deploys the tag it creates:

- The version comes from [conventional commits](https://www.conventionalcommits.org) since the last `ui-v*` tag: `feat` is a minor bump, `fix` and `perf` a patch, a breaking change a major one. Other types release nothing, and the run then ends without deploying.
- The head of `master` is tagged `ui-v<version>` and a GitHub release with notes is published. No commit is pushed back to `master`.
- That tag is deployed to production.

The desktop app is released separately from the same repository with `woofx3-v*` tags (see [woofx3 releases](/ops/woofx3-releases)). The UI release names its plugins and tag format on the command line so it never picks up the desktop app's `.releaserc.json`.

## The image

The UI is a static Vite build served by Caddy (`deploy/Caddyfile`):

- Any path that is not a file serves `index.html`, because Wouter routes on the client. Deep links and refreshes work.
- `/u/<slug>` is the public user page, a separate build in `dist/u` (see [User pages](../../developers/ui/user-pages.md)). Every `/u/` path that is not under `/u/assets/` serves `/u/index.html`, so the dashboard never answers one; bare `/u` and `/u/` redirect to `/`.
- Files under `/assets/` and `/u/assets/` are content-hashed and cached for a year. A missing asset is a 404, not `index.html`.
- Everything else, including `index.html`, is served `no-cache`, so a new deploy is picked up on the next load.
- Caddy listens on `$PORT`, which Railway sets (8080 when unset).

`VITE_CONVEX_URL` and `VITE_CONVEX_SITE_URL` are inlined at build time, so an image is tied to one Convex deployment. The build fails if either is missing.

To build and run it locally, from the `woofx3-ui` checkout with the engine checked out next to it:

```bash
docker build \
  --build-context engine=../woofx3 \
  --build-arg VITE_CONVEX_URL=https://<deployment>.convex.cloud \
  --build-arg VITE_CONVEX_SITE_URL=https://<deployment>.convex.site \
  -t woofx3-ui .
docker run --rm -p 8080:8080 woofx3-ui
```

The `engine` build context is the engine checkout. It supplies the engine's shared type package (`@woofx3/api`) and its composition package (`@woofx3/scene`, the scene editor's model and headless editor), which live outside this repository. Their dependencies are installed from the engine's workspace lockfile (`bun.lock` at its root), filtered to those two packages, so the context needs the root `package.json`, `bun.lock` and every workspace member's `package.json` as well as the two packages' sources. The deploy workflows check out exactly that subset of the engine.

## Secrets and variables

Everything environment-specific lives in the `staging` and `production` GitHub Environments (**Settings → Environments**), each with the names below. The workflow files hold no IDs or URLs.

| Name | Kind | Purpose |
|------|------|---------|
| `CONVEX_DEPLOY_KEY` | secret | Deploy key of that environment's Convex deployment |
| `RAILWAY_TOKEN` | secret | Railway project token for the woofx3 project, scoped to that environment |
| `VITE_CONVEX_URL` | variable | The environment's Convex URL (`*.convex.cloud`), baked into the bundle |
| `VITE_CONVEX_SITE_URL` | variable | The environment's Convex HTTP actions URL (`*.convex.site`), baked into the bundle |
| `VITE_TURNSTILE_SITE_KEY` | variable | Cloudflare Turnstile site key, baked into the dashboard and user page bundles. Required: password sign-up needs it (see [Sign-up challenge](../../developers/ui/auth-onboarding.md#sign-up-challenge)), and user page forms use it (see [Forms](../../developers/ui/user-pages.md#forms)) |
| `VITE_MARKETING_URL` | variable | Optional. Origin of the marketing site the dashboard links to; defaults to `https://woofx3.tv`. Set on staging |
| `VITE_SENTRY_DSN` | variable | Optional. DSN of the Sentry project the web app reports errors, traces and logs to, baked into the bundle. Empty turns it off. The desktop app never reports, and neither does the public user page |
| `SENTRY_AUTH_TOKEN` | secret | Optional. Sentry token used to upload source maps while the image builds. Without it no source maps are made and Sentry shows minified stack traces. Docker reuses a cached build of an unchanged commit, so set it before the deploy that should upload |
| `VITE_POSTHOG_KEY` | variable | Optional. PostHog project key (`phc_...`), the marketing site's variable name, baked into the bundle. Empty turns analytics off: no banner, no requests |
| `VITE_POSTHOG_HOST` | variable | Optional. PostHog's ingestion host; defaults to `https://us.i.posthog.com` (`https://eu.i.posthog.com` for an EU project) |
| `SEED_ACCOUNT_EMAIL`, `SEED_ACCOUNT_PASSWORD` | secrets | Optional, `staging` only. The [test account](./previews.md#the-test-account) seeded there |
| `RAILWAY_ENVIRONMENT_ID` | variable | Railway environment of the UI service |
| `RAILWAY_SERVICE_ID` | variable | Railway UI service in that environment |

The deploy does not manage Convex environment variables (`AUTH_TWITCH_*`, `SITE_URL`, JWT keys, storage configuration). They are set on the production deployment in the Convex dashboard.

Railway pulls the image from GHCR. The `woofx3-ui` package must be public, or the Railway service needs registry credentials (a GitHub token with `read:packages`). The image holds only the public client bundle.

### Error tracking

The Convex backend's errors reach Sentry through Convex's own exception reporting integration, set up per deployment in the Convex dashboard; no code or variable here is involved. Preview images take `VITE_SENTRY_DSN` from the `preview` environment and upload no source maps.

### Content policy

`deploy/Caddyfile` sends a `Content-Security-Policy-Report-Only` header with the dashboard, so that a script from anywhere but our own origin, the payment provider, the sign-up challenge or Cloudflare's own web analytics (which Cloudflare adds to proxied pages unless that is switched off in its dashboard) is noticed. It blocks nothing. The app logs each violation as a warning, "Content policy violation" (`client/src/lib/content-policy.ts`), which reaches Sentry's logs with the directive and the blocked address. To enforce it, wait until those logs show only sources that should be blocked, then rename the header to `Content-Security-Policy`. A new third-party script needs its host added there, and a changed inline script in `client/index.html` needs its new hash. The desktop app has its own policy (`companion/src-tauri/tauri.conf.json`), and the public user page under `/u/` has none.

### Page counts by Cloudflare

Cloudflare adds its Web Analytics script (`static.cloudflareinsights.com/beacon.min.js`) to every page it proxies, checkout and the public user pages included. It is not in this repository. It runs for every visitor without asking, whatever they answered on the consent banner, and does not honour Do Not Track or Global Privacy Control. It counts page views, route changes in the app included, and measures load times. It sets no cookies, uses no browser storage and removes query strings from addresses, and [Cloudflare states](https://www.cloudflare.com/web-analytics/) that it does not fingerprint visitors to show analytics. The content policy above expects it. It is switched on or off in Cloudflare's dashboard under Web Analytics; the privacy policy on the marketing site describes it, so change that too.

### Funnel analytics

The web app records the funnel steps the marketing site cannot see, only after the person answers **Allow** on the consent banner (changeable under Your settings). A browser sending Do Not Track or Global Privacy Control is never asked or tracked. PostHog records no pageviews, autocapture, session recording or `identify`, and query strings are stripped from the URLs PostHog adds. The browser sends straight to PostHog's host: unlike the marketing site's server, the app's static file server has no proxy, so blockers that drop PostHog drop these events.

| Event | Properties | Recorded when |
|---|---|---|
| `sign_up_completed` | none | A signed-in account is under ten minutes old, once per browser |
| `checkout_started` | `plan`, `interval` | A plan checkout was created and the browser is about to leave for it |
| `checkout_completed` | none | The page waiting on that checkout confirms the payment |

## Platform token encryption

Convex keeps each instance's Twitch grant (`platformLinks`) so it can renew the access token and hand it to the engine. The access and refresh tokens are stored encrypted with AES-256-GCM (`convex/lib/tokenCipher.ts`), so a database export or a dashboard data view alone does not give them away. Only Convex functions running in actions open them, through `convex/lib/platformLinkTokens.ts`; no query returns them, sealed or not, to a browser or to the ops API.

Each kind of token has its own key, so one can be replaced without touching the other:

| Convex variable | Seals | Key id |
|-----------------|-------|--------|
| `PLATFORM_TOKEN_ENCRYPTION_KEY` | Streamer grants in `platformLinks` and the Twitch connect handoff | `p1` |
| `VIEWER_TOKEN_ENCRYPTION_KEY` | Viewer grants in `viewerPlatformTokens` ([Viewer sign-in](../../developers/ui/viewer-sign-in.md)) | `v1` |

Each key is 32 random bytes, base64url: `openssl rand -base64 32 | tr '+/' '-_' | tr -d '='`. Set it on the production deployment and in the preview default variables (previews get their own value; their links are thrown away with the deployment). A sealed value starts with its key id (`p1.…`), so a later rotation can tell values sealed under the old key from the new one. Changing a key without resealing makes every grant it sealed unreadable: streamers would have to reconnect Twitch.

Without `PLATFORM_TOKEN_ENCRYPTION_KEY`, connecting Twitch and every Twitch call fail rather than store or read a token in the clear.

## Rolling back

- **UI**: in Railway, open the UI service's deployments and redeploy an earlier one. Each deployment is pinned to an image SHA, so this restores that exact build. The next release (or, on staging, the next merge to `master`) deploys over it.
- **Convex**: there is no automatic rollback. Revert the change on `master` and merge; the revert reaches staging at once and production with the next release. A schema change that existing documents cannot satisfy fails `convex deploy`, which also stops the UI job, so fix the data or the schema before retrying.

A UI rollback that predates a Convex change can call functions whose arguments have since changed. Roll back both together when a change touched both.

## Data migrations

Tracked migrations use the `@convex-dev/migrations` component: each one is defined in a file under `convex/migrations/` and run by name through the runner (add `--prod` for production):

```bash
bunx convex run migrations/index:run '{"fn": "migrations/<file>:<name>"}'
```

The component records progress per migration:

- **The runner returns before the migration is done.** A table larger than one batch (100 documents by default) keeps running in the background after the command prints `Migration started.` Watch it until `state` is `success`:
  ```bash
  bunx convex run --component migrations --watch lib:getStatus '{"names": ["migrations/<file>:<name>"]}'
  ```
- **Running it again is safe.** While it is in progress the runner only reports `Migration running.`; once finished it reports `Migration already done.` and changes nothing.
- **Stopping and resuming.** `bunx convex run --component migrations lib:cancel '{"name": "migrations/<file>:<name>"}'` stops it after the current batch. Running the same `migrations/index:run` command again, without `reset`, resumes from the stored cursor. A migration that failed resumes the same way once the cause is fixed.
- **`"reset": true` starts over from the first document.** It skips the in-progress check, so only use it when `lib:getStatus` shows the migration is not `inProgress`, for example to run a finished migration again after an operator fixed data by hand. Every migration here is idempotent, so a rerun only touches what still needs it.

### Organization migrations

These bring existing data to the organization model. Each one runs to `success` before the next (the chain below does that for you). The table lists them in the order they were designed; the command to run is in [Starting the chain](#starting-the-chain):

| Step | Command `fn` | Why it goes here |
|---|---|---|
| M1 | `migrations/organizations:orgOwnerRows` | Gives each org its owner row and the owner its engines. M2 relies on the owner being known so it never makes the owner an admin. |
| M2 | `migrations/organizations:orgMembershipFromEngines` | Puts every engine member in the engine's org; engine owners who do not own the org become org admins. |
| M5 | `migrations/organizations:checkOrgInvariantsAll` | Read-only report, run directly: `bunx convex run migrations/organizations:checkOrgInvariantsAll`. |

M1 and M2 converge in either order. The chain below is still the one to use.

Billing is not migrated here. The management plane owns subscriptions, trials and exemptions, and pushes each org's billing projection to Convex. An org's billing record is created by `ensure`, which Convex calls when the org gets its first managed engine. An org with no projection yet is gated as an org with no subscription is: its entitlements are the code defaults with no plan, and nothing is refused.

### Deleted engine credentials

Run `migrations/deletedEngineCredentials:clearDeletedEngineCredentials` once in each deployment. It drops the credentials an instance kept from a hosted engine that was deleted, so its owner can set up a new one. Engines deleted from now on lose them as they go, and a second run changes nothing.

### Setup import migration

| Command `fn` | What it does |
|---|---|
| `migrations/setupImportCanonicalEvents:setupImportCanonicalEvents` | Rewrites the trigger event of each stored import item to the engine's current event name (`channel.follow` to `follow.received`, `chat.command.<word>` to `command.<word>.invoked`). Message text and the report are untouched, and a second run changes nothing. Run it once in production; engines no longer match the old names. |

### Starting the chain

Start it as soon as the "Deploy Convex" job goes green, while the UI image is still building. The migrations do not depend on each other, so they run in one chain (each starts when the previous one finishes):

```bash
bunx convex run migrations/index:run '{"fn":"migrations/organizations:orgOwnerRows","next":["migrations/organizations:orgMembershipFromEngines"]}'
```

Then watch the last one (`migrations/organizations:orgMembershipFromEngines`) with `lib:getStatus` until it reports `success`, and run M5 (`bunx convex run migrations/organizations:checkOrgInvariantsAll`). If one in the chain fails, the chain stops there: fix the cause and run the same command again; finished migrations are skipped.

M5 returns `total` and a list of `violations`, each with an `invariant`, the `accountId` and, where it applies, the `userId` or `instanceId`. `total` must be `0` before the old plan-assignment shapes are removed. `overSeatLimit` lists orgs with more members than their plan's seats; that is on purpose (M2 keeps everyone who already had access) and is not a violation: those orgs keep their members and only stop taking new ones. What each violation means and how to resolve it is in [Organization migration runbook](./org-migrations.md).

## The docs site

`docs.woofx3.tv` serves the guide and developer pages from this repository's `docs/` and the engine pages from woofx3, behind a small router Worker (`docs-router/` in woofx3-maintenance). Each repo deploys its own Worker with static assets; the router reaches them through service bindings, so they have no address of their own.

`docs.yml` builds `docs/` and runs `wrangler deploy` for the `woofx3-docs-guide` Worker on every push to `master` that touches `docs/**`, and on **Actions → docs → Run workflow**. Pull requests only build (the `docs` job in `ci.yml`); they are never deployed. After the deploy it fetches `/` and `/developers/` on the live host and fails on anything but 200.

The job runs in the `docs` GitHub environment, restricted to `master`, which holds:

- the secret `CLOUDFLARE_API_TOKEN`: a token limited to Workers Scripts (edit) on the account;
- the variable `CLOUDFLARE_ACCOUNT_ID`.

The workflow fails first with the missing name if either is unset.

**First deploy.** A router deploy fails while a Worker it binds to does not exist, so deploy both docs Workers before the router: run `docs.yml` here with **skip_smoke** ticked (the host does not answer yet), run the same workflow in woofx3, then deploy the router. Add a Worker-less route for `docs.woofx3.tv` in the backoffice zone editor before the router's custom domain goes live; the production edge router answers 404 for a host it has no route row for. Later deploys need no ordering.
