/**
 * Vite のプラグイン。**利用側の `public/` と lily の管理画面を合わせて、Vite の
 * `publicDir` にする**（issue #95）。
 *
 * ```ts
 * // vite.config.ts
 * import { cloudflare } from '@cloudflare/vite-plugin';
 * import { lilyAssets } from '@kanf/lily/vite';
 * export default defineConfig({ plugins: [lilyAssets(), cloudflare()] });
 * ```
 *
 * **`package.json` の `build` で `lily-assets` を回す形にしない理由。** cf の構成の
 * Deploy to Cloudflare のボタンは `npx cf build` と `npx cf deploy --prebuilt` を直接
 * 実行し、`build` を呼ばない。Vite の設定の中で合わせれば、`vite dev`、`vite build`、
 * `cf build`（ボタンと Workers Builds）のどれでも走る。
 *
 * **`publicDir` を直接 `node_modules/@kanf/lily/dist/admin` へ向けない理由。** 利用側の
 * `public/`（favicon や OGP の画像）も同じ静的アセットのディレクトリから配る必要があり、
 * Vite の `publicDir` は 1 つしか持てない。
 *
 * - 合わせた先は `node_modules/.lily/public`（`outDir` で変えられる）。`.gitignore` に
 *   書かなくても git に入らず、毎回作り直すので古いものが残らない
 * - `vite dev` の間は、`public/` の変更を見て合わせ直す（ファイルが増減したときは、
 *   開発サーバを起動し直す）
 * - 合わせる処理は `lily-assets` と同じもの（`bin/assets.mjs`）
 *
 * **素の `.mjs` で配る。** `vite.config.ts` は Node で読まれるので、Workers 向けの
 * `dist/lib` には置けない（`bin/` と同じ）。
 */
import { resolve } from 'node:path';
import { contains, mergeAssets } from '../bin/assets.mjs';
import { message } from '../bin/util.mjs';

const NAME = 'lily-assets';

/** @param {import('./index.d.ts').LilyAssetsOptions} [options] */
export function lilyAssets(options = {}) {
  const sources = [options.public ?? 'public'].flat();
  const out = options.outDir ?? 'node_modules/.lily/public';
  /** @type {string} */
  let root;

  /** @param {(line: string) => void} log @param {boolean} check */
  async function merge(log, check) {
    try {
      return await mergeAssets({ root, out, sources, log, check });
    } catch (error) {
      throw new Error(`${NAME}: ${message(error)}`, { cause: error });
    }
  }

  return {
    name: NAME,

    async config(config) {
      // **利用側の `publicDir` と取り合わない。** 黙って上書きすると、利用側が指した
      // ディレクトリが配られない理由が読めない
      if (config.publicDir !== undefined) {
        throw new Error(
          `${NAME}: publicDir is set to ${JSON.stringify(config.publicDir)}. ` +
            'lilyAssets() sets it; pass your static directories as lilyAssets({ public: [...] }) instead.',
        );
      }
      root = resolve(config.root ?? process.cwd());
      const publicDir = await merge((line) => console.info(`${NAME}: ${line}`), true);
      return { publicDir };
    },

    configureServer(server) {
      // Vite は root の下を既に見ている（`public/` は root の下）。root の外を渡されたときの
      // ために足しておく
      const dirs = sources.map((source) => resolve(root, source));
      server.watcher.add(dirs);

      /** @type {ReturnType<typeof setTimeout> | undefined} */
      let timer;
      let added = false;
      /** @param {string} event @param {string} file */
      const onChange = (event, file) => {
        if (!dirs.some((dir) => contains(dir, resolve(file)))) return;
        if (event !== 'change') added = true;
        // まとめて保存されたときに、1 回で合わせ直す
        clearTimeout(timer);
        timer = setTimeout(() => {
          const restart = added;
          added = false;
          // **ファイルが増えたか減ったときは、開発サーバを起動し直す。** Vite は配る
          // ファイルの一覧（`publicFiles`）を起動時に作り、その後は watcher の知らせで
          // 足し引きする。watcher は `node_modules` を必ず外すので、合わせた先に足した
          // ファイルは一覧に入らず、配られない。起動し直すと `config` が合わせ直す
          const work = restart ? server.restart() : merge(() => {}, false);
          // **開発サーバは止めない。** 合わせ直しに失敗しても、直して保存すれば次で通る。
          // 中身だけの変更では、管理画面の検査は起動時に済んでいるので飛ばす
          work.catch((error) => server.config.logger.error(message(error)));
        }, 100);
      };
      for (const event of ['add', 'addDir', 'change', 'unlink', 'unlinkDir']) {
        server.watcher.on(event, (file) => onChange(event, file));
      }
    },
  };
}
