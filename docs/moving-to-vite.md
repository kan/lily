# Moving a blog to Vite and cf

[lily](../README.md) → Moving a blog to Vite and cf

The template used to be built with wrangler (`wrangler.jsonc`, `lily-assets`,
`npm run deploy:first`). It is now built with Vite and `cf` (`cloudflare.config.ts`,
`vite.config.ts`). **A blog made from the earlier template does not have to move**: lily
still ships `lily-assets` and the `migrations/` directory, and `npm run deploy` still applies
the migrations and then deploys.

To move anyway, go in this order. Each step leaves something you can deploy, and the data
stays where it is: the D1 database, the R2 bucket and the secrets are the ones the Worker
already has.

1. **Update lily first, with the setup you have.** Raise `@kanf/lily` to 0.10.0 or later and
   deploy as usual. From 0.10.0 lily applies its own migrations and records them in
   `d1_migrations`, the table `wrangler d1 migrations apply` has been writing to, so it finds
   them all applied. Moving the setup and moving the version are then two separate changes.
   - If your `wrangler.jsonc` sets `migrations_table`, stop here and read "Use wrangler's
     default migrations table" in [Adding lily to a Worker](./existing-worker.md).
2. **Install the tools and convert the config.**

   ```bash
   npm install -D cf @cloudflare/vite-plugin vite
   npx cf migrate --force
   ```

   With `@cloudflare/vite-plugin` installed, `cf migrate` writes `cloudflare.config.ts` and a
   Vite config (`vite.config.mts`).
3. **Fix `cloudflare.config.ts`.** Compare it with the template's
   [`cloudflare.config.ts`](../template/cloudflare.config.ts).
   - Delete the `throw new Error(...)` at the top and the TODO comments. The TODO is about
     `migrations_dir`; there is nothing to write in its place, because lily applies the
     migrations.
   - **Keep the Worker's name, the D1 name and the R2 bucket names as they are.** They point
     at your data. (The template leaves the names out so that a new blog gets its own; yours
     already has them.)
   - Add `ADMIN_PASSWORD: bindings.secret()` to `env`, and the Bluesky pair for development
     only, as the template does. The secrets themselves stay on the Worker: a deploy keeps
     them.
   - `cf migrate` converts the backup bucket (`BACKUP`), the cron trigger and `IMAGES` if you
     had them.
4. **Replace `vite.config.mts` with the template's
   [`vite.config.ts`](../template/vite.config.ts).** It runs `lilyAssets()`, which takes over
   from `lily-assets`. The dev server does not serve `.dev.vars`: `@cloudflare/vite-plugin`
   keeps it out on its own.
5. **Bring the rest in line with the template**, then delete `wrangler.jsonc`, `dist/` and
   `worker-configuration.d.ts`, and `npm uninstall wrangler`.
   - `package.json`: the `scripts` (`dev`, `build`, `deploy`, `typecheck`). `deploy:first`,
     `db:migrate` and `db:migrate:local` go.
   - `tsconfig.json`: `types` and `include`.
   - `.gitignore`: `.cloudflare/` and the `.dev.vars` lines.
6. **Check it.** `npm run typecheck`, then `npm run dev` (port 5173 now, not 8787), then
   `npx cf deploy --dry-run`. The bindings it lists should be the ones you had.
7. **Deploy** with `npm run deploy`, and check that the posts and the images are still there
   and that you can log in to `/admin/`. To go back, deploy the commit before the move
   (`npm ci && npm run deploy`).

**The local data does not come along.** The dev server keeps it in `.cloudflare/state`
instead of `.wrangler/state`, so `npm run dev` starts with an empty database (lily creates the
tables on the first request). If you want local posts back, export them from the admin UI
before you move and import the archive afterwards.

**If the blog deploys from a Git repository** (the Deploy to Cloudflare button sets this up),
the build and deploy commands are in the Worker's *Settings → Builds*, and they were set for
the wrangler setup. A Vite and cf project is built with `npx cf build` and deployed with
`npx cf deploy --prebuilt`, which is what the button sets up for one.
