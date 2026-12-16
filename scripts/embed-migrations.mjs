/**
 * `migrations/*.sql` を、Worker が自分で当てるために TS のモジュールへ書き出す
 * （`src/core/db/d1-migrations.ts`。issue #95）。
 *
 * **生成物もコミットする。** `dist/lib` は tsc で組むので SQL を import できず、テストは
 * `src/` を直接読む。書き出し忘れは `test/db/migrate.test.ts` が落とす（ビルドからは
 * 回さない。理由は `package.json` の `//migrations:embed`）。
 *
 * 文への分け方は、wrangler とテストが当てるのと同じ `readD1Migrations` に任せる
 * （トリガの `BEGIN ... END` の中の `;` で切らない）。
 */
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readD1Migrations } from '@cloudflare/vitest-plugin';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const migrations = await readD1Migrations(join(root, 'migrations'));

const body = [
  '// scripts/embed-migrations.mjs が migrations/*.sql から書き出す。**手で編集しない。**',
  '// migrations/ を変えたら `npm run migrations:embed` を回し、これもコミットする。',
  '',
  "import type { Migration } from './migrate.ts';",
  '',
  'export const D1_MIGRATIONS: readonly Migration[] = [',
  ...migrations.map(({ name, queries }) => `  ${JSON.stringify({ name, queries })},`),
  '];',
  '',
].join('\n');

await writeFile(join(root, 'src', 'core', 'db', 'd1-migrations.ts'), body);
