-- Keep the existing catalog artwork, availability and historical match associations.
UPDATE games AS placeholder
SET module_id = 'cacheta', version = placeholder.version + 1
WHERE placeholder.slug = 'cacheta'
  AND placeholder.deleted_at IS NULL
  AND placeholder.module_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND NOT EXISTS (SELECT 1 FROM games registered WHERE registered.module_id = 'cacheta')
  AND NOT EXISTS (SELECT 1 FROM game_matches history WHERE history.game_id = placeholder.id AND history.game_slug <> 'cacheta');
--> statement-breakpoint
INSERT INTO games (slug, module_id, name, description, enabled, fallback_duration_minutes)
VALUES ('cacheta', 'cacheta', 'Cacheta', 'Monte trincas e sequências. Bata com nove ou dez cartas e seja o último com vidas.', true, 25)
ON CONFLICT DO NOTHING;
