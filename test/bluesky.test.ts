import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  announce,
  BlueskyError,
  blueskyPostUrl,
  composePost,
  MAX_THUMB_BYTES,
  type BlueskyCredentials,
} from '../src/core/bluesky.ts';
import {
  AT_URI,
  DOCUMENT_CID,
  DOCUMENT_URI,
  PUBLICATION_CID,
  PUBLICATION_URI,
  sentRecord,
  sentRecords,
  stubBluesky,
  xrpcCalls,
  xrpcHeader,
} from './fixtures/bluesky.ts';

/**
 * Bluesky の告知。**上流は必ずスタブで止める**（`fixtures/bluesky.ts`）。
 *
 * 本物に投げると CI が回るたびにタイムラインへ流れるうえ、資格情報も要る。
 * 見たいのは「どの順で何を送るか」なので、fetch を差し替えれば足りる。
 */

const CREDENTIALS: BlueskyCredentials = { identifier: 'someone.example', appPassword: 'app-pw' };

const URL_OF_POST = 'https://fushihara.net/blog/start-blog/';

beforeEach(() => stubBluesky());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('投げる順序', () => {
  it('session → blob → record の順で、JWT は後の 2 本に載る', async () => {
    const result = await announce(CREDENTIALS, {
      url: URL_OF_POST,
      title: 'はじめての記事',
      description: 'ためしに書いた',
      thumb: { bytes: new Uint8Array([1, 2, 3]).buffer, mime: 'image/png' },
    });

    const calls = xrpcCalls();
    expect(calls.map((c) => c.url)).toEqual([
      'https://bsky.social/xrpc/com.atproto.server.createSession',
      'https://bsky.social/xrpc/com.atproto.repo.uploadBlob',
      'https://bsky.social/xrpc/com.atproto.repo.createRecord',
    ]);
    // **createSession に Authorization は付けない**（まだ何も持っていない）。
    expect(xrpcHeader(calls[0]!, 'Authorization')).toBeUndefined();
    expect(xrpcHeader(calls[1]!, 'Authorization')).toBe('Bearer jwt-1');
    expect(xrpcHeader(calls[1]!, 'Content-Type')).toBe('image/png');
    expect(xrpcHeader(calls[2]!, 'Authorization')).toBe('Bearer jwt-1');

    expect(result).toEqual({
      uri: AT_URI,
      cid: 'bafycid',
      // standard.site を渡していなければ、レコードを読みも作りもしない（上の 3 本だけ）。
      standardSite: { publicationUri: null, documentUri: null },
    });
  });

  it('App Password を送るのは session だけ', async () => {
    await announce(CREDENTIALS, { url: URL_OF_POST, title: 'x', description: '' });
    const calls = xrpcCalls();
    expect(JSON.parse(calls[0]!.body)).toEqual({
      identifier: 'someone.example',
      password: 'app-pw',
    });
    for (const call of calls.slice(1)) expect(call.body).not.toContain('app-pw');
  });

  it('自前の PDS を指定できる', async () => {
    // 末尾スラッシュを書かれても `//xrpc` にしない。
    await announce(
      { ...CREDENTIALS, service: 'https://pds.example.com/' },
      { url: URL_OF_POST, title: 'x', description: '' },
    );
    expect(xrpcCalls()[0]!.url).toBe(
      'https://pds.example.com/xrpc/com.atproto.server.createSession',
    );
  });
});

