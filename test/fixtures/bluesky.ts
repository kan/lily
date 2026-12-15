/**
 * Bluesky の上流（XRPC）のスタブ。**本物へは投げない。**
 *
 * `test/bluesky.test.ts`（何をどの順で送るか）と `test/api/bluesky.test.ts`
 * （押せる条件と DB に残るもの）が同じ応答を見るので、ここに 1 本だけ置く。
 * 別々に持つと、片方の応答を直した日にもう片方が古い形のまま通る。
 */
import { vi } from 'vitest';

/** スタブが返す AT-URI。テストはこれで「告知済み」を確かめる。 */
export const AT_URI = 'at://did:plc:abc/app.bsky.feed.post/3kxyz';

/** standard.site のレコードを作ったときに返す AT-URI と cid。 */
export const PUBLICATION_URI = 'at://did:plc:abc/site.standard.publication/3kpub';
export const PUBLICATION_CID = 'bafypub';
export const DOCUMENT_URI = 'at://did:plc:abc/site.standard.document/3kdoc';
export const DOCUMENT_CID = 'bafydoc';

/** createRecord の応答。**collection ごとに違う AT-URI を返す**（どれを指したか見分けるため）。 */
const CREATED: Record<string, { uri: string; cid: string }> = {
  'app.bsky.feed.post': { uri: AT_URI, cid: 'bafycid' },
  'site.standard.publication': { uri: PUBLICATION_URI, cid: PUBLICATION_CID },
  'site.standard.document': { uri: DOCUMENT_URI, cid: DOCUMENT_CID },
};

export type XrpcCall = {
  url: string;
  init: RequestInit;
  /** JSON の口はこちら。`uploadBlob` は生のバイト列なので空文字。 */
  body: string;
  /** 送ったバイト数。**どの絵を載せたか**を見分けるのに使う（`uploadBlob`）。 */
  byteLength: number;
};

let calls: XrpcCall[] = [];

/**
 * XRPC を既定で成功させ、**呼ばれたものを全部覚える**。
 *
 * `overrides` は nsid（`com.atproto.repo.createRecord` など）で応答を差し替える。
 * `listRecords` は既定で空を返す（publication がまだ無い repo）。
 * 記録は毎回捨てるので、`beforeEach` で呼べばよい。
 */
export function stubBluesky(overrides: Record<string, (call: XrpcCall) => Response> = {}): void {
  calls = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    const call: XrpcCall = {
      url,
      init,
      body: typeof init.body === 'string' ? init.body : '',
      byteLength: bodyLength(init.body),
    };
    calls.push(call);
    // query（`listRecords`）を除いた nsid で振り分ける。
    const nsid = new URL(url).pathname.replace(/^\/xrpc\//, '');

    const override = overrides[nsid];
    if (override) return override(call);
    if (nsid === 'com.atproto.server.createSession') {
      return Response.json({ accessJwt: 'jwt-1', did: 'did:plc:abc' });
    }
    if (nsid === 'com.atproto.repo.uploadBlob') {
      return Response.json({ blob: { $type: 'blob', ref: { $link: 'bafy' } } });
    }
    if (nsid === 'com.atproto.repo.createRecord') {
      const created = CREATED[JSON.parse(call.body).collection as string];
      if (created) return Response.json(created);
    }
    if (nsid === 'com.atproto.repo.listRecords') {
      return Response.json({ records: [] });
    }
    if (nsid === 'com.atproto.repo.deleteRecord') {
      return Response.json({});
    }
    if (nsid === 'com.atproto.repo.putRecord') {
      const { collection, rkey } = JSON.parse(call.body) as { collection: string; rkey: string };
      return Response.json({ uri: `at://did:plc:abc/${collection}/${rkey}`, cid: 'bafyput' });
    }
    // **素通しにしない。** 知らない宛先を黙って通すと、テストから外へ出ていく
    // 経路ができる（告知は取り消せない）。
    throw new Error(`スタブしていない外向きの fetch: ${url}`);
  });
}

export function xrpcCalls(): readonly XrpcCall[] {
  return calls;
}

/** 記録だけ捨てる。「このあと 1 本も投げていない」を見るのに使う。 */
export function resetXrpcCalls(): void {
  calls = [];
}

/** createRecord で送った投稿（`app.bsky.feed.post`）。 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function sentRecord(): any {
  const [record] = sentRecords('app.bsky.feed.post');
  if (!record) throw new Error('投稿の createRecord を呼んでいない');
  return record;
}

/** その collection へ createRecord で送った record（送った順）。 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function sentRecords(collection: string, nsid = 'com.atproto.repo.createRecord'): any[] {
  return calls
    .filter((c) => c.url.endsWith(`/xrpc/${nsid}`))
    .map((c) => JSON.parse(c.body))
    .filter((body: { collection: string }) => body.collection === collection)
    .map((body: { record: unknown }) => body.record);
}

export function xrpcHeader(call: XrpcCall, name: string): string | undefined {
  return (call.init.headers as Record<string, string> | undefined)?.[name];
}

function bodyLength(body: BodyInit | null | undefined): number {
  if (typeof body === 'string') return new TextEncoder().encode(body).byteLength;
  if (body instanceof ArrayBuffer) return body.byteLength;
  if (ArrayBuffer.isView(body)) return body.byteLength;
  return 0;
}
