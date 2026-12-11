ALTER TABLE player_profiles ADD COLUMN growth_debt_until_ms INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX idx_scores_player_game_time ON scores (player_id, game_id, played_at);
