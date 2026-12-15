/**
 * standard.site のレコード（issue #89）。**Bluesky の告知カードに媒体名を出すためのもの。**
 *
 * 媒体名は OGP からではなく、書き手の repo にあるレコードから表示される。
 *
 * - `site.standard.publication`（サイトに 1 件）: サイトの URL・名前・説明
 * - `site.standard.document`（記事に 1 件）: publication の AT-URI と記事のパス・題・日付
 *
 * 投稿の `embed.external.associatedRefs` に document と publication の strongRef を
 * この順で入れると、AppView が投稿を返すときにレコードを読んでカードに重ねる。
 * AppView が確かめるのは **`publication.url` と `document.path` をつないだ URL が
 * `external.uri` と一致すること**だけ（host の大小文字、末尾の `/`、query、fragment は
 * 落としてから比べる）。`.well-known` と `<link rel>` は standard.site を読むほかの
 * サービスのために出す（`routes/discovery.ts` とテーマ）。
 *
 * **レコードを作るのは告知のときだけ。** 公開はやり直せる操作なので、外への書き込みを
 * 混ぜない（`bluesky.ts` の冒頭と同じ理由）。記事を直しても document は更新しない。
 * 投稿は document を cid で固定して指すので、更新しても既存のカードは変わらない。
 *
 * **publication は最新の版が使われる**（AppView は cid を見ない）。サイト名を変えたら
 * 次の告知で `putRecord` し、過去の投稿のカードにもその名前が出る。
 *
 * XRPC はここでは叩かない。session を持つ `bluesky.ts` が `Repo` を渡す。
 */
import type { SiteConfig } from './config.ts';
import type { PostRow } from './db/types.ts';
import { truncateGraphemes } from './graphemes.ts';
import type { Urls } from './paths.ts';
import { plainText } from './summary.ts';

const PUBLICATION = 'site.standard.publication';
export const DOCUMENT = 'site.standard.document';

/** lexicon の `maxGraphemes`。超えたぶんは切る（PDS に断られて告知が素のカードになるより良い）。 */
const MAX_NAME = 500;
const MAX_TITLE = 500;
const MAX_DESCRIPTION = 3000;
const MAX_TAG = 128;

/** `listRecords` の 1 ページ。**次のページは見ない。** publication を 100 件持つ人は想定しない。 */
export const LIST_LIMIT = 100;

/** `com.atproto.repo.strongRef`。投稿の `associatedRefs` に入れる形。 */
export type StrongRef = { readonly uri: string; readonly cid: string };

export type ListedRecord = StrongRef & { readonly value: Record<string, unknown> };

/** 書き手の repo を読み書きする口。`bluesky.ts` が session から作る。 */
export type Repo = {
  list(collection: string): Promise<readonly ListedRecord[]>;
  create(collection: string, record: Record<string, unknown>): Promise<StrongRef>;
  put(collection: string, rkey: string, record: Record<string, unknown>): Promise<StrongRef>;
  remove(collection: string, rkey: string): Promise<void>;
};

export type PublicationInput = {
  /** サイトの絶対 URL。**mount を含み、末尾の `/` は付けない**（lexicon の指示）。 */
  readonly url: string;
  readonly name: string;
  readonly description?: string | null;
  /** 前に作った publication の AT-URI（DB にあれば）。 */
  readonly knownUri: string | null;
};

export type DocumentInput = {
  /**
   * publication の URL から見た記事のパス（先頭は `/`。`urls.postInMount`）。
   * **つなぐと投稿のリンクと同じ URL になる**こと。AppView はこれで投稿とレコードを結ぶ。
   */
  readonly path: string;
  readonly title: string;
  readonly description?: string | null;
  /** UTC ISO 8601。 */
  readonly publishedAt: string;
  /** 公開の後に直していれば、その日時。 */
  readonly updatedAt?: string | null;
  readonly tags: readonly string[];
  /** 本文の平文（`summary.ts` の `plainText`）。読了時間の計算に使われる。 */
  readonly textContent: string;
};

/**
 * publication を用意する。**あれば使い、違っていれば直し、無ければ作る。**
 *
 * DB に AT-URI があってもそのまま信じず、`listRecords` で今の版を読む（cid が要るのと、
 * Bluesky 側で消されていることがあるため）。DB に無くても、同じ URL のものが repo に
 * あればそれを使う。DB を作り直したときに publication が増えていかないようにするため。
 */
export async function syncPublication(repo: Repo, input: PublicationInput): Promise<StrongRef> {
  const records = await repo.list(PUBLICATION);
  const existing =
    records.find((record) => record.uri === input.knownUri) ??
    records.find((record) => record.value['url'] === input.url);

  if (existing === undefined) return await repo.create(PUBLICATION, publicationRecord(input));

  const record = publicationRecord(input, existing.value);
  if (samePublication(existing.value, record)) return { uri: existing.uri, cid: existing.cid };
  return await repo.put(PUBLICATION, rkeyOf(existing.uri), record);
}

