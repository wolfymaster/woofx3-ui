# Pull request previews

A pull request from a branch in this repository labelled `preview` gets its own running copy of the UI, built from the branch, with its own Convex backend and optionally its own engine. `.github/workflows/preview.yml` runs it; nothing needs to be run by hand. Pull requests without the label get no preview.

To review several pull requests in one preview, merge their branches into an integration branch, open a draft pull request for it, and label that one.

| What | Where |
|------|-------|
| UI | `https://pr-<n>-woofx3-ui.woofx3.com` |
| Convex | a Convex preview deployment named `pr-<n>` |
| Engine (optional) | `https://<release>.woofx3.com`, with dots made dashes: `v0.3.1` → `v0-3-1.woofx3.com` |

## What happens

When the `preview` label is added, and on every later push (and when the description changes):

1. **Convex**: `bunx convex deploy --preview-create pr-<n>` pushes the branch's functions and schema to the pull request's preview deployment, creating it on the first push, then seeds it (see [Seeding](#seeding)). `SITE_URL` on that deployment is set to the preview's address. Convex replaces the deployment on every push, so its `*.convex.site` address changes each time; OAuth callbacks go through production instead (see [OAuth in a preview](#oauth-in-a-preview)).
2. **Image**: the `Dockerfile` is built against that deployment's URLs and pushed as `ghcr.io/wolfymaster/woofx3-ui:pr-<n>-<sha7>`. The production deploy uses the bare commit SHA, so the two never share a tag.
3. **Maintenance API**: `scripts/preview-ui.sh up` asks the **staging** maintenance API to create the preview, or to redeploy it to the new tag. The staging API (not production's) owns every preview UI and preview engine, so they are listed by staging's database and never by production's. It places it as a service in the staging customer project on Railway, the project every staging engine runs in, attaches `pr-<n>-woofx3-ui.woofx3.com` as a Railway custom domain, writes the CNAME and ownership TXT record Railway asks for into the `woofx3.com` zone on Cloudflare, and waits for Railway's certificate.
4. **Engine**: if the preview names an engine release, the maintenance API pairs it with the preview engine running that release, creating the engine in the same project when there is none. The workflow then sets `PREVIEW_ENGINE_URL`, `PREVIEW_ENGINE_VERSION` and `PREVIEW_ENGINE_REGISTRATION_TOKEN` on the Convex preview deployment.
5. A sticky comment on the pull request says where the preview is, or where it failed.

Removing the label stops further deploys but leaves the preview running. When the pull request closes, merged or not, `scripts/preview-ui.sh down` removes the UI preview and its DNS records. The Convex preview deployment is left for Convex to clean up, which it does for preview deployments on its own.

## Seeding

A preview deployment starts with empty tables, but some features read tables that only operators fill, with `bunx convex run` against production. The platforms offered during onboarding (`setupPlatforms`) are one: without rows, onboarding stops at "No platforms are set up to choose from yet".

`convex/seeds/preview.ts` fills those tables. The deploy step runs it with `--preview-run seeds/preview:default` after every push, once the functions are live; Convex ignores `--preview-run` on a production deploy.

When a feature depends on another operator-filled table:

1. Put the seed in an exported helper that takes a `MutationCtx`, next to the table's other functions, and have its own `seedDefaults`-style internal mutation call it (see `seedDefaultSetupPlatforms` in `convex/setupPlatforms.ts`).
2. Call the helper from `convex/seeds/preview.ts`.

Every seed runs on every push, so it must be idempotent and must leave alone rows it did not insert, including ones edited by hand in the preview. Seed only what is safe to commit: secrets such as the OAuth apps in `integrationCredentials` are not seeded, so the integrations that need them do not work in a preview.

To seed a preview by hand, e.g. after clearing a table in the dashboard, use the preview deploy key:

```bash
CONVEX_DEPLOY_KEY=<preview deploy key> bunx convex run --preview-name pr-<n> seeds/preview:default
```

### The test account

Every preview and staging can have one password account ready to sign in, so nobody registers for each. Set two secrets in the `preview` and in the `staging` GitHub Environment (never in `production`):

| Name | Purpose |
|------|---------|
| `SEED_ACCOUNT_EMAIL` | The account's email address |
| `SEED_ACCOUNT_PASSWORD` | Its password, at least 8 characters |

`scripts/seed-test-account.sh` copies them to the Convex deployment and runs `convex/seeds/testAccount.ts`, on every preview push and every staging deploy. The account is made the way a sign-up makes one, with the address already verified and no bot check. It is a new account and nothing more: it still goes through onboarding for a plan and an engine.

- The seed refuses any deployment whose `SITE_URL` is not below `woofx3.com`, whatever else is set, so it cannot run in production.
- An account that exists keeps its password. After changing the secret, new previews have the new password; on staging, reset it from the sign-in page or delete the user first.
- When another user holds the address, verified, the seed leaves it alone and answers `email_in_use`: a new password account would sign in as that user. A Twitch user whose address is not verified is no obstacle, and stays a separate user.
- Both secrets unset skips the seed. These sites are on the public internet, so anyone who guesses the password is in.

## Setup without Twitch

A preview can be onboarded with a password account, so automated tests can get through setup without signing in to Twitch. The workflow sets `PREVIEW_DEPLOYMENT=true` on the preview deployment (`convex/lib/previewDeployment.ts`), and with it setup changes in these ways:

- After sign-up, onboarding asks how to run the engine: "Connect this preview's engine" (`button-connect-preview-engine`) connects the paired engine, with no form unless that fails.
- **Connect your streaming platform** shows **Skip for now** (`setup.skipTwitch`, refused elsewhere). Skipping finishes setup, and the onboarding guard does not send the user back for a link (`SetupStatus.twitchRequired`).
- Connecting Twitch instead works as in production.
- Applying setup installs the Twitch module even if skipping recorded no consent for it, approving what its build asks for (`platformsToApply`). The default alerts need its triggers, and test events work without a linked account.

Nothing else changes: features that act on Twitch, such as chat commands, still need a link. Production never sets the variable, so its setup is unchanged.

## Choosing an engine

The engine release comes from, in order:

1. A line in the pull request description: `engine-version: v0.3.1` (backticks around the value are fine).
2. The `ENGINE_VERSION` variable of the `preview` GitHub environment.
3. Neither: `latest`.

`engine-version: none` in the description gives the preview no engine, and onboarding in it asks for an engine URL as usual.

The value must be a release tag with its leading `v` (`v0.92.0`, not `0.92.0`), a pull request build (`pr-<n>-<sha7>`), `latest` or `none`. The maintenance API names the shared engine after the tag, lowercased with each run of other characters made a hyphen (`v0.92.0` → `v0-92-0`), and that name must be at most 30 characters and look like `v<number>…` or `pr-<number>-…`. The workflow checks this first and fails before building anything, with the accepted forms in the error.

A preview's creation request is cached by the maintenance API for its pull request and image tag. If the first run was refused, fixing the description is not enough to retry with the same tag: push a new commit, which gives a new image tag.

`latest` means the release the maintenance API pins for customers. Any image tag the engine repository publishes works, including its own pull request builds (`pr-<n>-<sha7>`).

Engines are **shared by release**: every preview naming `v0.3.1` uses the one engine at `v0-3-1.woofx3.com`, which registers each preview as its own client. Changing the release in the description moves the preview to the other engine on the next run, removing the line moves it to the default, and `none` unpairs it.

An engine whose provisioning failed is retried the next time a preview asks for its release, so pushing again is how a failed engine is repaired.

An engine is removed when the last preview using it goes: when its pull request closes, or when it moves to another release. Label the pull request `keep-preview-engine` before closing it to keep the engine for later previews. Every preview and engine also expires 72 hours after its last push, so one whose pull request stalls does not run forever.

In a paired preview, onboarding fills in the engine's URL. Registering it presents the engine's registration token from the Convex deployment; the browser never sees the token.

## Secrets and variables

These live in the `preview` GitHub Environment (**Settings → Environments → preview**).

| Name | Kind | Purpose |
|------|------|---------|
| `CONVEX_PREVIEW_DEPLOY_KEY` | secret | Preview deploy key from the Convex dashboard (**Project settings → Preview deploy keys**) |
| `STAGING_PREVIEWS_API_KEY` | secret | Staging maintenance API key with `engines:read,previews:write` for owner type `github` (`bun run keys:create` against the staging database). It creates and removes the preview UIs and engines. It is not the billing key below |
| `PREVIEW_BASE_DOMAIN` | variable | `woofx3.com`; must match the maintenance API's `PREVIEW_BASE_DOMAIN` |
| `ENGINE_VERSION` | variable | Optional. The engine release previews get when their description names none (`latest` when unset) |
| `STAGING_MAINTENANCE_API_URL` | variable | The staging maintenance API (real providers, Stripe test keys). Previews are provisioned through it, and the preview's Convex deployment gets it as `MAINTENANCE_API_URL` for billing |
| `STAGING_MAINTENANCE_API_KEY` | secret | Staging API key with `billing:read`, `billing:write`, `engines:read`, `engines:write`, `email:send` and `engine-events:write`. Set on the Convex deployment as `MAINTENANCE_API_KEY`, which billing uses for both owners until `MAINTENANCE_BILLING_ORG_KEY` and `MAINTENANCE_BILLING_USER_KEY` are set |
| `STAGING_MAINTENANCE_WEBHOOK_SECRET` | secret | the callback secret of that same API client, printed once by `keys:create`. The staging API signs every engine callback with it and the preview rejects the callbacks (HTTP 401) when it differs, which leaves a new engine at "Setting up" |
| `STAGING_OPS_API_SECRET` | secret | The secret the staging API presents to a preview's ops API. Set on the Convex deployment as `OPS_API_SECRET` |
| `MARKETPLACE_API_URL` | variable | The production marketplace's origin. Previews and staging have no marketplace of their own; set on the preview's Convex deployment as `MARKETPLACE_API_URL` |
| `MARKETPLACE_CONVEX_TOKEN` | secret | The production marketplace's service token for the UI's Convex deployment. Set on the Convex deployment under the same name; without it free installs and purchases are refused |
| `MARKETPLACE_BUYER_SIGNING_KEY`, `MARKETPLACE_BUYER_SIGNING_KEY_ID` | secret | The keys that sign buyer tokens, the same as production's |

Other Convex environment variables a preview needs (`AUTH_TWITCH_*`, JWT keys, storage configuration, and the two OAuth variables below) come from the Convex project's default environment variables for preview deployments, set in the Convex dashboard.

The staging maintenance API needs its own configuration for previews, described in its `CLAUDE.md`: a Railway project token for the staging customer project's environment (its `RAILWAY_TOKEN`, which `RAILWAY_PREVIEW_TOKEN` may repeat), that environment registered as its preview pool, the Cloudflare zone of `woofx3.com` (`CLOUDFLARE_PREVIEW_ZONE_ID`, with DNS edit on the API token), and `UI_IMAGE_REPOSITORY`.

The preview pool shares that Railway project and environment with the customer pool and is registered once against the staging database with `bun run pools:add railway preview <projectId> <environmentId> us-east4` and enabled on the backoffice's Placement page. Keep the fake preview pool disabled: while it is enabled, a preview can be placed on the fake host and never run.

Railway and the maintenance API pull the image anonymously from GHCR, so the `woofx3-ui` package must be public.

## Billing in a preview

Billing in a preview runs against the **staging** maintenance API (`https://maintenance.woofx3.com`, Railway service `woofx3-maintenance-api-staging` in the woofx3 project's staging environment), never production. The staging API holds the Stripe **test-mode** key and webhook secret; the UI's Convex deployment holds no Stripe credentials at all, it only calls the API, and the API calls back to the Convex deployment's ops API.

| What | Where it comes from | Set by |
|------|---------------------|--------|
| `MAINTENANCE_API_URL`, `MAINTENANCE_API_KEY`, `OPS_API_SECRET`, `MAINTENANCE_WEBHOOK_SECRET` on the preview's Convex deployment | the four `STAGING_*` entries of the `preview` environment (table below); the step fails when the webhook secret is unset | the workflow's "Point the preview deployment at the staging maintenance API" step, on every push, so a Convex data reset or a new deployment is repaired by the next push |
| `STRIPE_SECRET_KEY` (`sk_test_` or `rk_test_`), `STRIPE_WEBHOOK_SECRET` (the test endpoint's `whsec_`) | staging Railway variables | once, by the owner |
| `STRIPE_TAX_ENABLED=false` | staging Railway variable | the workflow (see below), and once by the owner. The test-mode sandbox has no Stripe Tax setup, and Checkout refuses automatic tax there |
| `BILLING_PORTAL_URL` (the preview's address plus `/account/`), `OPS_API_URL` (its Convex site URL) and `ENGINE_UI_URL` (the preview's address, the dashboard origin engines created from now on admit) | staging Railway variables | the workflow's "Point the staging maintenance API at this preview" step, on every push |
| Stripe webhook | the test-mode endpoint points at `https://maintenance.woofx3.com/v1/billing/webhooks/stripe` and lists the 17 events of the maintenance README | once, by the owner |

The staging service holds one return origin and one ops API URL, so **one preview at a time** completes a hosted checkout and receives billing updates: the last preview pushed. Push the preview you are testing (or re-run its workflow) after another preview has been pushed. The step runs `scripts/preview-staging-billing.sh`, which writes the variables through Railway's API and waits for the redeployed service to answer `/healthz`.

If a value below is unset the workflow warns and skips the step; the preview still deploys, with billing unavailable or pointing at another preview.

### One-time setup (owner)

In the `preview` GitHub environment:

| Name | Kind | Value |
|------|------|-------|
| `STAGING_MAINTENANCE_API_URL` | variable | `https://maintenance.woofx3.com` |
| `STAGING_MAINTENANCE_API_KEY` | secret | a staging API key with `billing:read`, `billing:write`, `engines:read`, `engines:write`, `email:send`, `engine-events:write` (`bun run keys:create` in woofx3-maintenance against the staging database) |
| `STAGING_MAINTENANCE_WEBHOOK_SECRET` | secret | the callback secret of that same API client, printed once by `keys:create`. The staging API signs every engine callback with it and the preview rejects the callbacks (HTTP 401) when it differs, which leaves a new engine at "Setting up" |
| `STAGING_OPS_API_SECRET` | secret | the staging service's `OPS_API_SECRET` (read it from Railway; it must be the same value) |
| `STAGING_RAILWAY_TOKEN` | secret | a Railway **project token** for the woofx3 project's staging environment (Project settings, Tokens) |
| `STAGING_RAILWAY_PROJECT_ID` | variable | `40e17f42-42ac-4005-8b4a-3359bacec30e` |
| `STAGING_RAILWAY_ENVIRONMENT_ID` | variable | `8fe5798a-b552-46b2-b537-8fd0ed68d820` (staging) |
| `STAGING_RAILWAY_SERVICE_ID` | variable | `8e0184a1-ce0d-4e15-8172-e2fe689c39fa` (`woofx3-maintenance-api-staging`) |

### Checks before testing a checkout

1. `curl https://maintenance.woofx3.com/v1/billing/prices` lists Basic, Starter and Pro with the amounts `curl https://maintenance.woofx3.tv/v1/billing/prices` returns. Both read the `billing_prices` table; Checkout charges the Stripe price found by lookup key, so a table that disagrees with Stripe shows one price and charges another. Production's rows were entered in the backoffice after the migration seeded the original list prices; staging's database is not behind the production backoffice, so after a fresh staging database (or whenever production's prices change) add the same rows in staging's database, a month that has begun, never editing a row:

   ```sql
   INSERT INTO billing_prices (tier, billing_interval, effective_from, amount_cents, lookup_key, created_by, created_at)
   VALUES
     ('starter', 'month', date_trunc('month', now())::date, 2499, 'woofx3_starter_month', 'staging-sync', now()),
     ('starter', 'year',  date_trunc('month', now())::date, 24000, 'woofx3_starter_year', 'staging-sync', now()),
     ('pro', 'month', date_trunc('month', now())::date, 4999, 'woofx3_pro_month', 'staging-sync', now()),
     ('pro', 'year',  date_trunc('month', now())::date, 50000, 'woofx3_pro_year', 'staging-sync', now())
   ON CONFLICT (tier, billing_interval, effective_from) DO NOTHING;
   ```

   (Run it in Railway: staging environment, `Postgres-oV4L`, Data tab. Never run it against production.)
2. The staging API's `STRIPE_SECRET_KEY` begins `sk_test_` or `rk_test_`; never a live key.
3. The pull request carries the `preview` label and its workflow run is green; the "Point the staging maintenance API at this preview" step did not warn.

### Testing a checkout

Sign up in the preview and finish setup, then open Plans. Pay with Stripe's test card `4242 4242 4242 4242`, any future expiry, any CVC and postal code. After the return, the account shows the plan. Upgrades (Basic to Starter) are charged at once; a move down is booked for the end of the period. The test endpoint's Stripe dashboard lists each event delivered.

## OAuth in a preview

Twitch and Spotify redirect only to callback URLs registered on their applications, and a preview's own address changes with every push. So a preview sends its callbacks to production, which forwards each one to the preview that started it:

1. The preview builds its `redirect_uri` from `OAUTH_CALLBACK_BASE_URL` (production's site URL) instead of its own (`convex/lib/oauthCallback.ts`).
2. Its OAuth `state` names the preview's own site URL and is signed with `OAUTH_STATE_SECRET` (`convex/lib/oauthState.ts`).
3. Production's callback route sees a state naming another deployment, checks the signature, and redirects the request, query unchanged, to the same path on that deployment. A state with no valid signature is refused, so production never hands an authorization code to a deployment that does not hold the secret.
4. The preview handles the callback as usual and returns the browser to its own UI.

| Where | Variable | Value |
|-------|----------|-------|
| Production deployment | `OAUTH_STATE_SECRET` | A long random value, e.g. `openssl rand -hex 32` |
| Preview default variables | `OAUTH_STATE_SECRET` | The same value |
| Preview default variables | `OAUTH_CALLBACK_BASE_URL` | Production's site URL, `https://<production>.convex.site` |

Only production's callback URLs need registering with each provider. Forwarding runs in production's code, so OAuth in previews works only once production runs a release that has it.

## Limits

- Pull requests from forks get no preview: GitHub gives their workflows no secrets.
