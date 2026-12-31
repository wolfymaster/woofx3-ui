# API keys

| Route | Component | Purpose |
|---|---|---|
| `/admin/api-keys` | `client/src/pages/admin/api-keys.tsx` | Create, list and revoke the engine's API keys, and approve a sign-in by its code |

An API key lets a tool outside the dashboard call an engine, limited to the scopes it was given. The engine owns the keys, their scopes and the sign-ins waiting for approval; the dashboard only asks. Everything goes through the `apiKeys` gateway namespace (`client/src/engine/hooks/use-api-keys.ts`): hosted, the actions in `convex/apiKeys.ts` relay to the engine; the direct gateway, for local mode, calls the engine itself.

## Who sees it

The feature is behind the `admin.apiKeys` [feature flag](../patterns/feature-flags.md). With it:

- Admin lists **API keys** in both menus and in quick actions (`withApiKeys` in `nav-config.ts` leaves it out otherwise), and `components/api-keys/api-keys-route.tsx` serves the page to admins.
- Integrations shows a link to the page in place of its Advanced card (`api-keys-switch.tsx`).
- The page says so when the engine does not advertise `clients.apiKeys`; the code form also needs `clients.deviceLogin`.
- Every action in `convex/apiKeys.ts` requires the flag and the engine's `admin` role.

Without it, and while it loads, no key query runs: the route leads to `/admin`, no menu lists the page, and Integrations keeps `api-keys-placeholder.tsx`, a card that does nothing yet. Local mode has no flags and serves no such page.

## The key is shown once

The engine keeps a hash, so `createApiKey` is the only answer that ever holds the key. In hosted mode it passes through the `apiKeys.create` action on its way to the admin's browser. It is never stored in Convex, cached by the direct gateway or logged. In the browser only the create dialog's body holds it, and closing the dialog or switching engine unmounts that body. The dialog ignores clicks outside it, and cannot be closed while the key is being made, so a key is not lost by accident.

## Scopes in plain words

`client/src/lib/engine-scopes.ts` gives each scope its area and one line of text. Its map covers `EngineScope` exhaustively, so a scope added to `@woofx3/api` fails the type check until it has words. A key or a sign-in may still name a scope this build does not know, from a newer engine; that one is shown by its own name. A new key starts with every read scope and nothing else. `clients:admin` can create keys with any access, so the UI warns that it amounts to full access.

## Approving a sign-in code

A program such as a command line tool starts a sign-in on the engine and shows a short code. The admin types that code here, reads what the program asks for, and approves or denies it. A website that pairs with a local or self-hosted engine uses the same form; it shows the site's address, and gets full access. A website becomes a paired client rather than an API key: it is not in the list, and this page cannot withdraw its access, which the form says before the approval.

The form asks for the code and never lists the waiting sign-ins. Anyone who can reach the engine can start one under any name, so only the code ties a sign-in to the program in front of the admin. `client/src/lib/sign-in-refusal.ts` turns each refusal code into a sentence.

A program's new key appears in the list once it collects it, a few seconds after the approval; the list has a refresh button for that.
