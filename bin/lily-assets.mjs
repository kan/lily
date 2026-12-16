#!/usr/bin/env node
/**
 * 配信する静的アセットを 1 つのディレクトリにまとめる。
 *
 *   lily-assets <出力先> [コピー元...]
 *   lily-assets dist public
 *
 * **wrangler の構成のためのコマンド。** 出力先は `wrangler.jsonc` の `assets.directory`
 * にする。Vite（`@cloudflare/vite-plugin`）の構成では、これを `build` で回さずに
 * プラグイン（`@kanf/lily/vite` の `lilyAssets()`）を使う。cf の構成の Deploy to
 * Cloudflare のボタンは `package.json` の `build` を呼ばないので、`build` で回すと
 * ボタンの経路で管理画面が配られない（issue #95）。
 *
 * 合わせる処理そのものは `assets.mjs`（プラグインと共有）。
 */
import { mergeAssets } from './assets.mjs';
import { failWith, message, packageRoot } from './util.mjs';

const fail = failWith('lily-assets');

const [out, ...sources] = process.argv.slice(2);
if (out === undefined) fail('usage: lily-assets <out-dir> [source-dir...]');

let outDir;
try {
  outDir = await mergeAssets({
    root: process.cwd(),
    out,
    sources,
    log: (line) => console.info(`lily-assets: ${line}`),
  });
} catch (error) {
  fail(message(error));
}

console.info(`lily-assets: wrote ${outDir} (lily: ${packageRoot(import.meta.url)})`);
