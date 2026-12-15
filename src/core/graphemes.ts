/**
 * 書記素で数えて切る。**AT Protocol の lexicon の `maxGraphemes` に合わせるためのもの**
 * （Bluesky の投稿の本文と、standard.site のレコード）。
 *
 * `length` で数えない。絵文字や結合文字を含む文字列だと、UTF-16 のコード単位で
 * 数えた長さは lexicon が見るものより大きく出る（そのぶん余計に削ることになる）。
 */
const segmenter = new Intl.Segmenter();

export function graphemes(text: string): number {
  let count = 0;
  for (const _ of segmenter.segment(text)) count++;
  return count;
}

/** 書記素で数えて `limit` に収め、切ったことが分かるように `…` を足す。 */
export function truncateGraphemes(text: string, limit: number): string {
  if (graphemes(text) <= limit) return text;
  let taken = '';
  let count = 0;
  for (const { segment } of segmenter.segment(text)) {
    if (count >= limit - 1) break;
    taken += segment;
    count++;
  }
  return `${taken}…`;
}