/**
 * publication のレコード。**lily が決めない項目（`icon`、`basicTheme` など）は残す。**
 * ほかのツールで足したものを、告知のたびに消さないため。
 */
export function publicationRecord(
  input: Pick<PublicationInput, 'url' | 'name' | 'description'>,
  current: Record<string, unknown> = {},
): Record<string, unknown> {
  const { description: _, ...kept } = current;
  return {
    ...kept,
    $type: PUBLICATION,
    url: input.url,
    name: truncateGraphemes(input.name, MAX_NAME),
    ...optionalDescription(input.description),
  };
}

function samePublication(current: Record<string, unknown>, next: Record<string, unknown>): boolean {
  return ['url', 'name', 'description'].every((key) => current[key] === next[key]);
}

/** document のレコード。作るのは**記事ごとに 1 回**（告知は 1 記事に 1 回だけ）。 */
export function documentRecord(publicationUri: string, input: DocumentInput): Record<string, unknown> {
  const tags = input.tags.map((tag) => truncateGraphemes(tag, MAX_TAG));
  return {
    $type: DOCUMENT,
    site: publicationUri,
    path: input.path,
    title: truncateGraphemes(input.title, MAX_TITLE),
    ...optionalDescription(input.description),
    publishedAt: input.publishedAt,
    ...(input.updatedAt ? { updatedAt: input.updatedAt } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(input.textContent === '' ? {} : { textContent: input.textContent }),
  };
}

/**
 * サイトの設定から publication の入力を作る。URL は mount の root
 * （`urls.mountRoot`。`documentInput` の `path` とつなぐと記事の URL になる）。
 */
export function publicationInput(
  site: Pick<SiteConfig, 'name' | 'description'>,
  urls: Urls,
  knownUri: string | null,
): PublicationInput {
  return {
    url: urls.mountRoot({ absolute: true }),
    name: site.name,
    description: site.description,
    knownUri,
  };
}

/**
 * 記事から document の入力を作る。`description` は一覧・OGP・カードに出るものと同じ
 * （`postDescription()`。呼び出し側がカードのために作ったものを渡す）。
 */
export function documentInput(
  post: Pick<PostRow, 'title' | 'body_md' | 'published_at' | 'updated_at'>,
  canonicalPath: string,
  tags: readonly { readonly name: string }[],
  description: string,
  urls: Urls,
): DocumentInput {
  return {
    path: urls.postInMount(canonicalPath),
    title: post.title,
    description,
    publishedAt: post.published_at ?? post.updated_at,
    // 公開の後に直したときだけ。同じ時刻を入れると、カードに「更新」が並ぶ。
    updatedAt:
      post.published_at !== null && post.updated_at > post.published_at ? post.updated_at : null,
    tags: tags.map((tag) => tag.name),
    textContent: clipBytes(plainText(post.body_md), MAX_TEXT_CONTENT_BYTES),
  };
}

/**
 * 作った document を消す。**投稿が失敗したときだけ**（`bluesky.ts`）。告知済みにならない
 * ので、残すと押し直すたびに同じ記事の document が増える。
 */
export async function discardDocument(repo: Repo, uri: string): Promise<void> {
  await repo.remove(DOCUMENT, rkeyOf(uri));
}

/**
 * `textContent` の上限（UTF-8 のバイト数）。lexicon には上限が無いが、PDS は大きすぎる
 * リクエストを断る。断られると媒体名の無いカードになり、告知は 1 回きりなのでやり直せない。
 * 超えたぶんは落とす（読了時間が短めに出るだけで済む）。
 */
export const MAX_TEXT_CONTENT_BYTES = 64 * 1024;

const encoder = new TextEncoder();

/** UTF-8 で `max` バイトに収まる先頭。**コードポイントの途中では切らない**（`encodeInto`）。 */
function clipBytes(text: string, max: number): string {
  if (text.length * 3 <= max) return text;
  const { read } = encoder.encodeInto(text, new Uint8Array(max));
  return text.slice(0, read);
}

/** 空白だけの説明は書いていないものとして、項目ごと省く。 */
function optionalDescription(text: string | null | undefined): { description?: string } {
  const trimmed = text?.trim();
  return trimmed ? { description: truncateGraphemes(trimmed, MAX_DESCRIPTION) } : {};
}

/** AT-URI の最後の部分（rkey）。 */
function rkeyOf(uri: string): string {
  const rkey = uri.split('/').at(-1);
  if (!rkey) throw new Error(`not a record AT-URI: ${uri}`);
  return rkey;
}
