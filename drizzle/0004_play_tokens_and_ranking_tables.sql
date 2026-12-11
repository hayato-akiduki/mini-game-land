-- One-use play tokens: issued when a round starts, consumed by the score it produces.
CREATE TABLE IF NOT EXISTS plays (
  id text PRIMARY KEY NOT NULL,
  player_id text NOT NULL,
  game_id text NOT NULL,
  started_at integer NOT NULL,
  used_at integer
);
CREATE INDEX IF NOT EXISTS idx_plays_started ON plays (started_at);
--> statement-breakpoint
-- Each player's best score per game, kept up to date on every submission so the
-- per-game ranking reads at most a few rows instead of scanning every score.
CREATE TABLE IF NOT EXISTS player_bests (
  player_id text NOT NULL,
  game_id text NOT NULL,
  rules_version integer NOT NULL,
  score integer NOT NULL,
  played_at text NOT NULL,
  username text NOT NULL,
  avatar text NOT NULL DEFAULT '🎮',
  PRIMARY KEY (player_id, game_id, rules_version)
);
CREATE INDEX IF NOT EXISTS idx_player_bests_rank ON player_bests (game_id, rules_version, score DESC, played_at);
--> statement-breakpoint
-- Sum of every recorded score per player, for the "earned" ranking.
CREATE TABLE IF NOT EXISTS player_totals (
  player_id text PRIMARY KEY NOT NULL,
  total_score integer NOT NULL,
  last_played_at text NOT NULL,
  username text NOT NULL,
  avatar text NOT NULL DEFAULT '🎮'
);
CREATE INDEX IF NOT EXISTS idx_player_totals_rank ON player_totals (total_score DESC, last_played_at);
--> statement-breakpoint
INSERT OR IGNORE INTO player_bests (player_id, game_id, rules_version, score, played_at, username, avatar)
SELECT player_id, game_id, rules_version, score, played_at, username, avatar
FROM (
  SELECT *, ROW_NUMBER() OVER (
    PARTITION BY player_id, game_id, rules_version ORDER BY score DESC, played_at ASC
  ) AS rn
  FROM scores
)
WHERE rn = 1;
--> statement-breakpoint
INSERT OR IGNORE INTO player_totals (player_id, total_score, last_played_at, username, avatar)
SELECT player_id, SUM(score), MAX(played_at), username, avatar
FROM scores
GROUP BY player_id;
