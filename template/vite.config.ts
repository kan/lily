/**
 * Builds the Worker with Vite and runs it in the dev server (`@cloudflare/vite-plugin`).
 * The Worker's own settings are in `cloudflare.config.ts`. The build lands in
 * `.cloudflare/output`, which `cf deploy` uploads as is.
 *
 * `.dev.vars` is never served by the dev server: `@cloudflare/vite-plugin` adds it (and
 * `.cloudflare/`) to Vite's `server.fs.deny`, on top of Vite's own list.
 */
import { cloudflare } from '@cloudflare/vite-plugin';
import { lilyAssets } from '@kanf/lily/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // `lilyAssets()` merges `public/` and lily's prebuilt admin UI and makes the result
  // Vite's `publicDir`, in `npm run dev` and in every build (including the button's
  // `cf build`). **Do not set `publicDir` yourself**; put your files in `public/`.
  plugins: [lilyAssets(), cloudflare()],
});
