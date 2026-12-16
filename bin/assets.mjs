/**
 * 配信する静的アセットを 1 つのディレクトリに合わせる処理。**コマンドではない。**
 * `lily-assets`（`bin/lily-assets.mjs`）と Vite のプラグイン（`vite/index.mjs`）が使う。
 *
 * 静的アセットのディレクトリはプロジェクトに 1 つしか持てないので、
 * **利用側の静的ファイルと lily が同梱する管理画面をここで合流させる。**
 *
 * **これを lily が配るのは、場所を知っているのが lily だからである。** 管理画面の
 * ビルド成果物は `dist/admin`、ビルドできているかの判定は `index.html` の有無、
 * ローカルの木へ向けているときの鮮度は `scripts/check-fresh.mjs` —— どれも
 * lily の都合で、利用側に写させると lily が形を変えた日にそちらが黙って古くなる。
 *
 * **管理画面はビルドしない。** lily がパッケージに `dist/admin` を入れて配るので、
 * 利用側に Vue のツールチェインは要らない。
 *
 * 失敗は `Error` で投げる（理由は 1 行で読める文にする）。プロセスを止めるか、Vite の
 * エラーにするかは呼ぶ側が決める。
 */
import { cp, mkdir, rm, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { message, packageRoot } from './util.mjs';

const lily = packageRoot(import.meta.url);

/**
 * `sources` を渡された順に重ね、最後に lily の管理画面を `admin/` に置いて `out` に書く。
 * 相対パスは `root` から解く。`out` は前回の分を消してから作る。
 *
 * `check: false` は管理画面の検査を飛ばす。`vite dev` の合わせ直し用で、検査の対象
 * （lily の `dist/admin` と `dist/lib`）は起動時に見たものから変わらない。ローカルの木では
 * 検査が lily の `src/` を全部たどるので、保存のたびに回さない。
 *
 * @param {{ root: string, out: string, sources: readonly string[], log: (line: string) => void, check?: boolean }} options
 * @returns {Promise<string>} 書いたディレクトリの絶対パス
 */
export async function mergeAssets({ root, out, sources, log, check = true }) {
  const outDir = resolve(root, out);
  // **消す前に場所を確かめる。** 下でディレクトリごと消すので、作業ディレクトリの
  // 外や作業ディレクトリそのものを渡されたら止める（`lily-assets .` の打ち間違い）。
  if (outDir === resolve(root) || !contains(root, outDir)) {
    throw new Error(`the output directory is not inside the working directory: ${outDir}`);
  }
  // **出力先とコピー元が重なったら止める。** 出力先を先に消すので、Vite の既定の
  // `publicDir`（`public`）に合わせて `lily-assets public public` と打つと、コピー元の
  // `public/` が消えたうえで「no public directory, skipped」で成功してしまう。
  // 片方がもう片方の中にあるときも、消すかコピーが自分自身へ入る
  const froms = sources.map((source) => resolve(root, source));
  for (const from of froms) {
    if (contains(from, outDir) || contains(outDir, from)) {
      throw new Error(
        `the output directory ${outDir} overlaps the source ${from}; use a separate directory`,
      );
    }
  }

  if (check) await checkAdmin();

  // 前回の成果物を捨ててから作る。**上書きだけだと古いものが残る** —— 管理画面の
  // アセットはファイル名にハッシュが入るので、lily を上げるたびに使われない
  // バンドルが積もり、そのままデプロイで上がっていく。
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  for (const [index, from] of froms.entries()) {
    if (!(await isDirectory(from))) {
      // **止めない。** 配る静的ファイルを 1 つも持たない deployment は普通にある
      // （lily は絵を 1 枚も持たないので、何を配るかは利用側が決める）。
      log(`no ${sources[index]} directory, skipped`);
      continue;
    }
    // **渡された順に重ねる。** 同じ名前があれば後のものが勝つ。
    await cp(from, outDir, { recursive: true });
  }

  await cp(join(lily, 'dist', 'admin'), join(outDir, 'admin'), { recursive: true });
  return outDir;
}

/**
 * 管理画面が配れる状態か。**素通しさせない。**
 *
 * ここを通らないと、失敗するのは後ろ（bundle か `<mount>/admin/`）で、どちらも
 * 原因が読めない形で出る。
 */
async function checkAdmin() {
  // **`index.html` まで見る。** ディレクトリの有無だけだと、中断した vite build や
  // 古い成果物が残っているときに通ってしまい、空の管理画面がそのまま配られる。
  const entry = join(lily, 'dist', 'admin', 'index.html');
  if (!(await exists(entry))) {
    throw new Error(
      `the admin UI build is missing (${entry}). If @kanf/lily points at a local tree ` +
        '(file: or npm link), run `npm install && npm run build` there first. ' +
        'If it comes from npm as usual, run `npm ci` again.',
    );
  }

  // **`dist/lib` が `src/` より古くないこと。** 判定は lily の中にある
  // （何がどこに出るかはビルド設定が決めることで、写すと古くなる）。
  // `scripts/` はパッケージに入らないので、これがあるのはローカルの木へ
  // 向けているあいだだけ。npm から入れた木には比べる相手の `src/` も無い。
  const checker = join(lily, 'scripts', 'check-fresh.mjs');
  if (!(await exists(checker))) return;
  let reason;
  try {
    const { staleReason } = await import(pathToFileURL(checker).href);
    reason = await staleReason();
  } catch (error) {
    // **素のスタックトレースを出さない。** この検査は lily 側の都合で落ちることが
    // あり（知らない拡張子を `src/` に足した等）、そのとき利用側に読めるのは
    // 「lily のビルドを確かめられなかった」まで。
    throw new Error(`could not check whether dist/lib is up to date (${message(error)})`, {
      cause: error,
    });
  }
  // 理由は lily 側が日本語で組む（これが出るのは lily の木を触っている人だけ）。
  if (reason !== null) throw new Error(`${reason}。あちらで \`npm run build:lib\` を回すこと。`);
}

async function statOrNull(path) {
  try {
    return await stat(path);
  } catch {
    return null;
  }
}

async function exists(path) {
  return (await statOrNull(path)) !== null;
}

/** `child` が `parent` そのものか、その中にあるか。どちらも絶対パス。 */
export function contains(parent, child) {
  const path = relative(parent, child);
  return path === '' || !(path.startsWith('..') || isAbsolute(path));
}

async function isDirectory(path) {
  return (await statOrNull(path))?.isDirectory() ?? false;
}
