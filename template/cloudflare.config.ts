/**
 * The Worker's configuration, read by `cf` and by Vite's `@cloudflare/vite-plugin`.
 *
 * `mode` is `development` under `npm run dev` (vite) and `production` for `npm run build`,
 * `npm run deploy` (`cf deploy`) and the Deploy to Cloudflare button.
 *
 * **lily applies its own D1 migrations.** The Worker applies whatever is missing on the
 * first request after an update, so there is no migration step to run.
 */
import { bindings, defineConfig } from 'cf/config';

export default defineConfig(({ mode }) => ({
  worker: {
    // The name this Worker is deployed under. **Change it.** It is also the host name on
    // workers.dev. The Deploy to Cloudflare button uses the name you give it on its
    // setup screen instead, and keeps using that one on every later push.
    name: 'my-blog',
    compatibilityDate: '2026-09-01',
    entrypoint: './src/index.ts',

    // Where the admin UI and anything in `public/` are served from. `lilyAssets()` in
    // `vite.config.ts` merges both into Vite's `publicDir`.
    //
    // **Keep `runWorkerFirst`.** Without it `/` resolves as a static asset and neither
    // the index nor a post ever reaches the Worker.
    assets: { runWorkerFirst: true },

    // **Keep the binding names (`DB` / `MEDIA` / `ASSETS`).** They are the only thing
    // the code knows.
    //
    // **D1 and R2 carry neither a name nor an ID.** The first deploy (`cf deploy`, or the
    // button) creates `<Worker name>-db` and `<Worker name>-media` and binds them; later
    // deploys use the ones bound to this Worker. **Do not add a name**: given one, cf
    // binds whatever of that name the account already has, so a second blog made from
    // this template would share the first one's posts and images.
    env: {
      // Posts, tags, URLs. **lily owns the schema** and applies it itself.
      DB: bindings.d1(),
      // The originals of every attachment. **Images go here and lily builds the
      // delivery URLs**, which do not depend on how they are stored.
      MEDIA: bindings.r2(),
      ASSETS: bindings.assets(),

      // The admin password (see `.dev.vars.example`). **A deploy refuses to create the
      // Worker without it**: the button asks for it, and from your machine the first
      // deploy takes it from a file (`npm run deploy -- --secrets-file .dev.vars`).
      ADMIN_PASSWORD: bindings.secret(),

      // Announcing posts on Bluesky is optional, so these two are declared **only for
      // `npm run dev`**, which reads them from `.dev.vars`. A declared secret is one every
      // deploy requires. In production, set them with `npx cf workers secrets update`;
      // deploys keep secrets that are not declared here.
      ...(mode === 'development'
        ? { BLUESKY_IDENTIFIER: bindings.secret(), BLUESKY_APP_PASSWORD: bindings.secret() }
        : {}),

      // -----------------------------------------------------------------------------
      // Everything below is optional. **Posting, serving, attachments and the portable
      // export all work without it.**
      //
      // Daily backups (see "Backups" in the README). A separate bucket, because putting
      // the copies beside the attachments means one mistaken deletion or lifecycle rule
      // takes both:
      //   BACKUP: bindings.r2(),
      //   and `triggers: [triggers.scheduled({ schedule: '30 18 * * *' })]` beside `env`
      //   (import `triggers` from 'cf/config').
      //
      // Image optimisation through Cloudflare Images. **lily assumes it is absent**, so
      // this is a layer that makes delivery better once it is there. To enable it, add the
      // binding below and `media: { images: true }` to `src/config.ts`:
      //   IMAGES: bindings.images(),
      // -----------------------------------------------------------------------------
    },
  },
}));
