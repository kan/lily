import type { Plugin } from 'vite';

export type LilyAssetsOptions = {
  /**
   * 配る静的ファイルのディレクトリ。渡した順に重ね、同じ名前は後のものが勝つ。
   * 既定は `'public'`。無いディレクトリは飛ばす。
   */
  readonly public?: string | readonly string[];
  /**
   * 合わせた先（Vite の `publicDir` になる）。root からの相対パスで、root の中に限る。
   * 既定は `'node_modules/.lily/public'`。**毎回消してから作る**ので、手で置いたものは残らない。
   */
  readonly outDir?: string;
};

/**
 * 利用側の静的ファイルと lily の管理画面を合わせて、Vite の `publicDir` にする。
 * `publicDir` を自分で設定しないこと（設定してあると、起動時にエラーにする）。
 */
export declare function lilyAssets(options?: LilyAssetsOptions): Plugin;
