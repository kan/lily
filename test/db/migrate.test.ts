import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { D1_MIGRATIONS } from '../../src/core/db/d1-migrations.ts';
import {
  applyMigrations,
  ensureMigrated,
  MIGRATION_RETRY_MS,
  type Migration,
} from '../../src/core/db/migrate.ts';
import { TEST_MIGRATIONS_BINDING } from '../../src/test-support.ts';
import { db } from './helpers.ts';

/**
 * Worker が自分で当てるマイグレーション（issue #95）。
 *
 * 要求の入口から当たることは `test/routes/migrate.test.ts` が見る（`ensureMigrated` は
 * isolate ごとの状態を持つので、ファイルを分けてある）。
 */

describe('D1_MIGRATIONS', () => {
  it('migrations/ をすべて書き出してある', () => {
    // TEST_MIGRATIONS は、書き出しのスクリプトと同じ readD1Migrations が migrations/ を
    // 読んだもの（vitest.config.ts）。食い違えば、src/core/db/d1-migrations.ts の
    // 書き出し忘れ（`npm run migrations:embed`）
    const bindings = env as unknown as Record<string, unknown>;
    expect(D1_MIGRATIONS).toEqual(bindings[TEST_MIGRATIONS_BINDING]);
  });
});

describe('applyMigrations', () => {
  const extra: Migration = {
    name: '9999_migrate_test.sql',
    queries: ['CREATE TABLE migrate_test (id INTEGER)', 'INSERT INTO migrate_test VALUES (1)'],
  };

  afterEach(async () => {
    await db.batch([
      db.prepare('DROP TABLE IF EXISTS migrate_test'),
      db.prepare('DELETE FROM d1_migrations WHERE name = ?').bind(extra.name),
    ]);
  });

  async function rows(): Promise<number> {
    const row = await db.prepare('SELECT COUNT(*) AS n FROM migrate_test').first<{ n: number }>();
    return row?.n ?? 0;
  }

  async function recorded(name: string): Promise<boolean> {
    const row = await db.prepare('SELECT name FROM d1_migrations WHERE name = ?').bind(name).first();
    return row !== null;
  }

  it('CLI で当てた記録を引き継ぎ、当たっていないものだけを当てて記録を残す', async () => {
    // テストの D1 には、setupFiles（applyD1Migrations）が wrangler と同じ表に記録を残して
    // 当ててある。既存のものを当て直すと CREATE が「既にある」で落ちる
    await applyMigrations(db, [...D1_MIGRATIONS, extra]);

    expect(await rows()).toBe(1);
    expect(await recorded(extra.name)).toBe(true);
  });

  it('当て直さない', async () => {
    await applyMigrations(db, [extra]);
    // 2 回目で CREATE が走ると「既にある」で落ち、INSERT が走ると行が 2 つになる
    await applyMigrations(db, [extra]);

    expect(await rows()).toBe(1);
  });

  it('同時に当てても 1 回しか当たらず、どちらも失敗しない', async () => {
    // 別の isolate が、どちらも「未適用」と読んでから当てに行ったとき
    await Promise.all([applyMigrations(db, [extra]), applyMigrations(db, [extra])]);

    expect(await rows()).toBe(1);
  });

  it('途中で落ちた 1 本は、記録も文も残さない', async () => {
    const broken: Migration = {
      name: extra.name,
      queries: ['CREATE TABLE migrate_test (id INTEGER)', 'THIS IS NOT SQL'],
    };

    await expect(applyMigrations(db, [broken])).rejects.toThrow();
    const table = await db
      .prepare("SELECT name FROM sqlite_master WHERE name = 'migrate_test'")
      .first();
    expect(table).toBeNull();
    expect(await recorded(extra.name)).toBe(false);
  });
});

describe('ensureMigrated', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('失敗しても例外にせず、間を空けてから当て直し、当て終えたら D1 を引かない', async () => {
    // このファイルでは、まだ誰も ensureMigrated を呼んでいない（isolate の中の状態は
    // 「当てていない」）
    vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let calls = 0;
    const broken = {
      prepare() {
        calls++;
        throw new Error('D1 is unavailable');
      },
    } as unknown as D1Database;

    await expect(ensureMigrated(broken)).resolves.toBeUndefined();
    expect(calls).toBe(1);
    // 空ける間は、当てに行かない
    await ensureMigrated(broken);
    expect(calls).toBe(1);

    vi.setSystemTime(1_000_000 + MIGRATION_RETRY_MS);
    const prepare = vi.spyOn(db, 'prepare');
    await ensureMigrated(db);
    expect(prepare).toHaveBeenCalled();
    prepare.mockClear();
    await ensureMigrated(db);
    expect(prepare).not.toHaveBeenCalled();
  });
});
