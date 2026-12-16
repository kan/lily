/**
 * Builds the Worker with Vite and runs it in the dev server (`@cloudflare/vite-plugin`).
 * The Worker's own settings are in `cloudflare.config.ts`. The build lands in
 * `.cloudflare/output`, which `cf deploy` uploads as is.
 */
import { cloudflare } from '@cloudflare/vite-plugin';
import { lilyAssets } from '@kanf/lily/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // `lilyAssets()` merges `public/` and lily's prebuilt admin UI and makes the result
  // Vite's `publicDir`, in `npm run dev` and in every build (including the button's
  // `cf build`). **Do not set `publicDir` yourself**; put your files in `public/`.
  plugins: [lilyAssets(), cloudflare()],
  server: {
    fs: {
      // **Do not serve `.dev.vars`.** Vite's root is this directory, so without this the
      // dev server answers `GET /.dev.vars` with your secrets. Setting `deny` replaces
      // Vite's defaults (`.env` files, certificates, `.git`), so they are listed again.
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '.dev.vars', '.dev.vars.*'],
    },
  },
});
