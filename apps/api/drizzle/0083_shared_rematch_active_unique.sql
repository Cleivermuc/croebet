-- Serialize with lobby creation, rematches and host transfers.
SELECT pg_advisory_xact_lock(47851234);
--> statement-breakpoint
LOCK TABLE game_matches IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
-- Keep one active rematch link per source match without disrupting any existing room.
WITH ranked AS (
  SELECT id,
    row_number() OVER (
      PARTITION BY rematch_source_id
      ORDER BY (status = 'playing') DESC,
        (NOT development AND lobby_expires_at <= transaction_timestamp()),
        created_at,
        id
    ) AS position
  FROM game_matches
  WHERE rematch_source_id IS NOT NULL AND status IN ('lobby', 'playing')
)
UPDATE game_matches SET rematch_source_id = NULL
WHERE id IN (SELECT id FROM ranked WHERE position > 1);
--> statement-breakpoint
CREATE UNIQUE INDEX "match_active_rematch_source" ON "game_matches" USING btree ("rematch_source_id") WHERE "game_matches"."rematch_source_id" is not null and "game_matches"."status" in ('lobby','playing');