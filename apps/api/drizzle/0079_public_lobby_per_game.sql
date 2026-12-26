-- Serialize with lobby creation, rematches and host transfers.
SELECT pg_advisory_xact_lock(47851234);
--> statement-breakpoint
LOCK TABLE game_matches IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
-- The old index allowed one lobby per modality. Keep the oldest available
-- lobby and transfer any surplus with an eligible participant.
DO $$
DECLARE
  room record;
  next_owner uuid;
BEGIN
  FOR room IN
    SELECT * FROM (
      SELECT id, game_slug, created_at,
        lobby_expires_at <= transaction_timestamp() AS expired,
        row_number() OVER (
          PARTITION BY owner_id, game_slug
          ORDER BY lobby_expires_at <= transaction_timestamp(), created_at, id
        ) AS position
      FROM game_matches WHERE status = 'lobby' AND NOT development
    ) open_lobbies WHERE position > 1
    ORDER BY game_slug, created_at, id
  LOOP
    SELECT p.user_id INTO next_owner
    FROM game_match_players p JOIN users u ON u.id = p.user_id AND u.status = 'active'
    WHERE p.match_id = room.id AND p.kind = 'user' AND p.controller_id = p.user_id
      AND NOT room.expired
      AND NOT EXISTS (
        SELECT 1 FROM game_matches owned
        WHERE owned.owner_id = p.user_id AND owned.game_slug = room.game_slug
          AND owned.status = 'lobby' AND NOT owned.development
      )
    ORDER BY p.joined_at, p.seat LIMIT 1;

    IF next_owner IS NULL THEN
      UPDATE game_matches SET status = 'abandoned', lobby_closed_reason = 'duplicate-owner',
        version = version + 1, updated_at = clock_timestamp() WHERE id = room.id;
      DELETE FROM game_match_invitations WHERE match_id = room.id;
      DELETE FROM match_presence WHERE match_id = room.id;
    ELSE
      UPDATE game_matches SET owner_id = next_owner, version = version + 1,
        updated_at = clock_timestamp() WHERE id = room.id;
    END IF;
  END LOOP;
END;
$$;
--> statement-breakpoint
DROP INDEX match_open_lobby_owner_game;
--> statement-breakpoint
CREATE UNIQUE INDEX match_open_lobby_owner_game ON game_matches(owner_id,game_slug)
  WHERE status = 'lobby' AND NOT development;