describe('投稿の中身', () => {
  it('リンクカードを自分で組む（API 投稿には OGP 取得が走らない）', async () => {
    await announce(CREDENTIALS, {
      url: URL_OF_POST,
      title: 'はじめての記事',
      description: 'ためしに書いた',
      langs: ['ja'],
      thumb: { bytes: new Uint8Array([1, 2, 3]).buffer, mime: 'image/png' },
    });

    const record = sentRecord();
    expect(record.$type).toBe('app.bsky.feed.post');
    expect(record.langs).toEqual(['ja']);
    expect(record.embed.$type).toBe('app.bsky.embed.external');
    expect(record.embed.external).toMatchObject({
      uri: URL_OF_POST,
      title: 'はじめての記事',
      description: 'ためしに書いた',
      thumb: { $type: 'blob', ref: { $link: 'bafy' } },
    });
  });

  it('言語を渡さなければ langs を付けない（core は言語を決めない）', async () => {
    // `'ja'` を core が既定にすると、別の言語の deployment が黙って日本語として
    // 流れる（サイトの言語は `SiteConfig.lang`）。
    await announce(CREDENTIALS, { url: URL_OF_POST, title: 'x', description: '' });
    expect('langs' in sentRecord()).toBe(false);
  });

  it('サムネが無ければ thumb を付けない（キーごと落とす）', async () => {
    await announce(CREDENTIALS, { url: URL_OF_POST, title: 'x', description: '' });
    expect(xrpcCalls().some((c) => c.url.endsWith('uploadBlob'))).toBe(false);
    expect('thumb' in sentRecord().embed.external).toBe(false);
  });

  it('サムネが大きすぎても告知は止めない', async () => {
    await announce(CREDENTIALS, {
      url: URL_OF_POST,
      title: 'x',
      description: '',
      thumb: { bytes: new ArrayBuffer(MAX_THUMB_BYTES + 1), mime: 'image/png' },
    });
    expect(xrpcCalls().some((c) => c.url.endsWith('uploadBlob'))).toBe(false);
    expect('thumb' in sentRecord().embed.external).toBe(false);
  });

  it('サムネの upload だけ失敗しても告知は通る', async () => {
    // カードの絵が出ないだけ。ここで投げ直すと「押しても告知できない」になる。
    stubBluesky({
      'com.atproto.repo.uploadBlob': () => new Response('too big', { status: 400 }),
    });
    const result = await announce(CREDENTIALS, {
      url: URL_OF_POST,
      title: 'x',
      description: '',
      thumb: { bytes: new Uint8Array([1]).buffer, mime: 'image/png' },
    });
    expect(result.uri).toContain('app.bsky.feed.post');
    expect('thumb' in sentRecord().embed.external).toBe(false);
  });
});

describe('本文と facet', () => {
  it('URL のバイト範囲を指す（日本語のタイトルでずれない）', () => {
    const { text, facets } = composePost('日本語のタイトル', URL_OF_POST);
    expect(text).toBe(`日本語のタイトル\n${URL_OF_POST}`);

    const [facet] = facets;
    const bytes = new TextEncoder().encode(text);
    // **文字数ではなくバイト位置。** 切り出したものが URL そのものになる。
    expect(new TextDecoder().decode(bytes.slice(facet!.index.byteStart, facet!.index.byteEnd))).toBe(
      URL_OF_POST,
    );
    expect(facet!.features[0]).toEqual({
      $type: 'app.bsky.richtext.facet#link',
      uri: URL_OF_POST,
    });
  });

  it('長すぎるタイトルは削る。URL は必ず残る', () => {
    const { text, facets } = composePost('あ'.repeat(400), URL_OF_POST);
    expect(graphemes(text)).toBeLessThanOrEqual(300);
    expect(text.endsWith(`…\n${URL_OF_POST}`)).toBe(true);

    const bytes = new TextEncoder().encode(text);
    const [facet] = facets;
    expect(new TextDecoder().decode(bytes.slice(facet!.index.byteStart, facet!.index.byteEnd))).toBe(
      URL_OF_POST,
    );
  });

  it('絵文字も 1 書記素として数え、途中で割らない', () => {
    // UTF-16 のコード単位で数えると、この絵文字 1 つが 11 文字に見えて余計に
    // 削られる。しかも `slice` で切ると ZWJ の途中で割れて別の絵文字が出る。
    const emoji = '👨‍👩‍👧‍👦';
    const { text } = composePost(emoji.repeat(400), URL_OF_POST);
    expect(graphemes(text)).toBeLessThanOrEqual(300);

    const title = text.slice(0, text.indexOf('\n'));
    const room = 300 - graphemes(URL_OF_POST) - 1;
    expect(title).toBe(`${emoji.repeat(room - 1)}…`);
  });
});

