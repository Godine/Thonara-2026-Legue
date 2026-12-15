-- Season 2027: tag every session with the season it belongs to.
-- Run once in the Supabase SQL Editor BEFORE deploying the season-aware app.
-- Existing sessions are all Season 2026; nothing else is modified.

ALTER TABLE public.sessions ADD COLUMN IF NOT EXISTS season INTEGER;

UPDATE public.sessions SET season = 2026 WHERE season IS NULL;

ALTER TABLE public.sessions ALTER COLUMN season SET NOT NULL;
ALTER TABLE public.sessions ALTER COLUMN season SET DEFAULT 2027;

CREATE INDEX IF NOT EXISTS sessions_season_idx ON public.sessions (season);

-- Sanity check: every existing session should now be 2026.
SELECT season, COUNT(*) AS sessions FROM public.sessions GROUP BY season ORDER BY season;
