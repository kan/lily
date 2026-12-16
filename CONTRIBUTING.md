# Contributing

This is the page for working **on** lily. Using it is [`README.md`](./README.md) and
[`docs/`](./docs); why it is
shaped the way it is, in Japanese, is [`DESIGN.md`](./DESIGN.md).

**lily is an npm package, not a deployment.** The `wrangler.jsonc` at the root exists so that
Vitest can start a real workerd with the right bindings, and so `wrangler types` can generate
`Env`. This Worker is never deployed.

## Commands

```bash
npm install
npm test          # Vitest, on a real workerd with a real D1
npm run typecheck # wrangler types → tsc (two projects: src, and the admin UI)
npm run lint      # ESLint (type-aware; wrangler types runs first)
npm run build     # build both of the things that ship (below)
npm run db:migrate:local  # apply the migrations to the local D1 used by tests
```

`npm run build` has two halves, and both end up in the package:

| | What | With |
|---|---|---|
| `build:admin` | The admin UI (Vue) into `dist/admin` | vite |
| `build:lib` | The CMS itself into `dist/lib` (`.js` + `.d.ts`) | `tsc -p tsconfig.build.json` |

## Things that will bite you

**`exports` points at `dist/lib`.** From a consumer linked with `file:`, editing `src/` sends
them nothing at all. While going back and forth, run `npm run build:lib:watch` alongside.

**The default theme's CSS is a string in `src/theme/style.ts`, not a `.css` file** (why: the
comment at its top). **A backtick or `${` ends the string**, so quote identifiers in its CSS
comments with `"`.

**Vitest does not run without a build**, because the test `wrangler.jsonc` points
`assets.directory` at `dist/`. `npm test` handles it through `pretest`, which builds
`dist/admin` and runs `scripts/test-assets.mjs` for the test-only static assets (a favicon
and an OGP image). **`pretest` does not build `dist/lib`** — lily's own tests read `src/`
directly. Those test assets are **not in the package**: what to serve is the consumer's
decision via `PageConfig.assets`, so lily ships no images at all.

**The migrations are the only definition of the schema.** Consumers built with wrangler point
`migrations_dir` at `node_modules/@kanf/lily/migrations`, so a migration that lands in a
release is a migration someone else will run.

**lily also applies them itself** (`src/core/db/migrate.ts`), for setups that cannot run
`wrangler d1 migrations apply`, the template among them (Vite and cf, no database ID). It
reads them from `src/core/db/d1-migrations.ts`, which is generated from `migrations/`:
**after adding a migration, run `npm run migrations:embed` and commit the result.** A test fails if it is out of date. Nothing in the build runs it for
you: CI builds before it tests, so a build that regenerated the file would hide a commit that
forgot it.

**`src/index.ts` is the boundary.** Anything not exported from it is free to move; anything
exported from it needs a thought about who is importing it.

## Layout

```
migrations/   D1 migrations, plain SQL. The only definition of the schema
bin/          **Ships.** lily: `npx @kanf/lily init` writes a new blog from template/.
              lily-assets: merges a consumer's public/ and the prebuilt admin UI into one
              directory (the merge itself is assets.mjs, shared with vite/).
              Plain .mjs because they run on Node, unlike dist/lib
vite/         **Ships.** The Vite plugin (`@kanf/lily/vite`): the same merge, made
              Vite's publicDir. Plain .mjs with a hand-written .d.ts, for the same reason
template/     A minimal consumer project, built with Vite and cf (cloudflare.config.ts,
              vite.config.ts). **Ships too** (init copies it from the package,
              so a scaffolded blog matches the lily that made it), except its
              package-lock.json — that one is committed for the Deploy to Cloudflare
              button, which installs with npm ci from GitHub
src/
  index.ts    The public API. Consumers import nothing else
  core/       The CMS itself (knows nothing site-specific)
    db/       Row types and queries. SQL does not leave this directory
    paths.ts  mountPath and URL construction, normalizePostPath / normalizeSegment
    slug.ts   Tag name → slug (ends up in normalizeSegment)
    api/      The admin API, mounted at <mount>/api without knowing the mount
    auth/     The AuthAdapter type, the three adapters and the login page
    feed/     RSS 2.0 and Atom. Both full text
    media/    Optional image optimisation, accepted formats, dimensions from headers
    render/   Markdown → HTML, in two stages: one when storing, one when serving
    transfer/ Portable import/export: frontmatter, zip, round-trip rules
    routes/   fixed.ts is the canonical list of core's route names. public.ts is
              for humans, feeds.ts for machines (and static assets), media.ts for
              attachments, api.ts is the protection boundary (require-auth.ts inside)
    admin-hint.ts The cookie marking a browser that has opened the admin UI; the
              code that sets it and the code that clears it, side by side
    theme.ts  What a theme implements. core serves no page HTML of its own
              (one exception: auth/login-page.ts)
    date.ts   Date formatting parts. core does not use them; themes and the admin
              UI do, passing in the configured timeZone
  theme/      The default theme. A Theme implementation with no site-specific value
  admin/      The Vue admin UI. Built separately (vite) into dist/admin
scripts/      **None of these ship.** test-assets.mjs (test images), clean-lib.mjs
              (cleaning dist/lib before tsc writes it), embed-migrations.mjs
              (migrations/ → src/core/db/d1-migrations.ts),
              check-fresh.mjs (is dist/lib older than src? consumers call it),
              tagpr/ (the release scripts; a subtree of kan/tagpr-scripts)
test/         Vitest. Must pass knowing nothing about any consumer
.github/      CI (typecheck + emit + test on push/PR), tagpr (release PR), publish (on v* tags), dependabot
tsconfig.json        Type checking (src + test). tsconfig.admin.json is the admin UI
tsconfig.build.json  The emit that ships (dist/lib). Extends the above
```

