# Configuration

[lily](../README.md) → Configuration

`createLily(config)` takes one object. Everything site-specific lives there; `core/` knows
these types and nothing else.

| Key | What |
|---|---|
| `site.url` | The origin you serve from. Absolute URLs in feeds and `<link rel=canonical>` start here |
| `site.name` / `site.description` / `site.author` | Shown in `<title>`, OGP, the feeds and the JSON-LD |
| `site.authorUrl` | Optional. A page about the author, emitted as the JSON-LD `Person`'s `url`. Omit it and the `Person` carries only a name |
| `site.sameAs` | Optional. URLs of the author's other profiles (GitHub, Bluesky, …), emitted as the `Person`'s `sameAs`. **lily knows no account of yours**, so nothing appears here unless you list it |
| `site.lang` | BCP 47 language of the content. **No default in core** — a site in another language must not be quietly served as Japanese |
| `site.uiLang` | BCP 47 language of the *words the theme and the login page put on screen*, if that differs from the content. Defaults to `lang`; a language lily has no table for falls back to English, and [the theme can carry its own words](./themes.md#changing-the-words-without-copying-the-theme). **Never chosen from `Accept-Language`** — public pages are shared-cached, so one reader's language would be served to the next |
| `site.timeZone` | IANA name used to cut dates into days. **No default either**: falling back to the runtime's zone changes a post's date between the Worker and the browser |
| `site.ogImage` | One image for the whole site, used when a post has not chosen its own. Absolute URL; width and height only when you know them |
| `site.favicon` | Absolute URL. Omit it and the theme emits no `<link rel="icon">` |
| `mountPath` | `'/'` or `'/blog'`. A first-class setting, not a rewrite |
| `theme` | A `Theme` implementation. `defaultTheme` from `@kanf/lily/theme`, or your own |
| `assets` | Filenames served at the mount root (`favicon.ico`, …). **Listing one reserves it as a post path** — serve it without reserving it and a post with that name becomes unreachable |
| `ogImageAsset` | The asset holding `site.ogImage`, used only for the Bluesky card thumbnail (a Worker cannot fetch a URL in its own zone, so this is read through `ASSETS` instead) |
| `media.images` | Convert images at delivery time through Cloudflare Images. Without the `IMAGES` binding, `true` still serves originals |
| `search` | `false` turns off the full-text search: `search.json` and the `search_posts` tool. On by default ([AI agents](./agents.md)) |
| `mcp` | `false` turns off the MCP server and its Server Card. On by default |
| `auth` | `(env) => AuthAdapter`. A function because team names and passwords belong in `env`, not in the repository |
| `bluesky` | `(env) => BlueskyCredentials \| null`. Omit it and the announce endpoint reports "not configured" rather than disappearing |

## The URLs it serves

Everything is relative to `mountPath`.

| Path | What |
|---|---|
| `/`, `/page/2/` | Index, paginated |
| `/<post-path>/` | A post. Former paths 308 to the current one |
| `/tags/<slug>/`, `/tags/<slug>/page/2/` | Tag pages |
| `/rss.xml`, `/atom.xml` | Full-text feeds |
| `/sitemap-index.xml`, `/sitemap-0.xml` | Sitemap |
| `/posts.json` | Recent posts as JSON (`?limit=`), for another site to list them |
| `/search.json` | Full-text search over published posts (`?q=`), for AI agents ([AI agents](./agents.md#search)) |
| `/mcp` | MCP server with read-only tools over the published posts ([AI agents](./agents.md#mcp)) |
| `/mcp/server-card` | The MCP server's Server Card ([AI agents](./agents.md#discovery)) |
| `/.well-known/api-catalog`, `/.well-known/ai-catalog.json` | Where the endpoints above are, for agents ([AI agents](./agents.md#discovery)) |
| `/.well-known/site.standard.publication` | The AT-URI of the site's standard.site publication, as plain text. 404 until the first announcement ([Bluesky announcements](#bluesky-announcements)) |
| `/styles.css` | The theme's stylesheet |
| `/preview/<token>` | Draft preview |
| `/media/<public-id>/<filename>` | Attachments |
| `/404` | Not found |
| `/admin/*`, `/api/*` | Admin UI and admin API. **Behind the `AuthAdapter`** |

The first segment of a post path cannot collide with any of these: the route names, the URL
builder and the path validator all read the same table (`core/routes/fixed.ts`), so "the URL
can be generated but is not reserved" cannot quietly become true.

The index, post, tag and not-found pages also answer `Accept: text/markdown` with Markdown at
the same URL ([AI agents](./agents.md)).

## Bluesky announcements

With `bluesky` set, a published post has an **Announce** button in the admin UI. It posts the
title and the URL with a link card, once per post: the post's URI is stored, and a second
press is refused.

**The card shows your site's name and description**, as Bluesky shows them for blogs on
[standard.site](https://standard.site/). On the first announcement lily creates a
`site.standard.publication` record in your Bluesky repository from `site.url`, `mountPath`,
`site.name` and `site.description`, and on every announcement a `site.standard.document`
record for the post. The post points at both.

- **Bluesky matches the records to the post by URL alone**, so nothing has to be set up on
  your side for the name to appear.
- **Rename the site and the next announcement updates the publication.** Bluesky reads its
  latest version, so earlier cards show the new name too.
- **The document is written once, at the announcement.** Editing or deleting the post
  afterwards does not touch it; the card is pinned to the version it was posted with anyway.
- **If the records cannot be written, the announcement still goes out**, without the site
  name, and the reason is in the Worker's log.
- Other services that read standard.site check that the site claims the records:
  `<link rel="site.standard.document">` on the post page (the default theme emits it; see
  [Themes](./themes.md) for yours) and `/.well-known/site.standard.publication`. **With a
  `mountPath` other than `/`**, lily serves the latter at
  `<mount>/.well-known/site.standard.publication`, but standard.site looks for it at
  `/.well-known/site.standard.publication<mount>` (for example
  `/.well-known/site.standard.publication/blog`). Serving that from your root is up to you,
  as with the [agent discovery documents](./agents.md#discovery).

## Public API

Only what `src/index.ts` exports. Do not reach into `src/core/`.

| Entry point | What |
|---|---|
| `@kanf/lily` | `createLily` / config and theme types / auth adapters / `runBackup` / `createPaths` / `createDateFormat` / the admin-link contract / zip |
| `@kanf/lily/theme` | The default theme (`defaultTheme`). Separate because it carries a stylesheet |
| `@kanf/lily/paths` | URL construction and post-path rules. **Uses no Workers types**, so Node can import it |
| `@kanf/lily/zip` | Reading and writing the portable archive. Same, which is what makes it usable from an E2E fixture loader |
| `@kanf/lily/test-support` | Runs the migrations inside a consumer's Vitest. **Imports `cloudflare:test`**, so production code must not touch it |
| `@kanf/lily/vite` | The Vite plugin (`lilyAssets()`) that merges `public/` and the admin UI into Vite's `publicDir`. **Runs on Node**, from `vite.config.ts` ([Adding lily to a Worker you already have](./existing-worker.md)) |

**What ships is `tsc` output — `.js` + `.d.ts` (`dist/lib`); `src/` is not in the package.**
Shipping sources would apply *your* tsconfig to lily's code, so anyone stricter than lily
(`exactOptionalPropertyTypes`, say) would fail to compile it — `skipLibCheck` only covers
`.d.ts`.

