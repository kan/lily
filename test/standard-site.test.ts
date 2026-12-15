import { describe, expect, it } from 'vitest';
import { createPaths } from '../src/core/paths.ts';
import {
  documentInput,
  documentRecord,
  type ListedRecord,
  MAX_TEXT_CONTENT_BYTES,
  publicationInput,
  publicationRecord,
  type Repo,
  type StrongRef,
  syncPublication,
} from '../src/core/standard-site.ts';

/**
 * standard.site のレコード（`core/standard-site.ts`）。XRPC は `Repo` の向こうにあるので、
 * ここでは repo を手で組んで「何を読み、何を書くか」を見る（XRPC の中身は
 * `test/bluesky.test.ts`）。
 */

const PUBLICATION = {
  url: 'https://fushihara.net/blog',
  name: 'ふしはらブログ',
  description: '日々のこと',
};

/** 書いたものを覚える repo。`records` は `listRecords` が返す既存のレコード。 */
function fakeRepo(records: ListedRecord[] = []) {
  const created: Record<string, unknown>[] = [];
  const put: { rkey: string; record: Record<string, unknown> }[] = [];
  const repo: Repo = {
    list: async () => records,
    create: async (_collection, record): Promise<StrongRef> => {
      created.push(record);
      return { uri: 'at://did:plc:abc/site.standard.publication/new', cid: 'bafynew' };
    },
    put: async (_collection, rkey, record): Promise<StrongRef> => {
      put.push({ rkey, record });
      return { uri: `at://did:plc:abc/site.standard.publication/${rkey}`, cid: 'bafyput' };
    },
    remove: async () => {},
  };
  return { repo, created, put };
}

function listed(rkey: string, value: Record<string, unknown>): ListedRecord {
  return { uri: `at://did:plc:abc/site.standard.publication/${rkey}`, cid: `bafy-${rkey}`, value };
}

describe('syncPublication', () => {
  it('repo に無ければ作る', async () => {
    const { repo, created, put } = fakeRepo();
    const ref = await syncPublication(repo, { ...PUBLICATION, knownUri: null });

    expect(ref).toEqual({ uri: 'at://did:plc:abc/site.standard.publication/new', cid: 'bafynew' });
    expect(created).toEqual([{ $type: 'site.standard.publication', ...PUBLICATION }]);
    expect(put).toEqual([]);
  });

  it('同じ中身のものがあれば、書かずにそれを使う', async () => {
    const existing = listed('3kpub', { $type: 'site.standard.publication', ...PUBLICATION });
    const { repo, created, put } = fakeRepo([existing]);

    const ref = await syncPublication(repo, { ...PUBLICATION, knownUri: existing.uri });

    expect(ref).toEqual({ uri: existing.uri, cid: existing.cid });
    expect(created).toEqual([]);
    expect(put).toEqual([]);
  });

  it('DB に URI が無くても、同じ URL のものがあれば使う（DB を作り直しても増やさない）', async () => {
    const other = listed('3kother', { $type: 'site.standard.publication', url: 'https://other.example', name: 'x' });
    const mine = listed('3kpub', { $type: 'site.standard.publication', ...PUBLICATION });
    const { repo, created } = fakeRepo([other, mine]);

    const ref = await syncPublication(repo, { ...PUBLICATION, knownUri: null });

    expect(ref.uri).toBe(mine.uri);
    expect(created).toEqual([]);
  });

  it('サイト名が変わっていれば putRecord で直す。ほかのツールが足した項目は残す', async () => {
    const icon = { $type: 'blob', ref: { $link: 'bafyicon' }, mimeType: 'image/png', size: 10 };
    const existing = listed('3kpub', {
      $type: 'site.standard.publication',
      ...PUBLICATION,
      name: '古い名前',
      icon,
    });
    const { repo, put } = fakeRepo([existing]);

    const ref = await syncPublication(repo, { ...PUBLICATION, knownUri: existing.uri });

    expect(ref).toEqual({ uri: existing.uri, cid: 'bafyput' });
    expect(put).toEqual([
      { rkey: '3kpub', record: { $type: 'site.standard.publication', ...PUBLICATION, icon } },
    ]);
  });

  it('URL が変わっても（mount を移した）、DB の URI で見つけて直す', async () => {
    const existing = listed('3kpub', {
      $type: 'site.standard.publication',
      ...PUBLICATION,
      url: 'https://fushihara.net/diary',
    });
    const { repo, created, put } = fakeRepo([existing]);

    await syncPublication(repo, { ...PUBLICATION, knownUri: existing.uri });

    expect(created).toEqual([]);
    expect(put.map((p) => p.record['url'])).toEqual([PUBLICATION.url]);
  });
});

