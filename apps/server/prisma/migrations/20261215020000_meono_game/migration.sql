ALTER TYPE "Game" ADD VALUE 'MEONO';

-- Preserve administrator choices for the existing games.
UPDATE "PlatformConfig" SET "value" = "value" || '["MEONO"]'::jsonb
WHERE "key" = 'enabledGames' AND jsonb_typeof("value") = 'array' AND NOT ("value" ? 'MEONO');
