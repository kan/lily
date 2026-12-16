# Adding lily to a Worker you already have

[lily](../README.md) → Adding lily to a Worker you already have

`init` writes a new project. To put lily inside an existing one instead:

```bash
npm install @kanf/lily
```

```jsonc
// wrangler.jsonc
{
  // lily owns the schema. **Do not copy the migrations** — point at the directory.
  // No resource IDs: `wrangler deploy` creates what the bindings name.
  "d1_databases": [{
    "binding": "DB", "database_name": "my-blog",
    "migrations_dir": "./node_modules/@kanf/lily/migrations"
  }],
  "r2_buckets": [{ "binding": "MEDIA", "bucket_name": "my-blog-media" }],
  // Where the admin UI and your static assets are served from.
  "assets": { "binding": "ASSETS", "directory": "./dist", "run_worker_first": true }
}
```

The admin UI is **shipped prebuilt**, so there is no Vue toolchain on your side. Merging it
with your own static files is one command, which comes with the package:

```jsonc
// package.json — puts public/ and lily's admin UI into dist/
"build": "lily-assets dist public"
```

With Vite (`@cloudflare/vite-plugin`), which does not read `assets.directory`, use the
plugin that comes with the package instead of `lily-assets`. It does the same merge into a
directory of its own (`node_modules/.lily/public`) and makes that Vite's `publicDir`, so it
runs in `vite dev`, `vite build` and `cf build` alike. **Do not set `publicDir` yourself**
(the plugin refuses to start); pass your directories to the plugin.

```ts
// vite.config.ts
import { cloudflare } from '@cloudflare/vite-plugin';
import { lilyAssets } from '@kanf/lily/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // `public` is the default; give several to layer them, later ones winning.
  plugins: [lilyAssets({ public: ['public'] }), cloudflare()],
});
```

**Running `lily-assets` from your `build` script is not enough with `cf`**: the Deploy to
Cloudflare button and Workers Builds run `cf build`, not `npm run build`, and the admin UI
would not be deployed.

`lily-assets` and the plugin live in lily because lily is what knows where its admin build
is, whether that build is complete, and whether it is stale — copy that logic into every
consumer and it goes out of date the day lily changes shape.

Then `createLily(...)` as above, export the app from your Worker, and set the password:

```bash
npx wrangler secret put ADMIN_PASSWORD
```

**lily applies its own migrations** on the first request each Worker isolate serves, so a
setup that cannot run `wrangler d1 migrations apply` (no `migrations_dir`, no database ID in
the config) still gets the schema. It records them in `d1_migrations`, as wrangler does, so
applying them yourself before deploying still works and is still the safer order: the
migrations are written to be applied before the code that needs them.

**Use wrangler's default migrations table.** lily reads its history from `d1_migrations`
only. If your config sets `migrations_table`, lily finds none of its migrations recorded,
tries `0001_init.sql` again, and logs `lily: failed to apply D1 migrations` every 30
seconds. Requests are still served, but only the migrations you apply yourself reach the
database. Moving to the default table means copying its rows into `d1_migrations` before
removing the setting; removing it alone makes wrangler apply everything again too.

```bash
npx wrangler d1 migrations apply DB --remote
```

