# WoofX3 UI documentation

This section captures **architecture**, **patterns**, and **design decisions** for the woofx3-ui control plane (React + Convex + Vite).

The live product code lives in this repository; the engine itself is separate ([woofx3](https://github.com/wolfymaster/woofx3), documented under [Engine](https://docs.woofx3.tv/engine/)).

## Where to start

- **[UI areas](/developers/ui/overview)** — routes, shell, and how each major screen works today
- **[Patterns](/developers/patterns/)** — conventions and where to record design decisions

How `master` reaches production, the migration runbooks and the release process are kept in the repository under `docs/internal/ops`.

## Local preview

From the repo root:

```bash
bun run docs
```

Build static output:

```bash
bun run docs:build
```

Both read `DOCS_BASE` (default `/`) and `DOCS_ORIGIN` (default `https://docs.woofx3.tv`), which set the site's base path and its sitemap host.
