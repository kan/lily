/**
 * サイトの `site.standard.publication` の AT-URI（`core/standard-site.ts`）。
 * **記事には属さない**ので posts とは別の 1 行だけの表に置く（migration 0005）。
 * 記事ごとの document の AT-URI は `posts.standard_document_uri`（`setBlueskyUri`）。
 */
import { nowIso } from '../ids.ts';

/** まだ作っていなければ null。 */
export async function getStandardPublicationUri(db: D1Database): Promise<string | null> {
  const row = await db
    .prepare('SELECT uri FROM standard_site_publication WHERE id = 1')
    .first<{ uri: string }>();
  return row?.uri ?? null;
}

/** **作り直したら上書きする**（アカウントを替えたときなど）。同じ値なら書かない。 */
export async function setStandardPublicationUri(db: D1Database, uri: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO standard_site_publication (id, uri, updated_at) VALUES (1, ?1, ?2)
       ON CONFLICT (id) DO UPDATE SET uri = excluded.uri, updated_at = excluded.updated_at
        WHERE uri IS NOT excluded.uri`,
    )
    .bind(uri, nowIso())
    .run();
}
