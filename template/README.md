# my-blog

A blog on Cloudflare Workers, running [lily](https://github.com/kan/lily) (`@kanf/lily`).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/kan/lily/tree/main/template)

**A Worker, a D1 database and an R2 bucket is the whole stack.** Posts live in D1, images
live in R2, and the admin UI ships prebuilt inside the package — there is no build step for
it, and no Vue toolchain on your side.

## Deploying with the button

The button copies this directory into a repository of your own, asks for the secrets listed
in `.dev.vars.example` (that is where the `ADMIN_PASSWORD` field comes from), builds it
(`cf build`) and deploys it (`cf deploy`). The first deploy creates the D1 database and the R2
bucket, named after the Worker (`<Worker name>-db` and `<Worker name>-media`). lily creates its
tables itself on the first request.

**Give `ADMIN_PASSWORD` 12 characters or more.** Nothing on the deploy screen checks it, and
a shorter one is refused afterwards: the site serves fine, but `/admin/` opens onto a notice
instead of a login form. Getting out of that takes two steps — replace the secret (Settings →
Variables and Secrets on the Worker, or `npx cf workers secrets update ADMIN_PASSWORD`) **and
deploy again**, because the Worker that is running keeps the old value until the next
deployment. **If the screen never asked for it**, set it the same way: until it is set,
`/admin/` stays shut.

**A Cloudflare account is all it needs.** Nothing has to be created beforehand, and no
resource name or ID is ever written into the repository: the bindings in
`cloudflare.config.ts` carry neither, which is also why a second blog made with the button in
the same account gets a database and a bucket of its own.

The Worker takes the name you give it on the setup screen, and keeps it on every later push;
the `name` in `cloudflare.config.ts` stays `my-blog` and is not used.

Afterwards, set `site.url` in `src/config.ts` to the URL you are actually serving from (your
domain, or the `*.workers.dev` one) and push — it is the origin every absolute URL in the
feeds and `<link rel="canonical">` is built from.

### What the button asks of your GitHub account

Copying this directory means **creating a repository**, so Cloudflare's GitHub app has to be
installed with room to make one. A repository that does not exist yet cannot be picked from
the "only select repositories" list, so the grant starts out wider than the one repository
you are about to get.

It does not have to stay that way. Once the deploy is done, GitHub → *Settings* →
*Applications* → *Cloudflare Workers and Pages* → *Repository access* → **Only select
repositories** narrows it to the blog, and *Uninstall* on the same page removes it entirely.

**Or skip GitHub altogether.** The Git connection exists so that pushing redeploys you; it is
not how the Worker gets deployed. Copy this directory, keep it wherever you like, and use the
commands below — nothing in lily needs a repository, and writing a post never touches one
either, because posts live in D1.

## Running it locally

```bash
npm install
cp .dev.vars.example .dev.vars   # put a password in ADMIN_PASSWORD (12 characters or more)
npm run dev                      # http://localhost:5173
```

The local D1 and R2 live in `.cloudflare/state`. The admin UI is at `/admin/`. Without a
password in `.dev.vars` it still opens locally: lily falls back to the `localhostOnly` adapter, which only lets a request through when the host is
`localhost` or `127.0.0.1`. **That fallback cannot pass in production**, so forgetting the
secret does not leave the door open — it leaves it shut.

## Deploying from your machine

Without the button, the same thing by hand:

```bash
npx cf auth login
npm run deploy -- --secrets-file .dev.vars   # the first time only (see below)
```

Every deploy after that is `npm run deploy`.

**The first deploy takes the password from a file.** `cloudflare.config.ts` declares
`ADMIN_PASSWORD`, so cf will not create the Worker without it, and a Worker that does not exist
yet cannot be given a secret beforehand. `--secrets-file` uploads only the names declared
there, so put the password in `.dev.vars` (12 characters or more) first. From then on deploys
keep the secrets the Worker has; replace one with `npx cf workers secrets update <NAME>`.

There is no migration step. After each deploy, lily applies whatever migrations the database
is missing on the first request, before anything else runs.

### Announcing on Bluesky (optional)

```bash
npx cf workers secrets update BLUESKY_IDENTIFIER
npx cf workers secrets update BLUESKY_APP_PASSWORD   # an App Password, not your account password
```

These two are declared in `cloudflare.config.ts` only for `npm run dev`, because a declared
secret is one every deploy requires. Deploys keep them all the same.

## What is where

| Path | What |
|---|---|
| `src/config.ts` | **Everything site-specific**: name, URL, language, time zone, OGP image, which auth adapter, Bluesky |
| `src/index.ts` | The Worker entry point. Two lines, unless you add a scheduled backup |
| `public/` | Files served at the site root (`favicon.ico`, `ogp.png`, …). Create it if you need it, and list the names in `assets` in `src/config.ts` |
| `cloudflare.config.ts` | The Worker: its name, the bindings, the secrets it takes |
| `vite.config.ts` | The build. `lilyAssets()` serves `public/` and lily's admin UI |
| `.dev.vars.example` | The secrets this blog takes. Also what the *Deploy to Cloudflare* screen asks for |

`lilyAssets()` merges `public/` and lily's prebuilt admin UI and hands the result to Vite as
its `publicDir`, in `npm run dev` and in every build. It ships with lily (`@kanf/lily/vite`),
because lily is what knows where its admin build lives.

## Writing posts

Everything happens in the admin UI: writing, drag-and-drop images, tags, scheduling the
publication time, changing a post's URL (the old one keeps working), previewing a draft
through a shareable link.

**Nothing about a post lives in this repository.** The source of truth is D1, so writing a
post means no commit and no deploy. To take your posts out — or to move them in from a static
site generator — use the export and import in the admin UI: a zip of
`posts/<path>/index.md` plus the images next to it, readable without lily.

## Backups (optional)

A daily copy of that same portable archive, in a second R2 bucket:

1. Add the bucket and a cron trigger in `cloudflare.config.ts` (the commented block at the
   bottom of `env`).
2. Turn `src/index.ts` into a handler with a `scheduled` function:

```ts
import { runBackup } from '@kanf/lily';
import { lily } from './config';

export default {
  fetch: lily.fetch,
  async scheduled(_controller, env: Env) {
    // await it: handing this to waitUntil would make the handler succeed either way.
    await runBackup(env.DB, env.MEDIA, env.BACKUP, { keep: 30 });
  },
} satisfies ExportedHandler<Env>;
```

Generations are counted, not dated — 30 archives are kept, so the last one taken survives
however long the cron was down.

## Images through Cloudflare Images (optional)

Add `IMAGES: bindings.images()` to `env` in `cloudflare.config.ts` and `media: { images: true }` to
the config. Attachments are then converted to AVIF or WebP at delivery time, **and fall back
to the original** on any failure. The URLs do not change either way, so turning it off later
rewrites nothing.

## Making it look different

`theme: defaultTheme` is a `Theme` implementation — four functions and one stylesheet. Copy
`node_modules/@kanf/lily/dist/lib/theme` into your own `src/theme/`, change what you want, and
pass yours instead. The theme receives the data for a page and nothing else; URLs are built
for it, so a copied theme keeps working if you move the blog to a subpath.

## Documentation

- [lily's README](https://github.com/kan/lily#readme) — what it is, and what else it can do
- [Configuration](https://github.com/kan/lily/blob/main/docs/configuration.md) — every field
  of the config above, the URLs lily serves, and what the package exports
- [Authentication](https://github.com/kan/lily/blob/main/docs/authentication.md),
  [Themes](https://github.com/kan/lily/blob/main/docs/themes.md),
  [Images](https://github.com/kan/lily/blob/main/docs/images.md),
  [Import, export and backups](https://github.com/kan/lily/blob/main/docs/portable.md)
- [`DESIGN.md`](https://github.com/kan/lily/blob/main/DESIGN.md) — why lily is built the way
  it is (in Japanese)
