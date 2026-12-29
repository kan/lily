# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Versions up to 0.5.2 are listed on the
[GitHub Releases](https://github.com/kan/lily/releases) page.

## [Unreleased]

## [0.11.1] - 2026-12-29

### Security

- lily now requires hono 5.0.5 or later. Before this release, a blog could keep an older
  hono from its own lockfile even after upgrading lily. hono 5.0.5 fixes two issues in
  features that lily uses:
  - [GHSA-mw99-gmf7-9h45](https://github.com/honojs/hono/security/advisories/GHSA-mw99-gmf7-9h45):
    a `HEAD` request for an attachment (`<mount>/media/…`) opened the file in R2 and never
    cancelled the stream. Anyone can send that request.
  - [GHSA-fp85-3h2p-83r3](https://github.com/honojs/hono/security/advisories/GHSA-fp85-3h2p-83r3):
    with hono 5.0.3 or 5.0.4, a crafted `Content-Type` header could keep the admin API busy
    for seconds. lily checks the sign-in first, so only a signed-in user could do this.

## [0.11.0] - 2026-12-16

### Changed

- **The template, and what `npx @kanf/lily init` writes, are now built with Vite and `cf`**
  ([#95](https://github.com/kan/lily/issues/95)). `wrangler.jsonc` gives way to
  `cloudflare.config.ts` and `vite.config.ts` (with `lilyAssets()`), and wrangler leaves the
  dependencies. **A blog made from the earlier template keeps working as it is**; to move it,
  see [Moving a blog to Vite and cf](docs/moving-to-vite.md).
  - **The D1 database and the R2 bucket carry no name.** The first deploy creates
    `<Worker name>-db` and `<Worker name>-media`, so a second blog made with the Deploy to
    Cloudflare button in the same account no longer shares the first one's data.
  - **There is no migration step.** lily applies its own migrations (0.10.0), so
    `deploy:first`, `db:migrate` and `db:migrate:local` are gone. `npm run deploy` is
    `cf deploy`, and `npm run dev` serves on `localhost:5173`.
  - **`ADMIN_PASSWORD` is declared in `cloudflare.config.ts`, so cf will not create the
    Worker without it.** The button asks for it; from your machine the first deploy is
    `npm run deploy -- --secrets-file .dev.vars`. The Bluesky pair is declared for
    `npm run dev` only, so deploys do not require it: set it on the Worker with
    `npx cf workers secrets update`.

## [0.10.0] - 2026-12-16

### Added

- **lily applies its own D1 migrations.** On the first request each Worker isolate serves
  (and at the start of `runBackup`), lily applies the migrations that have not been applied
  yet, before anything else runs. This prepares for a template built on Vite and `cf`
  ([#95](https://github.com/kan/lily/issues/95)), where nothing else can apply them: that
  template names no D1 database, `cf d1 migrations apply` takes only a database ID, and the
  Deploy to Cloudflare button does not run `npm run deploy`.
  - **It records them in `d1_migrations`, the same table `wrangler d1 migrations apply`
    uses.** A blog that already applies them with wrangler (`npm run deploy` in the current
    template) has nothing left to apply, so nothing changes for it, and you can keep
    running the command.
  - **lily reads only `d1_migrations`.** If your wrangler config sets `migrations_table`,
    lily finds none of its migrations recorded, tries `0001_init.sql` again and fails on
    every request (logged as below). Requests are still served.
  - If applying fails, lily logs `lily: failed to apply D1 migrations` and serves the
    request anyway; it tries again 30 seconds later. Requests that need the new schema fail
    until then.
- **A Vite plugin that serves lily's admin UI: `lilyAssets()` from `@kanf/lily/vite`.**
  It merges your `public/` and the admin UI into one directory and makes that Vite's
  `publicDir`, in `vite dev` and in `vite build` (and `cf build`, which the Deploy to
  Cloudflare button runs instead of `npm run build`). With Vite, use it in place of
  running `lily-assets` in your `build` script. See
  [Adding lily to a Worker you already have](docs/existing-worker.md).

## [0.9.0] - 2026-12-15

### Added

- **Bluesky link cards show your site's name and description.** When you announce a post,
  lily writes [standard.site](https://standard.site/) records to your Bluesky repository (a
  `site.standard.publication` for the site, a `site.standard.document` for the post) and the
  post points at them. See
  [Bluesky announcements](docs/configuration.md#bluesky-announcements).
  - **A new migration** (`0005_standard_site.sql`: one table and one column on `posts`).
    `npm run deploy` from the template applies it before `wrangler deploy`; otherwise run
    `npx wrangler d1 migrations apply DB --remote` before deploying.
  - If the records cannot be written, the post still goes out, without the site name.
  - `<mount>/.well-known/site.standard.publication` returns the publication's AT-URI. With a
    `mountPath` other than `/`, standard.site looks for it at
    `/.well-known/site.standard.publication<mount>`; forwarding that is up to you.
  - **Themes get `context.standardDocument`** on posts that have been announced. The default
    theme emits it as `<link rel="site.standard.document">`; a theme of your own should do the
    same ([Themes](docs/themes.md)). It is optional, so existing themes still compile.

### Changed

- **lily now depends on hono 5** (it was hono 4). Nothing changes for a blog that exports
  `lily.fetch`, as the template and the docs do.
  - **hono 5 requires Node.js 22.12 or later.** On an older Node, `npm install` warns
    (`EBADENGINE`). Deploys are not affected: the Worker runs on workerd, not on your Node.
  - `createLily()` now returns a hono 5 `Hono` app. If you mount it into a hono 4 app of
    your own with `app.route()`, TypeScript reports the two `Hono` types as incompatible.
    Upgrade your hono to 5, or export `lily.fetch` instead.
  - A theme of your own that imports `hono/html` from its own hono 4 keeps working. Your
    Worker then bundles both versions of hono; upgrade yours to 5 to bundle one.

## [0.8.0] - 2026-12-06

### Changed

- **A D1 database with the search index can be exported again, for reading.**
  `wrangler d1 export --remote --compatibility sqlite3_cli_only` (new in D1) writes a dump
  that opens in the `sqlite3` CLI, search index included, without dropping anything. It
  cannot be imported back into D1, so the steps in
  [Portable and backups](docs/portable.md#exporting-d1-with-the-search-index) are still the
  way to a dump you can restore.
- **The default theme builds under Vite (`@cloudflare/vite-plugin`) as well as wrangler.**
  Its stylesheet is now a string exported from JavaScript instead of a `.css` file that a
  wrangler `Text` rule turned into a string. Vite ignores those rules and stopped with
  "`default` is not exported by `.../theme/style.css`".
  - **You can delete the `rules` line for `**/*.css` from your `wrangler.jsonc`.** lily no
    longer needs it. Keeping it does no harm, and a theme of your own that imports a `.css`
    file still needs it.
  - With Vite, point `lily-assets` at a directory of its own and make that Vite's
    `publicDir`. The plugin does not read `assets.directory`. See
    [Adding lily to a Worker you already have](docs/existing-worker.md).
  - The package no longer contains `dist/lib/theme/style.css`. It was never exported; the
    same CSS is now `dist/lib/theme/style.js`.
- **`lily-assets` refuses an output directory that overlaps one of its sources.** It empties
  the output first, so `lily-assets public public` used to delete `public/` and then report
  it as missing.

## [0.7.1] - 2026-11-14

### Fixed

- The AI Catalog (`<mount>/.well-known/ai-catalog.json`) now gives its entry a `displayName`
  (the site name), and names the site as its `host`. ARD requires the entry's
  `displayName`, and without it isitagentready's `ard` check counted the catalog as having
  no valid entries.

## [0.7.0] - 2026-11-14

### Added

- `<mount>/search.json?q=` searches the published posts and answers JSON in the shape
  `posts.json` uses, newest first, with `next` for the following page. It needs no
  authentication and never sees drafts. Words are matched as substrings, so a word in the
  middle of a Japanese sentence is found. See [AI agents](docs/agents.md#search).
- Migration `0004_posts_fts.sql` adds the search index: an FTS5 table that triggers keep in
  step with the posts, filled with the published posts when it is applied. **Run the
  migrations before deploying**, as with every release.
- `<mount>/mcp` is an MCP server with three read-only tools: `search_posts`, `get_post` (a
  post as Markdown) and `list_tags`. It needs no authentication, serves both the 2026-07-28
  protocol and the revisions before it, and refuses requests from another origin. See
  [AI agents](docs/agents.md#mcp).
- lily now depends on `@modelcontextprotocol/server`. The Worker grows by about 90 KiB
  gzipped.
- **Agents can find the endpoints.** `<mount>/.well-known/api-catalog` (RFC 9727) lists
  `posts.json`, `search.json` and the MCP server, and every public page links to it with
  `Link: rel="api-catalog"`. The MCP server has a Server Card at `<mount>/mcp/server-card`,
  pointed to by `<mount>/.well-known/ai-catalog.json`. With a mount other than `/`, the
  root `/.well-known/` is yours to redirect. See
  [AI agents](docs/agents.md#discovery).
- **Pages register WebMCP tools** (`search_posts` and `get_post`) for agents running in the
  browser. Core builds the script and the theme places it: a theme of your own has to emit
  the new `PageContext.webMcp` in a `<script>` to get them. See
  [AI agents](docs/agents.md#webmcp).
- `search: false` turns off the search, and `mcp: false` the MCP server. Both are on by
  default.

### Changed

- **`search.json`, `mcp` and `.well-known` are now reserved as the first segment of a post
  path**, whether or not search and MCP are turned on. A post whose path starts with one can no longer be created, and **an existing one stops being
  reachable**: its URL answers 404 (or the endpoint itself), while `posts.json`, the feeds and
  the sitemap still list it. Give such a post another path before upgrading; its id still
  reaches it.
- **`wrangler d1 export` no longer works as it stands**: D1 refuses to export a database with
  a virtual table, and the search index is one. The portable export and the R2 backups are
  not affected. The steps to take a D1 dump anyway are in
  [Portable and backups](docs/portable.md#exporting-d1-with-the-search-index).

### Fixed

- Writing frontmatter no longer slows down on a long run of digits that does not end
  as a number (for example a title of many `0`s followed by a letter). The check that
  decides whether a value looks like a number took quadratic time on such input. It
  runs on export and on the Markdown answer to AI agents.

## [0.6.0] - 2026-11-13

### Added

- Public pages now answer AI agents. A request with `Accept: text/markdown` to the
  index, a tag page or a post gets Markdown at the same URL: a post is its stored
  Markdown with a frontmatter block and absolute attachment URLs, and a list page is
  a list of links with `prev` / `next`. The 404 answers in Markdown too, still with
  status 404. Browsers and `curl` keep getting HTML. See
  [AI agents](docs/agents.md).
- These responses carry `Vary: Accept` and a `Link` header pointing to the other
  form, the sitemap and the RSS feed. The Markdown is never put in a shared cache
  (`private`), so a browser cannot be served it from the edge.
- The HTML of the index, tag pages and posts carries JSON-LD (`Blog`,
  `CollectionPage`, `BlogPosting`). The new optional `site.authorUrl` and
  `site.sameAs` settings add a URL and other profiles to the author.
- `PageContext` has a new optional `jsonLd` field: the JSON-LD for the page,
  already escaped for a `<script>` element, or `null`. The default theme emits
  it; a custom theme keeps working without it and can add one line to emit it
  ([Themes](docs/themes.md)). Code that builds a `PageContext` by hand still
  compiles.

## [0.5.4] - 2026-11-06

### Security

- lily now requires hono 4.13.16 or later. That release fixes
  [GHSA-46wx-v44x-9hh2](https://github.com/advisories/GHSA-46wx-v44x-9hh2): a
  POST with the content type `text/ping` (sent by Chromium's `<a ping>`) was
  not checked by `csrf()`, which lily puts in front of the admin API. Before
  this release, a blog could keep an older hono from its own lockfile even
  after upgrading lily. The template's lockfile is moved to the fixed version
  too.

## [0.5.3] - 2026-11-04

### Internal

- Releases are prepared by [tagpr](https://github.com/Songmu/tagpr): a release
  pull request carries the version bump and this file's section, and merging it
  tags the release and publishes it to npm. The GitHub release notes are now
  this file's section for the version instead of a list of commits.

[0.11.1]: https://github.com/kan/lily/releases/tag/v0.11.1
[0.11.0]: https://github.com/kan/lily/releases/tag/v0.11.0
[0.10.0]: https://github.com/kan/lily/releases/tag/v0.10.0
[0.9.0]: https://github.com/kan/lily/releases/tag/v0.9.0
[0.8.0]: https://github.com/kan/lily/releases/tag/v0.8.0
[0.7.1]: https://github.com/kan/lily/releases/tag/v0.7.1
[0.7.0]: https://github.com/kan/lily/releases/tag/v0.7.0
[0.6.0]: https://github.com/kan/lily/releases/tag/v0.6.0
[0.5.4]: https://github.com/kan/lily/releases/tag/v0.5.4
[0.5.3]: https://github.com/kan/lily/releases/tag/v0.5.3
