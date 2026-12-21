# Companion app

**Routes:** the Companion card on `/admin/engine`
**Primary files:** `companion/` (the app; `companion/core/` holds the relay client, bridge and discovery), `client/src/desktop/AppLink.tsx`, `client/src/components/engine/companion-card.tsx`, `convex/companionPairing.ts`, `convex/companions.ts`, `convex/lib/companionCodes.ts`, `convex/lib/companionRecords.ts`

## What it is

The woofx3 app (Tauri 2), the desktop build of woofx3, runs on the streamer's PC and lives in the tray. It has one window, **the dashboard** (`main`): the same dashboard as the web app, built for the desktop (`bun run build:desktop`). It opens at launch and from the tray's **Open woofx3** or a left click on the icon.

The tray menu holds **Open woofx3**, a status line saying whether this computer is linked to an engine, **Restart to update to X** once an [update](#updates) is ready, and **Quit**. Everything else is in the dashboard.

The companion part holds outbound connections from that PC to woofx3, so it can carry work a cloud service cannot do on its own, such as reaching OBS on the streamer's own machine or an engine running on that PC. Signed in to an account, the dashboard [links](#linking-the-desktop-app) the PC to its engine by itself. Once linked, it serves the [local endpoints](#integrations) of modules installed on its engine, such as OBS's WebSocket server, to a cloud engine through the relay, survives restarts, and [updates itself](#updates). It does not carry a local engine's traffic yet.

## Two products

The same code builds two apps, which install side by side without sharing anything:

| | Companion | woofx3 |
|---|---|---|
| What it is | The app without an engine, starting signed in to an account | The companion with an engine bundled, starting in [local mode](#local-mode) |
| Identifier | `tv.woofx3.companion` | `tv.woofx3.app` |
| Product name | woofx3 companion | woofx3 |
| Tauri config | `src-tauri/tauri.conf.json` | the same, with `src-tauri/tauri.woofx3.conf.json` merged over it |
| Cargo features | none | `bundled-engine` |
| Version | `version` in `tauri.conf.json`, equal to `Cargo.toml`'s | `version` in `tauri.woofx3.conf.json` |
| Update feed | none: the companion has no release flow | `woofx3-latest` (woofx3 releases (`docs/internal/ops/woofx3-releases.md`)) |

The identifier decides where each keeps its state: Tauri derives the app's data, config and log directories from it, and the Rust side files its secrets in the OS credential store under it too (`AppIdentity` in `core/src/identity.rs`, read from the running app's config at startup). So the two never read each other's pairing token, engine client credentials, installation id, host configuration or engine data. The product name titles the startup failure message box and the update banner, and the Tauri config gives each its installer name, window titles and update endpoint. The app reports the version from its Tauri config to Convex, the same version the updater compares.

Tauri merges `tauri.woofx3.conf.json` as a JSON merge patch. `companion/scripts/product-configs.test.ts` checks the merged config: its own identifier, product name, version and feed, and the companion's updater key.

## Layout

```
companion/
  package.json        the Tauri CLI and release scripts; its build builds the
                      dashboard
  src-tauri/          the Rust process: Convex client, credential store, tray,
                      integrations (integrations.rs, integration_store.rs)
  core/               woofx3-companion-core: relay frames, the relay client,
                      the bridge, address rules, OBS discovery, and the
                      supervision of a local engine (core/src/host). No Tauri.
```

The Rust process owns the Convex connection (the `convex` crate), so it lasts as long as the tray icon rather than the window. The connection is optional: the app starts without it and opens it only when a link finishes or a stored one resumes (`CloudLink` in `cloud.rs`), so a computer that was never linked runs with no Convex connection at all. Giving up a link closes it again once the call that releases it on the server has finished. Closing the window hides it; **Quit** in the tray menu is the only way out. A second launch focuses the running one's dashboard (`tauri-plugin-single-instance`).

The Convex deployment URL is compiled in from `WOOFX3_CONVEX_URL` by `companion/src-tauri/build.rs`. A release build without it fails, and so does any build whose URL is not an `http` or `https` URL with a host; a debug build falls back to a local Convex backend so `cargo check` and tests need no deployment.

```bash
WOOFX3_CONVEX_URL=https://<deployment>.convex.cloud bun run companion:dev
WOOFX3_CONVEX_URL=https://<deployment>.convex.cloud bun run companion:build
```

The companion builds on Windows only: its Tauri crate needs GTK and WebKit on Linux. CI's **Companion** job (`.github/workflows/ci.yml`) builds the dashboard and runs `cargo fmt`, `clippy` and the tests on `windows-latest`. On Linux, `cargo clippy --all-targets --target x86_64-pc-windows-gnu` checks the crate (it needs `rustup target add x86_64-pc-windows-gnu`, but no MinGW linker).

Everything that carries traffic lives in `companion/core`, which has no Tauri dependency, so its tests run on any OS. They run a fake relay and a fake OBS on loopback and drive the real relay client and bridge against them. CI's **Companion core** job runs `cargo fmt --check`, `clippy` and the tests on Linux.

```bash
bun run companion:test    # cargo test --manifest-path companion/core/Cargo.toml
```

### The desktop dashboard

The repo-root `vite.config.ts` has a `desktop` mode. It writes the dashboard into `companion/dist/`, the app's `frontendDist`. It sets `__WOOFX3_DESKTOP__` (`IS_DESKTOP` in `client/src/lib/desktop.ts`), which is false in the web build, so desktop-only code is dropped from it. And it points the dashboard at the Convex deployment the Rust side compiles in, `WOOFX3_CONVEX_URL` (plus `WOOFX3_CONVEX_SITE_URL` when the deployment's HTTP origin is not derived from it), so one variable configures both; the build fails without it.

Twitch sign-in runs in the system browser, since the window cannot follow twitch.tv and back; see [Twitch sign-in in the desktop app](#twitch-sign-in-in-the-desktop-app).

In dev, `bun run dev` in `companion/` starts the dashboard's dev server on port 1421, the app's `devUrl`.

The CSP covers the window. Scripts come only from the bundle (Tauri adds hashes for its inline scripts). Connections may go to any `https:` or `wss:` origin, because the Convex deployment is compiled in rather than known to the config, and to the local engine on `127.0.0.1` or `localhost`. Images and media may come from any `https:` origin. Frames may come from any `https:` origin or the local engine, because scene and alert previews frame a page served by the engine, whose address differs per deployment. A remote frame holds no capability, so it can't call the app's commands.

### Twitch sign-in in the desktop app

In companion mode the login and register pages offer **Continue with Twitch**, which signs in through the system browser (`client/src/desktop/TwitchSignIn.tsx`, `twitch-sign-in.ts`). There is no deep link back into the app: the app keeps the sign-in's nonce and asks Convex for the outcome itself.

1. The dashboard makes a random nonce and keeps it in memory. It calls `open_twitch_sign_in` with only its SHA-256. The host builds the address from the deployment compiled in (`WOOFX3_CONVEX_SITE_URL`, else `WOOFX3_CONVEX_URL` with `.convex.cloud` turned into `.convex.site`, as the dashboard's build derives it) and refuses anything but 64 lowercase hex digits (`core/src/twitch_sign_in.rs`), so the window cannot have the host open any other page. It opens `/api/auth/twitch/start?client=desktop&nonce_hash=…` with the opener plugin.
2. The start route reads `client` as a closed set (`web` when absent, or `desktop`) and stores the OAuth state with the hash and the client. It refuses a desktop hash another sign-in already holds, waiting or finished, so a second sign-in started from a hash seen in the browser's address bar cannot leave a different Twitch account's outcome for the app. Twitch's redirect URI is the same Convex callback as on the web.
3. For a desktop sign-in the callback stores the pending sign-in as on the web, and under the nonce hash a `twitchDesktopSignIns` row holding its token, or the error code when Twitch or the callback refused. It sends the browser to `/auth/twitch/desktop`, a page that says to return to the app (or shows the error's fixed text). Neither that URL nor the page carries anything that signs anyone in.
4. The dashboard calls the public mutation `twitchAuth.claimDesktopSignIn({ nonce })` every 2 seconds. It answers `pending` until there is an outcome for the nonce's hash, and also for a nonce that started no sign-in, so a guess learns nothing. The outcome is deleted as it is handed out, so it is claimed once; one left unclaimed is deleted after five minutes.
5. With the token, the dashboard calls `signIn("twitch", { token, nonce })` as the web callback page does, and Convex Auth releases the profile only for the nonce behind the stored hash.

The dashboard waits at most as long as Convex keeps the sign-in's state (ten minutes) plus one poll, shows **Cancel** while it waits, and stops polling when the page closes. The nonce leaves the app only as its hash in the browser, and in the claim and sign-in calls to Convex.

### Choosing a mode

Without `desktop-host.json` the app runs its build's default, and `host_mode` tells the dashboard the mode was not chosen. The dashboard then asks the streamer, and `choose_host_mode` writes `{"mode": "local"}` or `{"mode": "companion"}` and restarts the app into it, stopping the engine first because a restart skips the exit hook that otherwise stops it. It only writes a file that is not there yet (a hard link from a fully written temporary file, so the file appears whole or not at all), so settings written by hand are never replaced.

The status bar's connection panel has a Disconnect button on the engine's row, in both modes. It calls `disconnect_host_mode`, which stops the engine, removes `desktop-host.json` and restarts the app, so the chooser comes back. While no mode is chosen the host starts no engine, so a local engine runs only after the streamer picks local again. Its data is left alone, and a hosted account stays signed in and linked as the companion until it is revoked from the hosted dashboard.

### The dashboard's two modes

In the desktop build `client/src/main.tsx` starts at `client/src/desktop/DesktopApp.tsx`, which asks the host for the mode. Until one is chosen it shows the chooser (`ModeChooser.tsx`): run woofx3 on this computer, or sign in to an account. Once chosen it loads one of two roots, each its own chunk:

- **Signed in** (`companion` mode): the hosted app, `client/src/App.tsx`, as on the web.
- **On this computer** (`local` mode): `LocalApp.tsx`. It asks the host for `local_engine_session` every second until the engine is ready and registered, showing how startup is going (starting, updating its data, or why it stopped), then boots the direct engine gateway on those credentials (`LocalEngineGatewayProvider` in `client/src/engine/boot/local.tsx`). The engine session reconnects by itself if the engine restarts, under the same credentials.

Local mode has no Convex client, so it serves only pages that reach the engine through its gateway: `client/src/desktop/local-routes.tsx` lists them, and `local-routes.test.ts` walks every import from `LocalApp.tsx` and fails on any that reaches Convex (its client or hooks, the generated API, `useInstance`, or the hosted gateway). `LocalShell.tsx` frames them with the app's sections cut down to those pages (`navItemsServed`), and a status bar fed by the engine alone. A path local mode does not serve leads to its home, the dashboard. A page joins local mode once nothing it loads reaches Convex.

Local mode has a first run of its own, the same pages as hosted setup (see [Setup](./auth-onboarding.md)) without the account and engine-build parts. `LocalSetupGuard` in `LocalApp.tsx` sends every page but the alerts page to `/setup` until the overlay page is finished or skipped (the `overlay-done` key of the engine's `defaultSeed` UI settings). `LocalSetup.tsx` serves it outside `LocalShell`, keeping the live connection itself:

1. **Connect your streaming platform**: the same Twitch card as hosted setup (`TwitchConnectCard`), listing the Twitch module's permissions read from the engine's inspection of its listing. **Connect Twitch** starts the engine's device login and shows the code; once it is approved, setup moves on with no click. **Skip for now** moves on without a link. Either way the Twitch module is installed with the listed permissions approved, and the first dashboard panel is written unless there is one (the default widgets the local dashboard can show; pinned messages are left out). The module being installed is what marks this page done.
2. **Your overlay**: the hosted `OverlayPage`, with no build to wait for. Leaving it opens the dashboard.

While setup runs, the default seed (the overlay scene and alerts, `client/src/engine/direct/default-seed.ts`) is applied once connecting is done and again on a backoff while anything is pending, since the alerts wait for the Twitch module's install to land. What the seed recorded is never seeded again, so a deleted scene or alert stays deleted.

Local mode's dashboard (`LocalDashboard.tsx`) is the hosted one with local mode's widget catalog (`client/src/lib/dashboard-widgets/local-catalog.ts`). It leaves out the widgets whose data only Convex keeps: pinned messages (their history). Its macro pad keeps its buttons on the engine and runs them there, but has no remote trigger URLs, which Convex serves. It has no getting started checklist or starter packs nudge either, which belong to an account's setup. A layout that names one of them shows it as not available here. The Starter Packs page itself is served, as are Logs (the engine's event log, without the hosted app's retrigger), Appearance and Integrations (linking Twitch with a code typed on any device).

The dashboard's own data that Convex keeps per user or engine (which page intros were closed, the dashboard's layout, notes, pinned counters, highlights, the macro pad, stream info presets) local mode keeps in the engine's local UI settings (`client/src/engine/direct/ui-settings.ts`): one namespace per kind of data, read whole, cached, and refreshed by `ui.setting.changed`. An edit that must not lose another window's change is a read-modify-write against the revision it read, retried on a conflict; [the dashboard page](./dashboard.md#data-sources) lists its namespaces. The name an editor shows to others editing the same scene comes from the app root (`ViewerNameProvider`): the account's name when signed in, "This computer" in local mode.

Stream recaps are served too, the list and a recap's page, from the engine's own session history; see [Stream recaps](./stream-recaps.md#local-mode). So is the dashboard's Recent Streams widget, and the Supporters page, whose Shout out sends at once since local mode keeps no shoutout queue; see [the overview](./overview.md).

The Marketplace tab is served too: the Installed view, a module's page, the storefront, a listing and an author's page. What only the hosted app can do there comes from a marketplace mode each app root mounts (`MarketplaceMode`), so local mode's import tree holds none of it: local mode browses the catalog anonymously and installs free listings, a paid listing says it needs a sign-in, and there are no uploads, webhook endpoints or companion routing. The engine runs on this computer, so it reaches a module's local endpoints (OBS) directly. See [Modules](./modules.md#local-mode) and [Marketplace](./marketplace.md#local-mode).

## Integrations

A module that controls something on the streamer's network declares it in `local[]` (an endpoint with a protocol, the settings holding its host, port and password, and optionally how to discover it). The dashboard's controls are generated from those entries for the modules installed on the linked engine; nothing in them is written per integration. They appear in two places, both from `client/src/desktop/LocalConnections.tsx`: on a module's Settings tab (`ModuleLocalConnections`, replacing the status text of `LocalEndpointPanel`) and under **On this computer** on Admin > Integrations (`ThisComputerConnections`). They show only in the desktop app on the engine's linked computer, because addresses exist only there; anywhere else `LocalEndpointPanel` says what it can see from Convex. `LocalConnectionsGuide` asks once per endpoint nobody has set up, since the relay stays off until one is on. The Rust side (`companion/src-tauri/src/integrations.rs`) runs while the pairing is paired and confirmed, and stops with it.

It subscribes to `companionIntegrations.forCompanion` with the companion's token, and subscribes again with backoff if that fails or ends. The query lists each installed module's endpoints with their setting keys (never values), the copy Convex keeps of what the companion recorded, `manualKeys` (settings the streamer saved by hand), and `relayAvailable`. A deployment without these functions answers "Could not find public function", and the controls say "Local connections need a newer woofx3". Any other error text from Convex is replaced with a fixed message before it is logged or shown, since Convex's own messages can quote a function's arguments, the token among them.

### Discoverers

A discoverer is built into the companion and named by `discover.known`. Each one serves only the modules listed for it in the `DISCOVERERS` table in `integrations.rs`; today that is `obs-websocket` for `woofx3_obs`. A discoverer can read secrets on the PC, so a module that merely declares `known: "obs-websocket"` gets "Discovery not available for this module" and manual entry only, and can never receive the OBS password. Convex enforces the same table (`convex/lib/knownDiscoverers.ts`) when the companion reports values. The table also lists the subprotocols the Test button offers, and the window keys discoverer-specific hints (such as where to switch OBS's WebSocket server on) by the discoverer's id, so nothing else in the tab names a particular integration.

For each endpoint the controls show:

- **Discovery.** For an endpoint the `obs-websocket` discoverer serves, the companion reads obs-websocket's own config file (`%APPDATA%\obs-studio\plugin_config\obs-websocket\config.json`, OBS 30 and later, at most 64 KiB) every minute and whenever an app window gains focus: found on this PC with its port, switched off, or not found. Endpoints with `mdns` discovery, or none, take a typed address.
- **The address it dials,** as `host:port`, marked "found on this PC" or "you entered it". **Use a different address** asks for `host:port` and saves it only on **Confirm address**. An enabled endpoint dialling a discovered address follows OBS when its port changes.
- **The enable switch,** disabled until there is an address. An endpoint with no stored entry that discovery finds turns on by itself (`connect_first_discovery`): installing the module approved its local endpoints and the address is loopback. Turning it off stores an entry, so it stays off. An address the streamer typed never turns on by itself.
- **The password opt-in,** off by default, naming the endpoint and the module (display name and id) the password would go to. Only with it on does the password read from OBS's file leave the PC.

The dashboard window renders hosted data, so it only requests the two choices that decide what the bridge dials or what leaves the PC. `Integrations::ask_streamer` puts a typed address and the password opt-in to the streamer in a native dialog the host draws, and refuses if they decline.
- **The connection state** from the relay, and **Test**, which makes one WebSocket handshake with the stored address (offering `obswebsocket.json` and `obswebsocket.msgpack` to an OBS endpoint) and reports whether it answered within 3 seconds.

### What the status bar reports

The hosted shell's status bar (`ConnectionStatusBar` in `client/src/components/layout/connection-status.tsx`) shows the engine, then one coloured name per connected app. Names that don't fit collapse into a `+N` chip coloured by the worst state it hides, and problems sort first (`client/src/lib/connection-status.ts`). Clicking any of them opens one panel with the details and the engine version.

"Connected" also depends on the relay, because a cloud engine can only reach this computer through it. `RelayWatch` (desktop only) follows the host's `RelayView` and sets `$relayLimitation`, which reads as **Limited**: the relay is displaced, refused or unavailable, or has been connecting for over `RELAY_GRACE_MS`. A relay with no enabled endpoint is not needed and counts as healthy. The web build never sets the store.

The bar reports Twitch, plus every installed module whose manifest declares `local[]` endpoints. A module with no status source shows as grey ("doesn't report whether it's connected") rather than green, because Convex records how an endpoint is configured, not whether the engine is connected to it. Only OBS has a status source today (`engine.obs.status`).

### What the companion dials

The companion's own store, `integrations.json` in its app data directory, is the only source of addresses the bridge dials:

```json
{ "companionId": "…", "instanceId": "…", "endpoints": { "woofx3_obs/obs": { "enabled": true, "address": { "host": "127.0.0.1", "port": 4455, "origin": "discovered" }, "sharePassword": false, "sentPasswordSha256": null } } }
```

An address gets there only from discovery on this PC or from the streamer confirming it in the host's native dialog. The relay names a module and an endpoint, never an address, and the bridge answers only for an endpoint that is enabled in the store, belongs to a module `forCompanion` lists as installed, and uses the `websocket` protocol. Anything else is refused with 4403 and nothing is dialled. Convex receives a copy of each address through `companionIntegrations.setEndpoint` to show in the browser, and the companion never reads one back.

A stream already open is checked again whenever the store or the installed modules change. Turning the endpoint off, confirming another address, using the discovered one instead, or uninstalling its module closes every stream whose endpoint no longer resolves to the address it dialled, with 4403.

The file is written atomically. It is stamped with the companion id and engine id from `companions.self`, and a session for any other pairing ignores it and starts empty. Pairing the same installation to the same engine again keeps it, since approval updates that installation's companion row in place and its id does not change; the confirmed addresses exist only on this PC. It is deleted when the companion unpairs or is revoked.

### Filling in module settings

For an enabled endpoint that dials the discovered address, the companion calls `companionIntegrationsActions.reportDiscovered` with host `127.0.0.1` and the discovered port, leaving out any key in `manualKeys`. It sends the password only with the opt-in on, and only when its SHA-256 differs from the digest it stored after the last successful send. The digest is dropped when the password setting becomes manual or stops being manual, so "Use the companion's value" in the browser sends it again. Convex writes only the settings `local[]` names, on modules installed on the companion's engine, and records them as provided by the companion. The companion sends a report only when its values or `manualKeys` changed, and waits 10 minutes before retrying a failed one, since reports are rate limited and every settings write makes the engine reconnect to OBS. An address the streamer typed may be another PC, so nothing is reported for it.

## The relay connection

The companion holds one outbound WebSocket to the relay (`companion/core/src/relay.rs`) while integrations are running, this woofx3 offers the relay, and at least one enabled endpoint resolves. It mints a credential with `companionRelayActions.companionCredential`, connects with it as a Bearer token, renews it at two thirds of its lifetime, and reconnects with jittered backoff from 1 to 60 seconds. Bridged traffic passes through unchanged, text or binary: the engine's obs-websocket client under Bun speaks `obswebsocket.msgpack`, so OBS traffic is binary frames. The bridge offers the local server exactly the subprotocols the engine offered; if the engine offered some and the server picks none, the stream closes with 1002. Each direction of each stream may queue at most 4 MiB, and a stream that would exceed it closes with 1009.

How the relay ends a connection decides what the companion does next:

| From the relay | The companion |
|---|---|
| Close 4001, or HTTP 409 `{"error":"displaced"}` at the upgrade | Stops: another companion for the engine took over |
| Close 4000 | This companion connected again; reconnects with backoff |
| HTTP 409 `{"error":"stale_credential"}` at the upgrade | Mints a fresh credential and retries with backoff |
| Close 4401 | Mints again and reconnects |

| Relay state | Shown on the Status tab |
|---|---|
| Not needed | No enabled endpoint, or integrations are not running |
| Connecting, Connected | |
| Retrying | "Retrying in N s" and the last error |
| Displaced | Another companion connection for the engine took over. The companion does not take it back on its own; **Reconnect** does |
| Refused | woofx3 would not issue a credential. The companion asks again when `forCompanion` changes, after 5 minutes, or on **Reconnect**. A revoked companion hears it from `companions.self` and unpairs |

## Local mode

In local mode the companion is the desktop host for a woofx3 engine that runs on the streamer's own PC, with no account. The desktop installer bundles an engine and starts in local mode; the companion installer starts as the tray app. The window has no switch between them; a file in the app's config directory overrides the installer's default (`%APPDATA%\<identifier>\desktop-host.json` on Windows, `~/.config/<identifier>/desktop-host.json` on Linux, with the identifier of the [product](#two-products) installed: `tv.woofx3.app` or `tv.woofx3.companion`):

```json
{ "mode": "local", "engineDir": "C:\\woofx3\\engine", "apiPort": 5050 }
```

- Without the file the app runs in its installer's mode. With `{ "mode": "companion" }` it is the tray app described above and runs no engine.
- `engineDir` is an unpacked engine release (the `woofx3-<version>-<os>-amd64.zip` an engine release attaches): the orchestrator, `services.json` and every service binary. It must be absolute. Without it, local mode runs the release bundled with the app in `engine/` under its resource directory. Only the desktop installer bundles one, so local mode from the companion installer needs `engineDir`.
- `apiPort` pins the port the engine's api listens on, passed to the engine as `WOOFX3_API_PORT`. Unset, the engine chooses. Either way the companion reaches the api on the port the engine reports when it is ready, and before that on `apiPort`, or 5050 (an engine release's own default) when unset.
- A file that is there but invalid (unknown mode or field, a relative `engineDir`, a release with no orchestrator) stops the companion at startup, so a typo never quietly turns local mode off. The reason appears in a message box and is appended to `startup-error.log` in the app's log directory (`%LOCALAPPDATA%\<identifier>\logs` on Windows).

### The engine sidecar

In local mode the companion runs the engine's orchestrator as its one sidecar process (`engine_host.rs`, supervised by `core/src/host/sidecar.rs`). The orchestrator runs inside the engine release, from that directory, because it finds `services.json` and every service binary next to itself; that is why the companion does not use a Tauri `externalBin`, which would place a lone orchestrator beside the companion's own executable.

- The engine keeps its state (databases, modules, uploads, logs) in `engine/` under the app's local data directory (`%LOCALAPPDATA%\<identifier>` on Windows), passed as `WOOFX3_DATA_DIR`, never in the release, which may be read-only and is replaced by updates.
- It is started with `WOOFX3_SUPERVISOR_STATUS=stdout-jsonl` and `--exit-on-stdin-eof`. Its stdout carries only status lines, parsed into typed states (`core/src/host/status.rs`); unknown event types and statuses are ignored, as the engine's format asks.
- The companion holds the orchestrator's stdin. Closing it is the stop request: the orchestrator stops its services in dependency order and exits. If the companion dies, the pipe closes with it and the engine stops just the same.
- Quitting from the tray waits for the engine to stop. A stop that takes longer than 35 seconds (the orchestrator itself allows its services 25) kills the process tree. Installing an update stops the engine first, since Windows will not replace a running executable and the new companion needs the engine's ports; if the install fails, the engine starts again.
- On Windows the orchestrator is started with `CREATE_NO_WINDOW`, which gives it the hidden console it needs to stop its services gracefully, and its job object ends every service when it exits. Elsewhere it is started in a process group of its own, and the group is killed whenever the orchestrator exits, so no service it left behind holds a port the next run needs. The exit is noticed without reaping the orchestrator, so the group id stays reserved until it has been killed and a kill can never reach an unrelated group. A supervisor that is dropped rather than stopped kills the tree as well.
- When the orchestrator fails it is started again after a capped exponential backoff with jitter (1 second doubling to at most 60). A run that stayed ready for 60 seconds starts the backoff over.
- When it exits cleanly without being asked (it has no enabled services, or something else stopped it), the sidecar stops for good with that reason rather than restarting it.
- A restart request (the person's Retry on a failed boot) stops a running orchestrator gracefully and starts it again at once, skipping any backoff in progress. It also starts a sidecar that had stopped for good.
- The orchestrator migrates the database first, as its run-once `migrate` step, before anything that opens the database starts. While the step runs, the engine's phase is migrating, and the dashboard's `local_engine_session` answers `starting` with the data step working. The step reports `completed` when it succeeds.
- A failed migration is final. The orchestrator reports an error naming `migrate`, then its own error, and exits 1. Running it again would fail the same way, and the engine must not start on a half-migrated database, so the sidecar stops for good. `local_engine_session` then answers `stopped` with the reason, as it does after a clean exit nobody asked for. Any other failure keeps the restart policy.

While the engine is not ready, `local_engine_session` answers `starting` with a `progress`: three steps in the order they happen (data, features, dashboard), each waiting, working, done or problem, and a `trouble` when the orchestrator has had to be started again (its attempt number, and its own account of why). `core/src/window/startup.rs` builds them from the services the orchestrator reports; a service it does not list there never holds a step up, and the dashboard's engine-ready answer closes every step. The developer overlay shows it; the window's boot screens follow the engine boot below.

### The engine boot

Booting the engine is a state machine of its own, apart from the running app (`core/src/boot/`). Its states are `preparing`, `starting`, `port_conflict` (with the steps `deciding`, `retrying`, `confirming_change`, `changing` and `showing_urls`), `ready`, `degraded`, `failed`, `stopping` and `stopped`. `step` takes one event (from the sidecar, the person, or a timer) and returns the next state and the effects to perform; an event the current state has no transition for is refused with a typed error, never dropped. `BootDriver` holds the state, keeps the timers the states arm (startup 300 seconds, retry and port change 15 each, stop grace 35), and passes every other effect to an executor. The window's view of it is `BootView` in the generated bindings.

- The required services are db-proxy, api, message-bus and barkloader: a failure of one of them, or of the orchestrator itself, fails the boot. connectors and sceneManager are optional: with one of them down the app opens degraded, and becomes ready once it is healthy again.
- A failed boot follows the sidecar: when the sidecar starts the orchestrator again on its own, the boot starts over.
- An engine that resolves its ports may hold the boot on a port it cannot bind and report `needs_decision` with a diagnosis: the port, the OS error, where the port was configured, and the process holding it when known. The host answers on the orchestrator's stdin with one JSON line, `{"command":"retry"}` or, for the saved browser source port only, `{"command":"change_port"}`. Writing a command never closes stdin, so closing it stays the stop request. After a port change the boot waits for the person to acknowledge the new browser source URLs.
- An older engine sends none of the port events, and its `ready` still parses.
- The desktop host runs the boot beside the sidecar and logs its views and refusals. The sidecar owns the process; the boot's effects ask it to act. Closing stdin is the sidecar's stop request; the kill after the stop grace is the sidecar's own; Retry on a failed boot is a restart request; opening diagnostics emits `companion://debug-overlay`, which the window answers by opening the developer overlay.
- Stopping the engine (quitting the app, or an update) hands the boot a quit, so the window shows woofx3 stopping, then stops the sidecar.

#### Boot commands

The window reads the boot with `boot_view`, asked every second until the boot is ready or stopped, and sends the person's choices with `boot_command` and one of `retry`, `changePort`, `confirmChange`, `back`, `urlsAcknowledged`, `openDiagnostics` or `quit`. A choice the current state has no transition for is refused, and the window logs it. `quit` quits the app. Both answer an error outside local mode, and `boot_command` does once the boot is over.

#### Boot screens

`client/src/desktop/boot/` turns the boot's view and the host's session into one screen (`boot-screen.ts`, an exhaustive mapping) and renders it (`BootGate.tsx`). The running app is mounted only once the boot is ready or degraded and the host has registered with the engine; until then the window shows, on the sign-in screens' background:

- starting: each service the engine reported, as starting, running or failed, and a word when the start is slow;
- a port conflict: in plain words what stops working (alerts and overlays in OBS, for the browser source port), the port, what the system said, who holds it (a process name and id, "reserved by Windows (Hyper-V, WSL or Docker)", or that it could not tell), the setting that pinned it, ways to resolve it, Retry, and "Use a different port" when the engine offers one;
- confirming a port change: a warning that every browser source already in OBS stops working, with Continue and Go back;
- changing the port, then the new browser source URLs: once the api answers, every active overlay token of a scene (`listOverlayTokens` and `listSceneSnapshots`, the calls the dashboard reads overlay URLs with), each with Copy, plus Copy all and "I have updated OBS", which sends `urlsAcknowledged`. A list that cannot be read is said plainly and still lets the person go on;
- a failure: what happened in plain words, the engine's own account under "Details for support", Retry and Open diagnostics;
- degraded: the app, under a banner that names the optional service that is down and opens diagnostics;
- stopping.

### The developer overlay

For a boot that sticks, pressing Escape seven times in a row (each within a second of the last) opens a full-window overlay on top of whatever the app shows, every boot screen included (`client/src/desktop/DebugOverlay.tsx`, mounted by `DesktopApp.tsx`). The boot screens' Open diagnostics opens it too. Escape or the close button closes it. It is for the person debugging, so it names services and shows raw engine text, and nothing in the viewer-facing screens mentions it.

It refreshes every two seconds from the `debug_snapshot` command (`core/src/window/debug.rs`), which gathers:

- the engine's phase with its full detail (restart attempt and delay, the orchestrator's reason for the last exit, why it stopped for good, a failed process-tree kill) and each service's last reported status, with the unhealthy, stopped and skipped ones highlighted;
- the engine's own `/ready` answer, read by the host on loopback with a 3-second timeout: its version, the migrations applied, the latest and the number pending, and whether db-proxy and barkloader are up, or exactly why there was no answer (connection refused, no response in time, a body that is not a readiness report);
- the data and log directories and the API URL and port in use;
- the tail (last 64 KiB, at most 40 lines) of the newest log file of each service in the engine's `logs` directory, parsed into time, level, message and fields where the line is one of the engine's JSON records and shown as it is otherwise, with an errors-only toggle;
- the window's own session state, without its client secret.

"Copy report" puts all of it on the clipboard as plain text. The host redacts before anything leaves it (`core/src/window/debug_collect.rs`): the value of any `token`, `secret`, `password`, `authorization`, `cookie`, `api key` or `credential` field, query parameter or `Bearer` header, in log text and in log metadata alike. A section with nothing to show says why, so an empty one is never a blank.

The engine is configured as a local engine (`core/src/host/engine.rs`), following the desktop recipe in the engine's `docs/operations/deployment.md`:

| Variable | Value |
|---|---|
| `WOOFX3_HOSTING` | `local`, so the engine advertises `engine.localMode` |
| `WOOFX3_DATA_DIR` | `engine/` under the app's local data directory (`%LOCALAPPDATA%\<identifier>` on Windows) |
| `WOOFX3_REGISTRATION_TOKEN_FILE` | `engine-secrets/registration-token` under the same directory. The engine writes a token there on its first start, readable only by the user |
| `WOOFX3_API_PORT` | `apiPort`, only when it is set |
| `WOOFX3_ALLOWED_HOSTS` | `localhost,127.0.0.1,[::1]` |
| `WOOFX3_ALLOWED_ORIGINS` | `http://localhost:*,http://127.0.0.1:*,tauri://localhost,http://tauri.localhost` |
| `WOOFX3_SCENE_MANAGER_ALLOWED_ORIGINS` | The same list plus `null` |

Sandboxed widget frames send `Origin: null` on their CORS loads from sceneManager (module scripts and fonts), so sceneManager's own list adds `null`. That list replaces the shared one for sceneManager alone. The shared list, which the api reads, never holds `null`: the api refuses to start with it, since a listed `null` admits every sandboxed page. The engine also refuses to start with a list that is set but names nothing (such as `,`), so the companion builds each list from named entries and never an empty one.

### Local registration

Once the engine is ready, the companion becomes its client (`core/src/host/registration.rs`):

1. If the credential store holds client credentials (account `local-engine-client`, next to the companion token), it checks them with one capnweb batch, `authenticate(clientId, clientSecret).getEngineInfo()`. If the engine accepts them, they are used.
2. Otherwise, or if `authenticate` refuses them (the engine no longer knows the client, say because its data was wiped), it reads the token file and calls `registerClient("woofx3-desktop", { registrationToken })`, then stores the new credentials. A refusal is recognised in one place, `is_authentication_refused` in `gateway.rs`: a message starting `AuthenticationRefused: `, or the plain `Invalid client credentials` older engines send. Any other failure, from `getEngineInfo` or the engine itself, keeps the stored credentials and is retried, so a passing engine fault never leaves an orphaned client behind.
3. A failure (engine unreachable, token missing, registration refused, store unavailable) is retried with backoff for as long as the engine stays ready. Every time the engine becomes ready again after a restart, the credentials are checked again.
4. Registering is the one step with an effect on the engine, which issues a new client each time. Credentials it issued are kept in memory until the credential store takes them, so a locked keychain makes the companion retry the store alone, not register again. Before each retry it checks them with `authenticate`; if the engine no longer knows them (its data was wiped meanwhile) they are dropped and the companion registers again, so the window never receives credentials the engine does not know.

The capnweb calls are plain HTTP batch requests to `http://127.0.0.1:<port>/api`, on the api port described under the companion file above (`core/src/host/capnweb.rs`, `gateway.rs`), with a 10-second timeout, or 20 seconds for the calls the engine forwards to Twitch, so the engine's own 10-second Twitch timeout answers first. Each call is a single request with no origin, which the engine allows. They never go through a proxy, whatever the environment or the OS says, since they carry the registration token and the client secret. A reply is decoded only where the companion reads it (`registerClient`'s credentials), so a field the engine adds to `getEngineInfo` cannot break the check. An `abort` from the engine, which ends the whole session, is reported with the engine's reason.

The client secret stays in the Rust process and the credential store. The dashboard window asks for it with the `local_engine_session` command, wrapped in `client/src/desktop/host.ts`, which answers `notLocal` in companion mode, `starting` until registration succeeds, `failed` with the reason, or `ready` with the api URL, client id and client secret the window needs to open its own capnweb session.

### Window permissions

The commands are listed once, in `companion/core/src/window/command_names.rs`: `lib.rs` builds the invoke handler from that list, `build.rs` declares the same list to Tauri, which then checks each call against the dashboard's capability (`capabilities/dashboard.json`), and the generated bindings name each command from it. The dashboard is the app's one window, so its capability grants every command plus listening for events, and nothing from Tauri's core or its plugins; a test checks it grants exactly the list. The dashboard calls them through `client/src/desktop/host.ts`, typed by the generated bindings in `client/src/desktop/generated/window.ts`.

## Updates

The companion updates itself with `tauri-plugin-updater` (`companion/src-tauri/src/update.rs`). How releases are cut and signed is in woofx3 releases (`docs/internal/ops/woofx3-releases.md`).

- It checks `latest.json` on its product's feed (`woofx3-latest`, or `woofx3-beta` for a beta-channel app) 30 seconds after starting and then every 6 hours. A failed check is tried again after 30 to 60 seconds (jittered), a wait that doubles with each failure in a row up to 6 hours, so a PC that started offline checks soon after it comes online. None of this depends on the Convex connection. Debug builds never check.
- A newer release downloads in the background. The plugin verifies its signature, including the version it was signed for (`requireSignedVersion`), before the companion offers it.
- While a release downloads, `WindowState.activity` is `downloading` with its version and the percent once the download reports its size, and the same bar reads "Downloading woofx3 {version}… {percent}%" with a progress bar. The host sends a change only when the percent moves.
- Once downloaded, `WindowState.update` carries its version. The app shows a thin full-width bar above the header reading "A new version of {product name} is available ({version})." with **Update Now** and a close button (`client/src/desktop/UpdateBanner.tsx`, in both the signed-in shell and the local shell). Closing hides the bar for that version; a download icon beside the settings cog (`UpdateIndicator.tsx`) stays until the app restarts and opens the same action, and the tray menu gains **Restart to update to {version}**. Both call `install_update`. It sets `activity` to `installing`, which makes the dashboard cover the app with "Updating woofx3…" (`UpdateInstalling.tsx`, in every mode) while the engine stops, then runs the installer in quiet mode, which shows no window of its own and starts the new version. The app never restarts on its own. A failed install keeps the update ready: the bar shows why, and one started from the tray opens the dashboard so the bar can offer it again.
- A failed check, download or signature is logged and tried again on that backoff. It never becomes the `error` state, which is about pairing.
- The installer is per user, so installs and updates need no administrator prompt.

## Pairing

The desktop app pairs by [linking itself](#linking-the-desktop-app) to the engine it is signed in to. It generates its own token: 32 bytes from the OS RNG, base64url, prefixed `wfxc_`, kept in the OS credential store (Credential Manager on Windows). Only the token's SHA-256 hash ever leaves the app, so no secret travels back to it and a lost response cannot strand a link.

The **installation id** is a UUID the app generates once and keeps in its app data directory. Linking from an installation that already has a row on that engine replaces that row's token, keeping its id, so linking the same PC again does not leave a duplicate.

The stored pairing (`core/src/stored_token.rs`) holds the token, whether it is confirmed, and the engine's name and id. A pairing stored before the id was kept has none until `companions.self` next names the engine. A stored token that was never confirmed, left by the code pairing older versions offered, is given up on start.

### Linking the desktop app

When an admin or owner of the selected engine is signed in to the dashboard in the desktop app (companion mode), the app makes its computer that engine's companion by itself, with no code to approve and nothing to confirm. `client/src/desktop/AppLink.tsx` runs it; it is mounted in the hosted root only in the desktop build, so the web build and local mode never load it.

1. The dashboard asks the host `companion_link_status`: the engine this computer is the confirmed companion of (its id and name), plus its installation id, device name and version. If that is the selected engine, nothing happens. A stored pairing that names no engine id is left alone too, since which engine it belongs to cannot be told.
2. `begin_app_link` generates a fresh token in the Rust process and keeps it in memory, not yet in the credential store. It returns only the token's hash, with the installation id, device name and version. Starting again replaces a token that never finished.
3. The dashboard calls `companionPairing.linkSignedInApp` with the engine and those values. It requires the admin role on the engine, checks the hash, installation id, device name and version, and is rate limited per user. It writes the `companions` row already confirmed, approved by the caller, through `writeCompanionCredential` (`convex/lib/companionRecords.ts`), so this installation's existing row keeps its id and gets the new token. Calling it again with the same installation and hash changes nothing.
4. `finish_app_link` gives up any previous pairing, stores the token as confirmed with the engine's name and id, and starts the paired session.

If another installation is the engine's companion, `linkSignedInApp` writes nothing and answers with that computer's name and last-seen time. The dashboard asks "Use this computer for local connections?" in a small prompt the person can dismiss. Choosing this computer calls the mutation again with `replaceOtherComputer`, which replaces the other companion (see [One companion per engine](#one-companion-per-engine)); the other PC drops to Unpaired.

The dashboard tries once per engine per run of the app. Anyone below admin is skipped without a word. A failure is shown with **Try again**, and never retried on its own.

### One companion per engine

An engine has at most one companion. Linking a different installation **replaces** the current companion: its row and presence row are deleted in the same transaction, and the old companion's `companions.self` subscription turns null, so it drops to Unpaired at once. Linking the same installation again updates the row in place and keeps its id. The app never replaces another computer without asking (see [Linking the desktop app](#linking-the-desktop-app)).

Because there is only one companion, holding a confirmed companion row is the privilege, and a replacement is visible: the replaced computer drops to Unpaired, and the Companion card shows the new device. The rule that picks which rows a link replaces is `companionsReplacedBy` in `convex/lib/companionCodes.ts`, which is unit tested.

## Tokens and revocation

Only the token's hash is stored. The `companions` row is the credential: a token whose hash has no row is not paired, and every function that takes a token fails closed.

- `companions.self` — what the companion subscribes to. Null means unpaired; the companion forgets its token. A query error is not a revocation.
- `companions.heartbeat` — every 60 seconds once confirmed. It writes `companionPresence`, a separate table, so the heartbeat does not re-run subscriptions that read the companion itself.
- `companions.unpair` — the companion giving up its token, as when the desktop app links again. It clears its local token first, so an offline Convex never keeps it.
- `companions.revoke` — an admin removing the companion from the Companion card. Deleting the row is the revocation.
- `companions.forInstance` — the engine's companion for its members (null when there is none), with device, version, pairing date, last heartbeat and whether the device confirmed it.

A companion acts with its approver's authority, so it stays paired only while the person who approved it is still an admin or owner of the engine. Removing them, or lowering them to member, unpairs it, the same rule as remote macro triggers. Deleting the engine deletes its companion and its presence row.

## The Companion card

On `/admin/engine`, for managed and self-hosted engines alike: a cloud engine uses a companion for local integrations too. It shows the instance's companion from `companions.forInstance` (null when there is none) with device, version and pairing date. It reads **Online** when the last heartbeat is under three minutes old, otherwise "Last seen …". A companion left unconfirmed by the code pairing older versions offered reads "Awaiting confirmation on the device". The card re-renders once a minute so the badge ages without new data. Admins and owners get **Revoke**.

## Bridging local endpoints

A cloud engine cannot reach `127.0.0.1` on the streamer's PC. For each `local[]` endpoint of an installed module (see [Modules](./modules.md#local-endpoints-local)), the companion can carry the engine's connection instead: the engine dials a bridge on the edge relay, the relay carries it over the companion's outbound connection, and the companion connects it to the address on the PC.

```
OBS <-ws 127.0.0.1:4455- Companion ==(outbound WSS)== Relay DO <==wss /bridge/<module>/<endpoint>== Engine
```

### The flow

1. The companion subscribes to `companionIntegrations.forCompanion({ token })`: each installed module's endpoints, the setting keys they name (never values), what the companion last recorded, which keys the streamer set by hand (`manualKeys`), and `relayAvailable`. Null unless the token is a confirmed companion's.
2. It discovers what it can (OBS's port from obs-websocket's own config file) or the streamer confirms an address in the host's native dialog, and records it with `companionIntegrations.setEndpoint`. The companion keeps the address it dials in its own store; the copy in `companionEndpoints` is for display. Enabling needs an address.
3. It fills in the module's settings with `companionIntegrationsActions.reportDiscovered`: only keys `local[]` names, only on modules installed on its engine, never a `manual` key, and nothing when the report is unchanged, since every setting write makes the engine reconnect. Provenance is read again right before each key is written, so a key the streamer saves by hand meanwhile is skipped. Convex never stores the password, and refuses one unless all of these hold:
   - the streamer opted in through the dashboard and the host's native dialog (`sharesPassword`);
   - the endpoint is turned on;
   - the endpoint's discoverer may hand this module a secret. The allowlist is in `convex/lib/knownDiscoverers.ts`; `obs-websocket` serves only `woofx3_obs`. Another module that declares the same discoverer still gets the host and port, never the password. The companion enforces the same table.
4. Turning an endpoint on or off schedules `companionRelayActions.syncEngine`, which tells the engine with `setRelayConfig({ bridgeOrigin, endpoints })`, or `setRelayConfig(null)` when nothing is bridged. At most 50 endpoints are bridged (`MAX_BRIDGED_ENDPOINTS`, the engine's limit), and `setEndpoint` refuses to turn on a 51st.
5. The companion holds its relay connection with a credential from `companionRelayActions.companionCredential`. The engine gets its own by the `relay.credential.requested` callback.

### Relay hostnames and credentials

- **Hostnames.** Each engine's bridge is served on a hostname the maintenance API allocates (`PUT /v1/companion-routes/{instanceId}`, derived from the engine id, so idempotent), stored as `instances.companionHostname`. Convex checks only its shape (`c-` and twelve base32 characters, under any domain) and otherwise takes it as the API returns it. The companion itself connects to the fixed `RELAY_URL`.
- **Changing the relay's domain.** The domain comes from the maintenance API's `PUBLIC_BASE_DOMAIN`. Convex caches the hostname and never asks again, so changing that domain requires clearing `companionHostname` on every engine. Each engine then allocates its hostname again on its next sync or credential request.
- **Credentials** are `wfxr1.<kid>.<claims>.<HMAC-SHA256>` (`convex/lib/relayCredential.ts`), lasting five minutes, minted only by Convex with `RELAY_SIGNING_KEY` / `RELAY_SIGNING_KEY_ID`; the relay holds the same key and checks them without a lookup. A companion credential is issued only to a confirmed companion with an endpoint to bridge, and is rate limited.
- **The callback.** `relay.credential.requested` answers `{ relay: { bridgeOrigin, endpoints, credential, expiresAt } }`, or `{ relay: null }` when the engine bridges nothing, which makes the engine clear its relay configuration. The answer is never cached. A successful request is not logged at all, since an engine asks about every four minutes. A failure is logged and recorded in `engineEventLog` with the error, never a credential.

### Revocation

Revoking, unpairing or replacing the companion deletes its row and its `companionEndpoints` rows, and schedules `syncEngine`, which clears the engine's relay configuration within seconds. A companion can also stop bridging without its row being deleted. Removing its approver from the account, or lowering them below admin, voids its approval. Both schedule `syncEngine` as well. Independently of Convex reaching anything: a deleted companion cannot mint again, the relay closes its socket when its five-minute credential expires without a refresh, and a newer companion's credential displaces it. So a revoked companion is cut off within five minutes at most.

### When the bridge is offered

All three must hold, or the module settings page is unchanged and nothing is bridged:

- Convex env has `RELAY_URL`, `RELAY_SIGNING_KEY` and `RELAY_SIGNING_KEY_ID`.
- The maintenance API is configured (`MAINTENANCE_API_URL`, `MAINTENANCE_API_KEY`). A self-hosted dashboard without it offers no bridge.
- The engine has a confirmed companion.

### Data

- `companionEndpoints`: per companion and endpoint, `enabled`, the display `address`, `discovered`, `sharesPassword`. Deleted with the companion, and with the module when it is uninstalled. Re-pairing the same installation to the same engine keeps them; the companion wipes its own store when it pairs to a different engine.
- `moduleSettingProvenance`: per engine, module and setting key, `companion` (with `companionValue` for non-secrets) or `manual`. No row means never touched. Deleted when the module is uninstalled (`cascadeDeleteModuleRecord` in `convex/moduleWebhook.ts`) or the engine is deleted.

### Keeping the engine in step

Every change goes through `scheduleRelaySync` (`convex/lib/companionEndpoints.ts`). The cases:

- an endpoint turned on or off;
- the companion confirmed with endpoints already on;
- the companion revoked, re-paired or replaced;
- its approver's role changing;
- a module with enabled endpoints uninstalled;
- the engine registering again. Every handshake, re-registration included, goes through `instances.applyRegistration`.

Each call bumps `instances.relaySyncVersion`. A `syncEngine` run checks that version before it sends, and does nothing once a newer one exists, so an endpoint turned on and then off cannot reach the engine in reverse order. A failed run retries after 10 s, 60 s and 5 min.

Every 15 minutes the `companion relay resync` cron (`companionRelay.resyncBridgedInstances`) sends the configuration again to each engine with an endpoint turned on. It pages through the enabled rows of `companionEndpoints` only, so an idle deployment costs one empty index read. This repairs an engine that restarted, or one whose session cleared its configuration with `setRelayConfig(null)`. The engine's own credential requests also heal it, since a `{ relay: null }` answer clears a configuration it should not hold.

## Companion states

The host sends the dashboard `WindowState` (`companion/core/src/window/mod.rs`): the link state, `CompanionState`, with its fields at the top level, plus `update`, which is `null` or the [ready update](#updates)'s `{ productName, version }`. Integrations and the relay arrive separately as `IntegrationsView` on the `companion://integrations` event (and from `get_integrations`), since they change far more often. The tray's status line is the link state's one-line summary.

Every type the dashboard receives or sends, the event names and the command names live in Rust, in `companion/core/src/window` and the host modules. The dashboard's TypeScript types in `client/src/desktop/generated/window.ts` are generated from them with `ts-rs`, so serde's attributes decide the wire shape for both sides. Never edit the generated file. It also holds each command's argument and result types, which the dashboard's `call` (`client/src/desktop/invoke.ts`) uses: a command with arguments takes them as one struct, its `args` parameter, so a renamed field changes both sides at once. After changing a wire type, regenerate it with `cargo run --features ts --example write_window_bindings` in `companion/core`. The `ts` feature carries the generator, so the app does not; with it, a core test fails while the committed file is stale, and CI runs that test.

| State | When |
|---|---|
| `starting` | Before the stored token has been read |
| `offline` | A token is stored but Convex has not answered within a few seconds, so whether it is still paired cannot be told |
| `unpaired` | No token: the dashboard has not linked this computer, or the link was revoked |
| `paired` | Linked. Carries the engine and whether Convex is connected |
| `error` | The credential store failed, or the connection to Convex could not be opened |

On start, a confirmed token resumes the paired session. An unconfirmed token, left by a code pairing nobody can finish any more, is given up and released on the server.

Every command is async, and credential store and integration file calls run on Tokio's blocking pool in the order they were asked for. Convex calls are bounded by a timeout. Tray updates wait for the main thread, so nothing that holds a lock may run there.
