/**
 * テーマが実装する型。**core は配信するページの HTML を 1 バイトも持たない。**
 * （例外はログイン画面 1 枚。`core/auth/login-page.ts` に理由がある。）
 *
 * レイアウト・CSS・文言・パンくず・OGP はすべてテーマ側の持ち物で、core が
 * 渡すのはページに出すデータだけ。lily を切り出したときに、このインターフェース
 * だけを満たせば別の見た目に差し替えられる。
 */
import type { SiteConfig } from './config.ts';
import type { Urls } from './paths.ts';

export type TagView = {
  readonly name: string;
  readonly slug: string;
  readonly url: string;
};

export type PostSummaryView = {
  readonly title: string;
  readonly description: string | null;
  /** 公開日。下書きは null。 */
  readonly publishedAt: Date | null;
  readonly updatedAt: Date;
  /** canonical path から組んだ URL。 */
  readonly url: string;
  readonly tags: readonly TagView[];
  readonly isDraft: boolean;
};

/**
 * OGP に出す絵。**完成した絶対 URL**をテーマに渡す（media の URL の組み方を
 * テーマに知らせない。`adminUrl` と同じ理由）。
 */
export type ImageView = {
  readonly url: string;
  /** 分かっていれば実寸。ヘッダから読めなかった添付は null。 */
  readonly width: number | null;
  readonly height: number | null;
};

/** 記事ページ。`html` は placeholder を解決済みの、そのまま出せる HTML。 */
export type PostView = PostSummaryView & {
  readonly html: string;
  /**
   * この記事の代表画像。**選ばれていなければ null** で、そのときテーマは
   * サイト共通の絵を出す（どれを共通にするかはテーマの持ち物）。
   */
  readonly image: ImageView | null;
  /**
   * 管理画面でこの記事を開く URL。**組むのは core**（`urls.adminPost()`）で、
   * テーマは出すかどうかだけを決める。
   *
   * identity ではなく完成した URL を渡すのは、テーマに「管理画面のハッシュの形」を
   * 知らせないため。別のテーマに差し替えても、同じ機能をそのまま作れる。
   */
  readonly adminUrl: string;
};

export type PageContext = {
  readonly site: SiteConfig;
  readonly urls: Urls;
  /**
   * このページの正規 URL (絶対)。**404 とプレビューのように、それ自身の URL を
   * 持たない / 持たせたくないページは null。** テーマはそのとき canonical と
   * `og:url` を出さず、`noindex` を出す。
   */
  readonly canonicalUrl: string | null;
  /**
   * このページの JSON-LD（schema.org）。**`<script type="application/ld+json">` の中に
   * そのまま置ける文字列**（`<` などは core がエスケープ済みなので、テーマはエスケープ
   * し直さずに出す）。記事は `BlogPosting`、トップは `Blog`、タグは `CollectionPage`。
   *
   * 404 とプレビューは null。出すかどうか、`<head>` のどこに置くかはテーマが決める。
   *
   * **省略できる形にしてある。** 後から足した項目なので、利用側が `PageContext` を
   * 手で組んでいる（テストで `theme.notFound({ site, urls, canonicalUrl })` を呼ぶなど）と、
   * 必須にした途端にコンパイルが通らなくなる。
   */
  readonly jsonLd?: string | null;
  /**
   * WebMCP の登録（`core/agent/webmcp.ts`）。**`<script>` の中にそのまま置ける JS**
   * （埋めた値は core がエスケープ済み）。ブラウザが WebMCP を持たなければ何もしない。
   *
   * 404 とプレビューは null。`jsonLd` と同じく、置くかどうかと場所はテーマが決め、
   * 後から足した項目なので省略できる。
   */
  readonly webMcp?: string | null;
  /**
   * この記事の `site.standard.document` の AT-URI（告知のときに作る。`core/standard-site.ts`）。
   * テーマは `<link rel="site.standard.document" href="...">` を `<head>` に出す。
   * standard.site を読むサービスが、記事とレコードの結びつきを確かめるのに使う。
   *
   * 告知していない記事と、記事以外のページは null。後から足した項目なので省略できる。
   */
  readonly standardDocument?: string | null;
};

/**
 * ページを組むのは非同期でよい。テンプレートエンジンによっては (hono/html も)
 * 値に Promise が混ざると Promise を返すので、同期に固定すると呼び出し側で
 * 静かに `[object Promise]` を出す事故が起きうる。
 */
/**
 * 一覧のページ送り。**1 ページ目でも渡す**（総ページ数が 1 なら出さないのは
 * テーマの判断）。
 */
export type Pagination = {
  readonly page: number;
  readonly totalPages: number;
  /** 前後のページ。無ければ null。 */
  readonly prevUrl: string | null;
  readonly nextUrl: string | null;
};

export interface Theme {
  /** 配信する 1 本のスタイルシート。 */
  readonly stylesheet: string;
  index(
    context: PageContext,
    posts: readonly PostSummaryView[],
    pagination: Pagination,
  ): Promise<string>;
  post(context: PageContext, post: PostView): Promise<string>;
  tag(
    context: PageContext,
    tag: TagView,
    posts: readonly PostSummaryView[],
    pagination: Pagination,
  ): Promise<string>;
  notFound(context: PageContext): Promise<string>;
}
