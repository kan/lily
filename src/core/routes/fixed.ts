/**
 * ルーティング定義。**core が持つ route の名前はここを正にする。**
 *
 * 手で並べると route を足したときに更新を忘れる。ルータはこの定義から
 * マウントし、`core/paths.ts` はここからセグメント名を読んで URL を組み、
 * 記事のパス (canonical / alias) はここに載っているものを第 1 セグメントに
 * 使えない。3 者が同じ 1 箇所を見るので、片方だけ直して
 * 「URL は生成できるが予約されていない」が黙って成立することがない。
 *
 * **予約語のもう半分は deployment が持つ** (`PathsConfig.assets`)。両方を
 * 合わせて予約するのは `createPaths()` の仕事で、ここには入れない。
 *
 * mountPath が '/' でも '/blog' でも、判定は mount root 相対で同じ。
 */
export const ROUTE = {
  admin: 'admin',
  api: 'api',
  media: 'media',
  preview: 'preview',
  tags: 'tags',
  // 一覧の 2 ページ目以降 (`/page/2/`)。1 ページ目は付けない。
  page: 'page',
  styles: 'styles.css',
  rss: 'rss.xml',
  atom: 'atom.xml',
  sitemap: 'sitemap-index.xml',
  // 現行の URL をそのまま維持する。Astro の @astrojs/sitemap が index と
  // 中身を 2 ファイルに分けて出していたので、こちらも同じ 2 本を配る。
  sitemapUrls: 'sitemap-0.xml',
  postsJson: 'posts.json',
  // 公開記事の全文検索 (`?q=`)。AI エージェントが記事を探す口 (issue #65)。
  search: 'search.json',
  // MCP サーバ（Streamable HTTP）。公開記事を読む道具だけを出す (issue #65)。
  mcp: 'mcp',
  // 発見のための文書（API Catalog など。`WELL_KNOWN`）。root mount ならそのまま
  // サイトの `/.well-known/` になる。
  wellKnown: '.well-known',
  notFound: '404',
} as const;

/**
 * `<mount>/.well-known/` の下に置く文書。**`.well-known` が予約語なので、ここは
 * 記事のパスとぶつからない**（1 つずつ予約語に足さない）。
 */
export const WELL_KNOWN = {
  // RFC 9727。検索・一覧・MCP の在りか。
  apiCatalog: 'api-catalog',
  // MCP Server Card の提案（SEP-2127）の、ドメイン単位の索引。
  aiCatalog: 'ai-catalog.json',
  // standard.site の publication の AT-URI（issue #89）。告知するまでは 404。
  standardPublication: 'site.standard.publication',
} as const;

/** MCP サーバの URL の下に置く Server Card（SEP-2127 が `<MCP の URL>/server-card` と決めている）。 */
export const MCP_SERVER_CARD = 'server-card';

export const FIXED_ROUTES: readonly string[] = Object.values(ROUTE);

/**
 * 認証アダプタが受け持つ口。**`<mount>/admin/` の下**にあるので、記事のパスとは
 * ぶつからない（`admin` が既に予約語）。
 *
 * 名前を core が決めるのは、ここへ来た要求を認証の手前でアダプタへ渡すのが
 * core の仕事だから（`routes/require-auth.ts` の `authEndpoints`）。アダプタが
 * 自分でパスを決めると、core はそこへ要求を届けられない。
 */
export const AUTH_ROUTE = {
  login: 'login',
  logout: 'logout',
} as const;