describe('standard.site（媒体名）', () => {
  const STANDARD_SITE = {
    publication: {
      url: 'https://fushihara.net/blog',
      name: 'ふしはらブログ',
      description: '日々のこと',
      knownUri: null,
    },
    document: {
      path: '/start-blog/',
      title: 'はじめての記事',
      description: 'ためしに書いた',
      publishedAt: '2026-12-01T00:00:00.000Z',
      tags: ['日記'],
      textContent: '本文',
    },
  };

  function announceWithSite() {
    return announce(CREDENTIALS, {
      url: URL_OF_POST,
      title: 'はじめての記事',
      description: 'ためしに書いた',
      standardSite: STANDARD_SITE,
    });
  }

  it('associatedRefs は document が先、publication が後（AppView は先頭を根にする）', async () => {
    const result = await announceWithSite();

    expect(sentRecord().embed.external.associatedRefs).toEqual([
      { uri: DOCUMENT_URI, cid: DOCUMENT_CID },
      { uri: PUBLICATION_URI, cid: PUBLICATION_CID },
    ]);
    expect(result.standardSite).toEqual({ publicationUri: PUBLICATION_URI, documentUri: DOCUMENT_URI });
  });

  it('レコードを用意してから投稿する（投稿の後では associatedRefs に入れられない）', async () => {
    await announceWithSite();
    const nsids = xrpcCalls().map((c) => new URL(c.url).pathname.replace('/xrpc/', ''));
    expect(nsids.at(-1)).toBe('com.atproto.repo.createRecord');
    expect(sentRecords('site.standard.publication')).toHaveLength(1);
    expect(sentRecords('site.standard.document')).toHaveLength(1);
  });

  it('document は publication を指し、つなぐと投稿のリンクと同じ URL になる', async () => {
    await announceWithSite();
    const [document] = sentRecords('site.standard.document');
    expect(document.site).toBe(PUBLICATION_URI);
    expect(`${STANDARD_SITE.publication.url}${document.path}`).toBe(sentRecord().embed.external.uri);
  });

  it('レコードを読み書きする XRPC にも JWT が載り、repo は session の DID', async () => {
    await announceWithSite();
    const list = xrpcCalls().find((c) => c.url.includes('/xrpc/com.atproto.repo.listRecords'))!;
    expect(xrpcHeader(list, 'Authorization')).toBe('Bearer jwt-1');
    const query = new URL(list.url).searchParams;
    expect(query.get('repo')).toBe('did:plc:abc');
    expect(query.get('collection')).toBe('site.standard.publication');
  });

  it('publication が作れなくても告知は通る（媒体名の無いカード）', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubBluesky({
      'com.atproto.repo.listRecords': () => new Response('upstream down', { status: 502 }),
    });

    const result = await announceWithSite();

    expect(result.uri).toBe(AT_URI);
    expect('associatedRefs' in sentRecord().embed.external).toBe(false);
    expect(result.standardSite).toEqual({ publicationUri: null, documentUri: null });
    expect(sentRecords('site.standard.document')).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('publication'));
  });

  it('投稿が失敗したら、作った document を消してから失敗を返す', async () => {
    stubBluesky({
      'com.atproto.repo.createRecord': (call) => {
        const { collection } = JSON.parse(call.body) as { collection: string };
        if (collection === 'app.bsky.feed.post') return new Response('upstream down', { status: 502 });
        return Response.json(
          collection === 'site.standard.publication'
            ? { uri: PUBLICATION_URI, cid: PUBLICATION_CID }
            : { uri: DOCUMENT_URI, cid: DOCUMENT_CID },
        );
      },
    });

    const error = await announceWithSite().catch((e: unknown) => e);

    expect((error as BlueskyError).step).toBe('post');
    const deleted = xrpcCalls().filter((c) => c.url.endsWith('/xrpc/com.atproto.repo.deleteRecord'));
    expect(deleted.map((c) => JSON.parse(c.body))).toEqual([
      { repo: 'did:plc:abc', collection: 'site.standard.document', rkey: '3kdoc' },
    ]);
  });

  it('document を消せなくても、元の失敗（post）を返す', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubBluesky({
      'com.atproto.repo.createRecord': (call) => {
        const { collection } = JSON.parse(call.body) as { collection: string };
        if (collection === 'app.bsky.feed.post') return new Response('upstream down', { status: 502 });
        return Response.json({ uri: DOCUMENT_URI, cid: DOCUMENT_CID });
      },
      'com.atproto.repo.deleteRecord': () => new Response('nope', { status: 500 }),
    });

    const error = await announceWithSite().catch((e: unknown) => e);
    expect((error as BlueskyError).step).toBe('post');
    expect((error as BlueskyError).message).toContain('502');
  });

  it('document だけ作れなければ publication は返す（次の告知で使い回す）', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubBluesky({
      'com.atproto.repo.createRecord': (call) => {
        const { collection } = JSON.parse(call.body) as { collection: string };
        if (collection === 'site.standard.document') return new Response('nope', { status: 400 });
        return Response.json(
          collection === 'site.standard.publication'
            ? { uri: PUBLICATION_URI, cid: PUBLICATION_CID }
            : { uri: AT_URI, cid: 'bafycid' },
        );
      },
    });

    const result = await announceWithSite();

    expect(result.uri).toBe(AT_URI);
    // publication だけでは AppView は何も出さないので、片方だけの参照は入れない。
    expect('associatedRefs' in sentRecord().embed.external).toBe(false);
    expect(result.standardSite).toEqual({ publicationUri: PUBLICATION_URI, documentUri: null });
  });
});

