import { describe, expect, it } from 'vitest';
import { db } from '../db/helpers.ts';
import { getRoot } from './helpers.ts';

/**
 * 要求の入口で、当たっていないマイグレーションを当てる（issue #95。`core/db/migrate.ts`）。
 *
 * **ファイルを分けてある。** `ensureMigrated` は isolate ごとに「当て終えた」を覚えるので、
 * ほかのテストがアプリへ要求を送った後では、もう D1 を見に行かない。
 */
describe('最初の要求', () => {
  it('当たっていない 1 本を当ててから応える', async () => {
    // 0005 だけを当たっていない状態に戻す。CLI でそこまで当てた deployment に、0005 を
    // 含む lily が入った直後と同じ
    await db.batch([
      db.prepare('DROP TABLE standard_site_publication'),
      db.prepare('ALTER TABLE posts DROP COLUMN standard_document_uri'),
      db.prepare("DELETE FROM d1_migrations WHERE name = '0005_standard_site.sql'"),
    ]);

    // 公開側の一覧は posts の列をすべて読むので、当たっていなければ 500 になる
    const res = await getRoot('/');

    expect(res.status).toBe(200);
    const table = await db
      .prepare("SELECT name FROM sqlite_master WHERE name = 'standard_site_publication'")
      .first();
    expect(table).not.toBeNull();
    const recorded = await db
      .prepare("SELECT name FROM d1_migrations WHERE name = '0005_standard_site.sql'")
      .first();
    expect(recorded).not.toBeNull();
  });
});
