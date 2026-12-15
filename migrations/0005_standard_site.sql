-- standard.site のレコードの AT-URI（issue #89）。
--
-- Bluesky の告知カードに媒体名を出すため、告知のときに書き手の repo へ
-- `site.standard.publication`（サイトに 1 件）と `site.standard.document`（記事に 1 件）を
-- 作り、投稿の `embed.external.associatedRefs` から指す（`core/standard-site.ts`）。
--
-- **publication は 1 行だけの表に置く。** サイトの設定から作るもので、記事には属さない。
-- `<mount>/.well-known/site.standard.publication` がここを読んで返す。告知のたびに
-- PDS の側も探すので（`listRecords`）、この行が消えても publication は重複して作られない。
--
-- **document は posts の列に置く。** 記事ページの `<link rel="site.standard.document">` が
-- これを読む。`bluesky_uri` と同じく、書いても `updated_at` は動かさない。
--
-- 表と列を足すだけなので、デプロイの前に当てても古いコードは何も壊さない
-- （migrations は追加のみ、が前提）。

CREATE TABLE standard_site_publication (
  id         INTEGER PRIMARY KEY CHECK (id = 1),       -- 1 行だけ
  uri        TEXT    NOT NULL CHECK (uri LIKE 'at://%/site.standard.publication/%'),
  updated_at TEXT    NOT NULL
) STRICT;

ALTER TABLE posts ADD COLUMN standard_document_uri TEXT
  CHECK (standard_document_uri IS NULL OR standard_document_uri LIKE 'at://%/site.standard.document/%');
