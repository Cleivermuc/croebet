UPDATE games
SET slug = 'stop',
    name = 'Stop',
    enabled = true,
    version = version + 1
WHERE module_id = 'adedonha'
  AND deleted_at IS NULL;
