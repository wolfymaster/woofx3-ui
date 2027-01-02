# Modules

**Routes:** `/stream/modules`, `/stream/modules/:id`, `/marketplace/upload`
**Primary files:** `client/src/pages/modules.tsx`, `client/src/pages/modules-settings.tsx`, `client/src/pages/module-install.tsx`, `client/src/hooks/use-installed-module-nav-items.tsx`, `client/src/components/modules/uninstall-module-dialog.tsx`

Installed modules live in the **Modules** group of the Stream sidebar, below Data. The group lists **Settings**
first, then every installed module, each row marked with where it came from (see below). Uploading a module stays in
the [Marketplace](./marketplace.md) tab (`/marketplace/upload`). The paths that held installed modules before still
answer and redirect (`legacyModulesRedirect` in `client/src/lib/marketplace-route.ts`): `/modules` and
`/marketplace/installed` go to `/stream/modules`, `/modules/:id` and `/marketplace/installed/:id` to
`/stream/modules/:id`, and `/modules/install` to the upload page. An integration's OAuth return,
`/modules?integration=…`, lands on the settings page, which shows its result.

## Module settings (`/stream/modules`)

One page with a card per installed module, each holding that module's settings
(the same `ModuleSettingsSections` the module page's Settings tab renders).
Each card reads the module's detail with `getModuleDetail`, so a module that
declares no settings has no card. The page also carries the module storage
warning, the OAuth result banner and the Modules intro.

## Installed modules

- **Convex** holds the repository of **engine-confirmed** modules: a `moduleRepository` row is only written after the engine sends a `module.installed` webhook. A module that is mid-install or whose delivery failed does **not** appear in the catalog — its state is communicated through transient events instead (see below).
- The sidebar, the settings page, the module page, the storefront and the upload page read the installed modules through the [engine gateway](../patterns/engine-gateway.md) (`modules.useInstalled`, an `InstalledModule` per module). The Convex adapter maps the `moduleRepository` rows; the direct gateway maps the engine's `listEngineModules`, cached and read again on `module.installed` and `module.deleted`.
- The sidebar entries (`useInstalledModuleNavItems`) list the installed modules, each marked **Built in** when it ships with the engine (only the direct gateway knows this), **Marketplace** when it records the listing it came from, or **Uploaded** when it was installed from an uploaded archive. Choosing one opens its page. With no module installed, the settings page offers to upload a module (where uploads are offered) or browse the marketplace. A built-in module offers no Remove: the engine cannot uninstall it.

## Module detail (`/stream/modules/:id`)

The id is an installed module's bare key or a marketplace id. A module that is not installed yet shows its marketplace detail with an install button, which is how a getting-started item opens a platform to install.


- Reads `api.moduleRepository.get` plus `api.triggerDefinitions.listByModule` and `api.actionDefinitions.listByModule` to show metadata and every trigger / action the module registered with the UI.
- Offers the same uninstall entry point as the listing page.
- What the Settings tab shows above a module's own settings comes from the app's marketplace mode (`MarketplaceMode` in `client/src/lib/marketplace-mode.tsx`), which each app root mounts: the hosted app's (`client/src/lib/hosted-marketplace-mode.tsx`) shows the webhook endpoints and the companion routing below; the desktop app's local mode shows neither (see [Local mode](#local-mode)).
- For an installed module with webhook triggers, the **Settings** tab lists each trigger's public URL with its last delivery (`api.inboundWebhooks.listForInstanceModule`, rendered by `client/src/components/modules/module-webhook-endpoints.tsx`). The handler's answer is relayed from this deployment's site origin, which also serves sign-in and OAuth callbacks, so it is sent inert (`Content-Security-Policy: sandbox; default-src 'none'`, `nosniff`) and an HTML, SVG or XML answer becomes a 502 (`convex/lib/inboundWebhookRelay.ts`).
- Settings declared `type: "secret"` render as write-only password fields: the engine never returns a secret's value, only whether one is set.
- A setting button with `action: { kind: "integration", integration: "<id>" }` connects an account. When the manifest declares that id under `oauth[]`, it is the module's own integration, connected through the engine (`convex/moduleOAuth.ts`): `moduleOAuth.start` sends the member to the provider with the module's client id (or, on a managed engine, the app woofx3 provides for that provider when the declaration fits it; see [Auth and onboarding](./auth-onboarding.md)) and PKCE; the callback (`/api/integrations/oauth/callback`, signed state forwarded like every OAuth callback) stores the authorization as a one-time handoff and returns to the module page with `?integration=<id>&oauth_code=…`; `moduleOAuth.finish` lets only the member who started it hand the code to the engine (`completeModuleOAuth`), which exchanges it and keeps the tokens where neither the dashboard nor module code can read them. A button naming an integration the manifest does not declare is shown disabled.
- Settings declared `type: "url"` render as URL inputs. The engine lets the module's code reach the origin of the URL entered there, and only the streamer can set it.

## Local mode

The desktop app's local mode serves the Modules group and a module's page with no account, through the direct gateway (see [Companion app](./companion.md#the-dashboard-s-two-modes)). Its marketplace mode (`client/src/desktop/local-marketplace-mode.ts`) leaves out what needs the hosted site:

- **Local endpoints.** The engine runs on this computer and dials a module's local endpoints itself, so there is no companion routing to explain and no setting the companion wrote.
- **Webhook endpoints.** Inbound webhooks are relayed by the hosted site, which local mode has none of.
- **Module OAuth.** Connecting an integration goes through an account; the direct gateway refuses it, and no connect ever returns to the page.
- **Uploads.** The direct gateway cannot install an archive yet, so local mode offers no upload and does not serve `/marketplace/upload`.

## Custom upload (`/marketplace/upload`)


Installs are **asynchronous** and correlated via a `moduleKey` echoed by the engine in its webhook callback.

1. The page uploads the ZIP to Convex storage (`assets.generateUploadUrl`), then calls the mutation `api.moduleRepository.uploadAndDeliver` with a **client-generated `moduleKey`**. This mutation records a `pending` `moduleRepository` row for the uploaded version, beside the row of any version already installed, and schedules the internal action `moduleEngine.deliverZipToInstance`.
2. `deliverZipToInstance` fetches the archive from storage, base64-encodes it, and calls `rpc.installModuleZip(fileName, zipBase64, { moduleKey })` on the engine. The engine performs the install in the background and sends back `module.installed` or `module.install_failed` through the event queue to `/api/engine-events/batch`, echoing the same `moduleKey` in `data.moduleKey`.
3. The UI follows the key with `useTransientEvent(instanceId, moduleKey)` from the engine gateway, which subscribes to `api.transientEvents.get`. Convex realtime pushes the event the moment the webhook handler emits it:
   - **`progress`** — surfaced by `deliverZipToInstance` transient errors or manual emits during delivery.
   - **`success`** — written by `moduleWebhook.processModuleInstalled`, which also upserts the `moduleRepository` row and its triggers/actions.
   - **`error`** — written on failure (delivery or engine-reported install_failed) with a human-readable message.

A hash of the in-browser zip is logged against the hash computed on the Convex side and the engine side to help diagnose byte-drift across the delivery.

## Update an installed module

There is no dedicated upgrade RPC — **an update is an install of the newer version**, the same licensed install (`api.marketplace.installWithLicense`) the Store's Install button makes.

- `moduleDetail.getModuleDetail` reports `latestVersion` for an installed module by fetching `GET /modules/{id}` from the marketplace, for the listing the module was installed from (`installedListing`: its install provenance, else the manifest id in its `moduleKey`). When it is newer than the installed `version`, `ModuleDetailPanel` shows an **Update to vX.Y.Z** button beside Remove.
- The action needs only the listing id, so `modules.tsx` derives it from the installed row (`installedListing`) rather than from how the panel was opened — the Update button is therefore reachable from the Modules group, not only from the Store, and a later edition (routed by the manifest id every edition shares) updates within its own edition.
- Both sides upgrade **in place**. The engine replaces the previous version's registrations under a unique constraint on module name, and `moduleWebhook.processModuleInstalled` patches the existing `moduleRepository` row (`findSupersededModule` matches on the version-free leading segment of the `moduleKey`) instead of inserting a second one. Keeping the `_id` stable is what keeps trigger/action definitions, functions, widgets, assets and resource instances pointed at the module across an upgrade. An **uploaded** upgrade already has its own `pending` row, so that row becomes the module's and `foldReplacedModuleRows` moves everything the replaced row owned onto it, then deletes the replaced row and its archive. The engine sync's modules step folds leftover duplicates the same way.
- `getModuleDetail` is an action, not a reactive query, so the panel refetches once the install's transient event reports success — otherwise it would keep rendering the superseded version and its "Update available" notice.

## Dev-tier modules

The marketplace can hold **dev-tier** modules: pushed to production for testing and hidden from the public catalog. This Convex deployment serves every streamer, so dev access is granted per engine rather than by configuration:

- **Flag.** `instances.marketplaceDevAccess`, set only by an operator: `bunx convex run instances:setMarketplaceDevAccess '{"instanceId": "…", "enabled": true}'`. No dashboard path sets it, because any owner could then opt their own engine in.
- **Token.** For a flagged engine, Convex sends the marketplace's read-only dev token (`MARKETPLACE_DEV_TOKEN` in the Convex environment) as a bearer credential. It never reaches the browser. A flagged engine with no token configured gets an error rather than a quietly public catalog.
- **One rule for every call.** `marketplaceFetch`, `fetchMarketplaceDownload` and `fetchMarketplaceListing` require a `MarketplaceAccess` (`convex/lib/marketplaceAccess.ts`), resolved from the engine with `marketplaceAccessForInstance`. There is no default, so a new call site cannot widen access by leaving the argument out. That is also why `api.marketplace.listModules` and `getModule` take an `instanceId`: the catalog differs between engines.
- **What the engine sees.** Only the presigned download URL, as for any marketplace install. It needs no credential.
- **Store.** Dev-tier listings carry `tier: "dev"` and show a **Dev** badge on their store card.

Revoking the flag hides the catalog's dev modules from that engine again; modules it already installed stay installed, and their detail view simply stops showing marketplace metadata.

## Module permissions (install review)

A manifest may declare a top-level `permissions` array (`twitch.moderation`, `twitch.channel`, ..., and `net:<host>` for each host its code sends requests to, shown as "Send data to `<host>`"). The **engine enforces** it: a module can only call a privileged capability it declares, and install refuses an id the engine does not know. What the UI adds is **consent**: the streamer sees what a module asks for and approves it before the engine is told to install it. The UI never grants or withholds a capability, and approving a permission here does not change what the engine allows.

- **Where they come from.** For an installed module, the `permissions` field of the manifest stored on its `moduleRepository` row (the manifest parsed at upload, or the engine's manifest fetched after a marketplace install). For a marketplace listing, the marketplace's `/modules/{id}` payload carries the permissions and local endpoints of its current build, read by `listingDeclarations` (`shared/module-detail.ts`); no archive is downloaded before the listing is claimed. A marketplace that does not send them shows them as unknown. No schema change: the stored manifest is `v.any()` and already carries the field.
- **What is shown.** `moduleDetail.getModuleDetail` returns `permissions` (the shown version) and, for an installed module whose marketplace version differs, `latestPermissions`. The detail panel's Details tab and the upload page render a **This module can:** section from `client/src/lib/module-permissions.ts`, which maps each id to plain language; an id missing from that table renders as `Unknown permission: <id>` with a warning, so a permission the engine learns before the UI does is never hidden. Permissions that could not be read render as a warning, not as "nothing".
- **Confirmation.** Installing a module that declares any permission, or updating to a version that declares one the installed version lacked, opens `ApproveModulePermissionsDialog` (**Install and allow** / **Update and allow**). An update that keeps or drops permissions installs without the extra step.
- **Server-side check.** `api.marketplace.installWithLicense` takes `approvedPermissions` and the engine checks the build it downloads; it refuses when the build declares a permission outside that list. This catches a listing republished with new permissions after the streamer reviewed it, and an unreadable listing (approved as "none new") can never install a permission the streamer did not see. ZIP uploads are not re-checked on the server: the browser supplies both the manifest and the archive there.
- **Installing later, without a session.** `internal.marketplace.installApprovedModule` runs the same install for an engine rather than a signed-in user, using permissions and local endpoints approved earlier. One example is the platforms chosen at setup, installed once the engine is ready; their approvals are stored as `approvedPermissions` and `approvedLocalEndpoints` on `instanceSetup.platforms`. A build that declares more than was approved comes back as `{ status: "needs_approval", unapproved, unapprovedLocalEndpoints }` without reaching the engine, so the caller can ask again instead of installing silently. The setup banner then asks again.

## Local endpoints (`local[]`)

A manifest may declare `local[]`: things on the streamer's own network the module reaches, such as the OBS WebSocket. Each entry names the settings that hold the address (`hostSetting` a `text` setting, `portSetting` a `number`, `passwordSetting` an optional `secret`) and how the device can be found (`discover`). The engine validates the block at install; `shared/local-endpoints.ts` reads it back and keeps only entries the engine would have installed.

- **Install review.** LAN reach is fixed at install, like permissions. The Details tab and the upload page show **This module connects to devices on your network:** with one line per endpoint (`ModuleLocalEndpointsSection`), and `ApproveModulePermissionsDialog` lists the endpoints a fresh install declares, or an update adds (`localEndpointsToApprove`, keyed by endpoint id). `moduleDetail.getModuleDetail` returns `localEndpoints` and `latestLocalEndpoints`, read from the same manifest as the permissions. The setup platform cards list them too.
- **Server-side check.** As with permissions, `api.marketplace.installWithLicense` and `installApprovedModule` take `approvedLocalEndpoints` (endpoint ids). They refuse a build that declares an endpoint outside that list. Endpoints that could not be read are approved as "none new". ZIP uploads are not re-checked on the server. Beyond install, the companion limits what is actually reached: it dials only addresses it found itself or the streamer confirmed in a dialog the app draws.
- **How the endpoint is reached.** On the Settings tab, `LocalEndpointPanel` (`client/src/components/modules/local-endpoint-panel.tsx`) explains each endpoint, from `companionIntegrations.forModule` (`localEndpointSituation` in `client/src/lib/local-endpoints.ts`). It names the endpoint by its declared `name`, never a particular app:

  | Situation | Shown |
  |---|---|
  | `viaCompanion`: the companion has the endpoint turned on | "Connected through the woofx3 desktop app on {device}", or "the woofx3 desktop app on {device} is offline" when its last heartbeat is over three minutes old, and the address it dials |
  | `companionNothingFound`: a confirmed companion, endpoint off | Check that {endpoint} is running, then turn it on (or, for an endpoint without discovery, enter its address) from this page in the app on that computer |
  | `noCompanion`: no companion, or one not confirmed on its device | Install the woofx3 desktop app, with a download link when `VITE_COMPANION_DOWNLOAD_URL` is set, and the warning that an engine not on that computer can't reach `127.0.0.1` |
  | `unsupported`: this deployment has no relay or no maintenance API | Nothing; the settings page is as before |

- **Provenance on setting rows.** A setting a `local[]` entry names shows **From woofx3 desktop app** when the companion wrote it (`moduleSettingProvenance`). It stays editable, with "Editing this stops the woofx3 desktop app from updating it": saving it through `moduleSettingsActions.updateModuleSetting` marks it `manual`, and the companion leaves a manual key alone. A manual key whose endpoint the companion has turned on offers **Use the value from the woofx3 desktop app** (`moduleSettingProvenance.useCompanionValue`), which deletes the row so the companion fills the field on its next report. The form reloads the settings when Convex records a new companion write, since the engine pushes nothing.

## OBS connection status

On the OBS module's Settings tab (`woofx3_obs`), `ObsConnectionStatus` shows whether the engine is connected to OBS, above the address, port and password.

- **Where it comes from:** `obsStatus.get` calls the engine's `getObsStatus()`. The engine answers from its connection's own state, so it's cheap to poll. `useObsStatus` asks every 5 s while the tab is visible.
- **What it says:** "Connected to OBS at host:port" ("Connected to OBS through the woofx3 desktop app" when the engine's `route` is `companion`), "OBS refused the password", "Can't reach OBS at host:port", or, for the `relay` failure, that the woofx3 desktop app isn't connected. An engine whose scene manager did not answer shows "Can't check OBS right now", which is not a verdict on OBS.
- **Local types:** the response shape is declared in `convex/lib/engineObsStatus.ts` and must match `ObsStatus` in the engine's shared API types.

## Setup platforms

The platform modules offered while an account is set up (Twitch, OBS, Spotify, Throne) are curated in the `setupPlatforms` table: `marketplaceModuleId`, `required`, `defaultSelected`, `sortOrder` and a one-line `summary`. Name, version and permissions are not stored; `setupPlatformsActions.listForSetup` reads them from the marketplace listing and each module's listing detail at request time (`convex/lib/setupPlatforms.ts`).

- An entry the marketplace does not list, or whose permissions cannot be read from its listing, is left out. A **required** entry that is left out is returned in `unavailableRequired`, because setup cannot finish without it.
- A required platform is always selected. Only Twitch is required, and nothing else is preselected.
- The list is internal data, changed with `bunx convex run`: `setupPlatforms:seedDefaults` inserts the default four (idempotent; existing rows are left alone), and `setupPlatforms:upsert` / `setupPlatforms:remove` edit one entry. Offering another platform needs no release.
- A deployment starts with the table empty, so `seedDefaults` must be run once on each. Until then `listForSetup` and `setup.prepareConnect` throw rather than offer an empty list: with no required platform to enforce, setup could otherwise finish without Twitch.

## Uninstall (`UninstallModuleDialog`)

Same correlated-async pattern as install:

1. The dialog calls `api.moduleEngine.requestModuleUninstall({ instanceId, moduleId, answers? })`, which returns the `moduleKey` to watch.
2. `requestModuleUninstall` emits an immediate `progress` transient event, then RPCs `rpc.uninstallModule(moduleKey, answers)` on the engine.
3. The engine uninstalls in the background and POSTs `module.deleted` or `module.delete_failed`. The webhook processor cascade-deletes the repository row, storage blob, and trigger/action definitions (on success), or emits an `error` transient carrying the engine's conflict list (on failure).
4. The dialog watches the transient event and closes on success / displays the conflict list on failure. A 60 s engine-response timeout guards against the engine never responding. Both windows below share this (`client/src/hooks/use-module-uninstall.ts`).

### Asking what to keep

With the `modules.keepOrRemove` [feature flag](../patterns/feature-flags.md) on and an engine that has the `modules.removal` capability, `UninstallModuleDialog` shows `RemoveModuleDialog` instead of the conflict list. It asks the engine for a plan (`planModuleRemoval`) and lists every automation and command the streamer changed or built on the module, each with a choice. The wording and the defaults are in `client/src/lib/module-removal.ts`: nothing is deleted unless the streamer picks **Remove**, and an item that works without the module's steps keeps running without them. Overlays are only named, since they always stay. The saved-data box starts empty. A module another installed module needs cannot be removed, so that plan has no questions.

The answers go with the uninstall request. The engine keeps an item that needs the module, switched off, and sends it with `waitingFor`. Every list with a switch shows **Needs**, with the module's name, (`NeedsModuleBadge`) and disables the switch, because the engine refuses to turn such an item on. Installing the module again clears `waitingFor`.

After a reinstall, or an update over an edited item, the streamer's version runs. The module's page lists those items (`ModuleItemVersions`) and can put the module's own version back.

### The conflict list

The conflict list shows one row for each thing still using the module (`usageRows` in `client/src/lib/uninstall-conflicts.ts`, rows in `components/modules/uninstall-usage-row.tsx`). Where the dialog can clear a row, the row has its own button:

- **A workflow step** (`context: "step[i]"`) reads as the workflow's trigger and its summary lines, then the titles of the steps running the module's action. **Remove** takes every action step with that `$ref` or `function` out of the workflow and saves it at the revision it was read at. When no action step would be left, the button says **Delete** and deletes the workflow, since the engine refuses a workflow with no steps.
- **A workflow on the module's trigger** (`context: "trigger"`) can only go whole, so its button is **Delete**. It also covers that workflow's step rows.
- **A scene wearing the module's theme** lists the widgets wearing it. **Remove** takes those widgets off the scene at any depth: a widget inside an alert layout leaves the layout, not the widget holding it.

Other rows only say where to clear them: a chat command, a counter or other resource made with the module, a library alert the scene cache does not hold, or another module that requires this one (`resourceType: "module"`, whose `usedBy` names each dependent with the range it requires). A cleared row stays in the list, dashed, marked **Removed**. Once every row is cleared the footer offers **Uninstall** directly; until then **Try again** asks the engine again.

## Module storage limit

Module storage is what modules keep with `ctx.storage`. A managed engine keeps it on the container's own disk and restores it from its replica in the engine's bucket, so the plan bounds it with `storage.moduleStorageBytes` (default 500 MiB; see [Entitlements](../patterns/entitlements.md)). Operators can set it for one engine from the backoffice, beside the hosted asset limits (`instances.hostedStorageLimits.moduleStorageBytes`, through the [ops API](../patterns/ops-api.md)).

The limit is soft. The engine never refuses a write, and nothing in the dashboard does either: an owner over the limit is told that what their modules store beyond it could be lost.

- `api.moduleStorage.usage` asks the engine for `getModuleStorageUsage` and compares it with the limit. It answers null for an engine someone else hosts.
- The engine page shows a **Module storage** card for a managed engine: a meter against the limit.
- The Modules settings page shows a warning above the cards while the engine is over its limit.

Operators see the same figure from the other side: the maintenance API's daily usage collection reads the size of the engine's module storage replica, and the backoffice flags engines over their limit.

## Mental model

- **Engine truth** (what is actually installed on the engine) is the source of truth. The `moduleRepository` table in Convex is a projection that only writes after the engine confirms.
- **`moduleKey`** is a per-operation correlation token. It flows UI → Convex → engine RPC → engine webhook callback → Convex webhook handler → `transientEvents` → UI subscription. Everything hangs off it; **keep it stable for the lifetime of one install/uninstall operation**.
- **`transientEvents`** is a generic realtime bus for any operation that spans an async engine round-trip. Entries are TTL-cleaned (default 60 s). New async flows — not just modules — should reuse the same table + correlation pattern.
- **`moduleKey` is not a tenant-unique key.** It is `{manifest id}:{version}:{sha7}`, derived from the archive hash, so two engines that install the same module produce the *same* key — as they do for `name` + `version`. Every `moduleRepository` lookup must therefore be scoped by `instanceId`, via `by_instance_name_version` or `by_instance_module_key`; those are the only two indexes the table offers for resolution, and an unscoped one would resolve another tenant's row. A webhook handler always has the engine to hand — `http.ts` resolves it from the callback's Bearer token before dispatching.