describe('publicationRecord', () => {
  it('説明が空なら description を持たない（前の版にあっても消す）', () => {
    const record = publicationRecord({ ...PUBLICATION, description: '  ' }, { description: '前の説明' });
    expect('description' in record).toBe(false);
  });

  it('名前は lexicon の上限（500 書記素）で切る', () => {
    const record = publicationRecord({ ...PUBLICATION, name: 'あ'.repeat(600) });
    expect([...(record['name'] as string)]).toHaveLength(500);
  });
});

describe('documentRecord', () => {
  const DOCUMENT = {
    path: '/2026/start-blog/',
    title: 'はじめての記事',
    description: 'ためしに書いた',
    publishedAt: '2026-12-01T00:00:00.000Z',
    tags: ['日記'],
    textContent: '本文',
  };

  it('必須の項目と、つなぐと記事の URL になる path', () => {
    const record = documentRecord('at://did:plc:abc/site.standard.publication/3kpub', DOCUMENT);
    expect(record).toEqual({
      $type: 'site.standard.document',
      site: 'at://did:plc:abc/site.standard.publication/3kpub',
      path: '/2026/start-blog/',
      title: 'はじめての記事',
      description: 'ためしに書いた',
      publishedAt: '2026-12-01T00:00:00.000Z',
      tags: ['日記'],
      textContent: '本文',
    });
  });

  it('無いものは項目ごと省く（空の配列や空文字を送らない）', () => {
    const record = documentRecord('at://x', {
      ...DOCUMENT,
      description: null,
      updatedAt: null,
      tags: [],
      textContent: '',
    });
    expect(Object.keys(record).sort()).toEqual(['$type', 'path', 'publishedAt', 'site', 'title']);
  });

  it('updatedAt があれば入れる', () => {
    const record = documentRecord('at://x', { ...DOCUMENT, updatedAt: '2026-12-02T00:00:00.000Z' });
    expect(record['updatedAt']).toBe('2026-12-02T00:00:00.000Z');
  });
});

describe('publicationInput と documentInput', () => {
  const POST = {
    title: '題',
    body_md: '本文。',
    published_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
  };

  // **つなぐと記事の URL になる**ことが AppView との約束。mount の有無で両方見る。
  for (const mountPath of ['/', '/blog']) {
    it(`publication の url と document の path をつなぐと記事の URL（mountPath: ${mountPath}）`, () => {
      const { urls } = createPaths({ site: { url: 'https://example.test/' }, mountPath });
      const publication = publicationInput({ name: 'n', description: 'd' }, urls, null);
      const document = documentInput(POST, '2026/日記', [], '', urls);

      expect(publication.url.endsWith('/')).toBe(false);
      expect(`${publication.url}${document.path}`).toBe(urls.post('2026/日記', { absolute: true }));
    });
  }

  it('textContent は UTF-8 で上限までに切る（PDS に断られて媒体名を失わない）', () => {
    const { urls } = createPaths({ site: { url: 'https://example.test' }, mountPath: '/' });
    // 3 バイトの文字で上限を超える本文。切り口がコードポイントの途中にならないこと。
    const long = { ...POST, body_md: 'あ'.repeat(MAX_TEXT_CONTENT_BYTES) };
    const text = documentInput(long, 'p', [], '', urls).textContent;

    const bytes = new TextEncoder().encode(text).byteLength;
    expect(bytes).toBeLessThanOrEqual(MAX_TEXT_CONTENT_BYTES);
    expect(bytes).toBeGreaterThan(MAX_TEXT_CONTENT_BYTES - 3);
    expect(text).toBe('あ'.repeat(text.length));
    // 短い本文はそのまま。
    expect(documentInput(POST, 'p', [], '', urls).textContent).toBe('本文。');
  });

  it('公開の後に直していれば updatedAt を入れ、そうでなければ入れない', () => {
    const { urls } = createPaths({ site: { url: 'https://example.test' }, mountPath: '/' });
    const edited = { ...POST, updated_at: '2026-12-02T00:00:00.000Z' };
    expect(documentInput(edited, 'p', [], '', urls).updatedAt).toBe('2026-12-02T00:00:00.000Z');
    expect(documentInput(POST, 'p', [], '', urls).updatedAt).toBeNull();
  });
});