## Lint

**The linter only looks at what the type checker cannot.** `tsconfig.json` already runs
`strict`, `noUnusedLocals`, `noUnusedParameters` and `noUncheckedIndexedAccess`, so ESLint
adds the type-aware rules on top of that — missing `await`, floating promises, `any`
spreading out of an untyped boundary, pointless type assertions — plus the Vue template
rules, which live outside `tsc` entirely. `npm run lint -- --fix` applies what is
auto-fixable; check the result, since `no-unnecessary-type-assertion` can be wrong about an
assertion that is feeding a generic like `Response.json<T>()`.

**There is no formatter**, and therefore no formatting rules: `eslint-plugin-vue` is used at
`flat/essential`, not `flat/recommended`, because most of the difference is "how many
attributes per line". Rules that are turned off are turned off with the reason written next
to them in `eslint.config.js`; keep it that way.

Type information comes from two different tsconfigs, so the admin UI (`src/admin/`, including
`.vue`) is linted with syntax-only rules — its types are checked by `vue-tsc` instead. The
reasoning is in the file's doc comment.

## Tests

Tests run on a real workerd with a real D1 (`@cloudflare/vitest-plugin`), not a mock.

**The test suite must not know about any consumer.** Before lily was extracted, core's own
tests imported fushihara.net's theme — tests meant to prove that core had no `/blog` baked
into it. Nothing under `test/` sees a consumer now, and that is worth keeping.

**E2E lives on the consumer side**, not here. That the public URLs and feeds did not change
is judged by a browser against a real site; a consumer's E2E still passing after swapping
lily in is the evidence that the outward contract held.

## CI and releases

CI runs `typecheck`, then `lint`, then `build:lib`, then `test`. **The emit runs separately from the type
check** because `typecheck` is `--noEmit` and would pass on a state where only the emit is
broken — and the emit is what ships.

**Changes go through pull requests**, and **each pull request that changes what users get
adds a line under `## [Unreleased]` in `CHANGELOG.md`.** That section becomes the release
notes word for word, so write it for the people upgrading, not as a commit log. Label a pull
request `enhancement` when it should make the next release a minor one.

Releases are prepared by [tagpr](https://github.com/Songmu/tagpr) (`.tagpr`,
`.github/workflows/tagpr.yml`). Every push to `main` rebuilds a **release pull request**
that bumps `package.json`, brings `package-lock.json` in line, and turns `## [Unreleased]`
into the version's section (`scripts/tagpr/release-prepare.mjs`). Deciding to release is merging
that pull request — a separate decision from changing the code. Merging it tags the commit,
and tagpr then starts `.github/workflows/publish.yml` on the tag.

`publish.yml` only calls the shared workflow `publish-npm.yml` of kan/tagpr-scripts, with
`npm run typecheck && npm test` as its check. What it does — the three jobs split by
permission, the checks on the tag before `npm ci`, the GitHub Release made from the
`CHANGELOG.md` section, and how to re-run a failed job — is in the "The npm publish
workflow" section of [`scripts/tagpr/README.md`](scripts/tagpr/README.md). The tarball is
still built by `prepack` (`npm run build`) during `npm pack`.

**The workflow stages the version; it does not publish it.** It goes to npm through
Trusted Publishing (OIDC) with `npm stage publish`, so no token sits in the repository
secrets and nothing is public until a maintainer approves it with 2FA: take the stage ID
from the run's summary, look at it with `npm stage view <stage ID>`, then
`npm stage approve <stage ID>`. The GitHub Release is made right after the stage, before
the approval. **Keep the file name `publish.yml`**: npm's Trusted Publisher checks the name
of the calling workflow, not of the shared one.

**`scripts/tagpr/` is a `git subtree` of
[kan/tagpr-scripts](https://github.com/kan/tagpr-scripts)**, shared with wema and
wema-kake. Do not edit it here: change that repository, then
`git subtree pull -S --prefix=scripts/tagpr https://github.com/kan/tagpr-scripts.git main --squash`,
and merge that pull request with a merge commit rather than a squash — `git subtree` finds
the last import from the commits it made. In the same pull request, move the
`uses: kan/tagpr-scripts/.github/workflows/...@<SHA>` lines in `tagpr.yml`,
`tagpr-label.yml` and `publish.yml` (under `.github/workflows/`) to the tagpr-scripts commit
just pulled (the `git-subtree-split` line of the squash commit): those workflows run from
tagpr-scripts, and their copy in `scripts/tagpr/` should match what runs
(`scripts/tagpr/verify-subtree.mjs` in CI checks it).

After a release, Dependabot points the template at what was just published: the
`/template` entry of `.github/dependabot.yml` checks `@kanf/lily` every weekday morning
(Japan time) and opens a pull request that moves both the range and the lock. Merge it once
CI passes. If none arrives, do it by hand with
`cd template && npm install @kanf/lily@<version> --package-lock-only`. This cannot ride in
the release pull request: the version is not on npm yet when it is prepared. **The range
matters on a minor bump**: `^0.3.0` does not accept `0.4.0`, so `npm update` alone would
leave the button's copy a minor behind (Dependabot uses `versioning-strategy: increase` for
this). Only `@kanf/lily` gets version updates there; the template's other dependencies are
ignored for version updates but still get security updates. Add a new template dependency
to that `ignore` list too.

**Two things live outside the repository.** On npmjs.com, the trusted publisher for this
package (`publish.yml`) must allow "npm stage publish" only, not direct publishing, so that
nothing from the workflow is public without an approval. Without "npm stage publish"
allowed, the stage fails with `403 OIDC permission denied`. On
GitHub, *Allow GitHub Actions to create and approve pull requests* must be on, or tagpr
cannot open the release pull request.
