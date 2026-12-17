-- Record when each game actually starts. Sets are played in any order, so
-- game_number is only the schedule slot; started_at gives the real play order.
-- Safe to run more than once.

ALTER TABLE public.games ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;

-- Backfill: a past game started when its first shot was recorded.
UPDATE public.games g
SET started_at = s.first_shot
FROM (SELECT game_id, MIN(created_at) AS first_shot FROM public.shots GROUP BY game_id) s
WHERE s.game_id = g.id AND g.started_at IS NULL;

-- A game starts when its breaker is chosen ...
CREATE OR REPLACE FUNCTION public.games_mark_started() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.started_at IS NULL AND NEW.breaker_id IS NOT NULL AND OLD.breaker_id IS NULL THEN
    NEW.started_at := NOW();
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS games_mark_started ON public.games;
CREATE TRIGGER games_mark_started
  BEFORE UPDATE OF breaker_id ON public.games
  FOR EACH ROW EXECUTE FUNCTION public.games_mark_started();

-- ... or when its first shot is recorded, whichever comes first.
CREATE OR REPLACE FUNCTION public.shots_mark_game_started() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.games SET started_at = NEW.created_at
  WHERE id = NEW.game_id AND started_at IS NULL;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS shots_mark_game_started ON public.shots;
CREATE TRIGGER shots_mark_game_started
  AFTER INSERT ON public.shots
  FOR EACH ROW EXECUTE FUNCTION public.shots_mark_game_started();

-- A game reset back to no shots has not started yet.
CREATE OR REPLACE FUNCTION public.shots_unmark_game_started() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.shots WHERE game_id = OLD.game_id) THEN
    UPDATE public.games SET started_at = NULL WHERE id = OLD.game_id;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS shots_unmark_game_started ON public.shots;
CREATE TRIGGER shots_unmark_game_started
  AFTER DELETE ON public.shots
  FOR EACH ROW EXECUTE FUNCTION public.shots_unmark_game_started();

-- Check: games with a start time vs without (results-only games stay empty).
SELECT COUNT(started_at) AS with_start_time, COUNT(*) - COUNT(started_at) AS without
FROM public.games;