describe('失敗', () => {
  it('資格情報が違えば session の失敗として返る', async () => {
    stubBluesky({
      'com.atproto.server.createSession': () =>
        Response.json(
          { error: 'AuthenticationRequired', message: 'Invalid identifier or password' },
          { status: 401 },
        ),
    });

    const error = await announce(CREDENTIALS, {
      url: URL_OF_POST,
      title: 'x',
      description: '',
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(BlueskyError);
    expect((error as BlueskyError).step).toBe('session');
    // **理由を握り潰さない。** 押した人は管理者ひとりなので、パスワードの誤りと
    // PDS の障害が画面から見分けられる方がよい。
    expect((error as BlueskyError).message).toContain('Invalid identifier or password');
    // 失敗したら先へ進まない。
    expect(xrpcCalls()).toHaveLength(1);
  });

  it('投稿そのものが失敗したら post の失敗', async () => {
    stubBluesky({
      'com.atproto.repo.createRecord': () => new Response('upstream down', { status: 502 }),
    });
    const error = await announce(CREDENTIALS, {
      url: URL_OF_POST,
      title: 'x',
      description: '',
    }).catch((e: unknown) => e);

    expect((error as BlueskyError).step).toBe('post');
    expect((error as BlueskyError).message).toContain('502');
  });

  it('届かなくても BlueskyError にする', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('network error');
    });
    const error = await announce(CREDENTIALS, {
      url: URL_OF_POST,
      title: 'x',
      description: '',
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(BlueskyError);
    expect((error as BlueskyError).step).toBe('session');
  });
});

describe('AT-URI', () => {
  it('bsky.app で開ける URL にする', () => {
    expect(blueskyPostUrl(AT_URI)).toBe('https://bsky.app/profile/did:plc:abc/post/3kxyz');
  });

  it('知らない形なら null（画面はリンクを出さない）', () => {
    expect(blueskyPostUrl('at://did:plc:abc/app.bsky.feed.like/3kxyz')).toBeNull();
    expect(blueskyPostUrl('https://bsky.app/profile/x/post/y')).toBeNull();
    expect(blueskyPostUrl('')).toBeNull();
  });
});

function graphemes(text: string): number {
  return [...new Intl.Segmenter().segment(text)].length;
}
