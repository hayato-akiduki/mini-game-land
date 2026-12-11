import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const playerSessions = sqliteTable('player_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  playerId: text('player_id').notNull().unique(),
  expiresAt: integer('expires_at').notNull(),
}, (table) => [index('idx_player_sessions_expiry').on(table.expiresAt)]);

export const scores = sqliteTable(
  'scores',
  {
    id: text('id').primaryKey(),
    playerId: text('player_id').notNull(),
    username: text('username').notNull(),
    avatar: text('avatar').notNull().default('🎮'),
    gameId: text('game_id').notNull(),
    score: integer('score').notNull(),
    won: integer('won', { mode: 'boolean' }).notNull().default(false),
    playedAt: text('played_at').notNull(),
    durationMs: integer('duration_ms').notNull().default(0),
    rulesVersion: integer('rules_version').notNull().default(1),
  },
  (table) => [
    index('idx_scores_game_rules_score').on(
      table.gameId,
      table.rulesVersion,
      table.score,
    ),
    index('idx_scores_player_game').on(table.playerId, table.gameId),
    index('idx_scores_player_game_time').on(table.playerId, table.gameId, table.playedAt),
  ],
);

export const playerProfiles = sqliteTable(
  'player_profiles',
  {
    playerId: text('player_id').primaryKey(),
    username: text('username').notNull(),
    avatar: text('avatar').notNull().default('🎮'),
    level: integer('level').notNull().default(1),
    totalPoints: integer('total_points').notNull().default(0),
    totalEarnedPoints: integer('total_earned_points').notNull().default(0),
    growthDebtUntilMs: integer('growth_debt_until_ms').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_player_profiles_level').on(table.level, table.totalPoints),
    index('idx_player_profiles_points').on(table.totalPoints, table.level),
  ],
);

export const plays = sqliteTable('plays', {
  id: text('id').primaryKey(),
  playerId: text('player_id').notNull(),
  gameId: text('game_id').notNull(),
  startedAt: integer('started_at').notNull(),
  usedAt: integer('used_at'),
}, (table) => [index('idx_plays_started').on(table.startedAt)]);

export const playerBests = sqliteTable('player_bests', {
  playerId: text('player_id').notNull(),
  gameId: text('game_id').notNull(),
  rulesVersion: integer('rules_version').notNull(),
  score: integer('score').notNull(),
  playedAt: text('played_at').notNull(),
  username: text('username').notNull(),
  avatar: text('avatar').notNull().default('🎮'),
}, (table) => [
  primaryKey({ columns: [table.playerId, table.gameId, table.rulesVersion] }),
  index('idx_player_bests_rank').on(table.gameId, table.rulesVersion, table.score.desc(), table.playedAt),
]);

export const playerTotals = sqliteTable('player_totals', {
  playerId: text('player_id').primaryKey(),
  totalScore: integer('total_score').notNull(),
  lastPlayedAt: text('last_played_at').notNull(),
  username: text('username').notNull(),
  avatar: text('avatar').notNull().default('🎮'),
}, (table) => [index('idx_player_totals_rank').on(table.totalScore.desc(), table.lastPlayedAt)]);
