// Migration 0004 must fill the ranking tables from scores recorded before it existed.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, readdirSync} from 'node:fs';

const db = new DatabaseSync(':memory:');
const files = readdirSync('drizzle').filter(x => x.endsWith('.sql')).sort();
const [later, earlier] = [files.filter(f => f >= '0004'), files.filter(f => f < '0004')];
for (const f of earlier) db.exec(readFileSync('drizzle/' + f, 'utf8'));
const add = db.prepare('INSERT INTO scores (id, player_id, username, avatar, game_id, score, played_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
add.run('1', 'a', 'old', '🎮', 'memory', 100, '2026-01-01');
add.run('2', 'a', 'new', '🐱', 'memory', 300, '2026-01-02');
add.run('3', 'a', 'new', '🐱', 'hangman', 50, '2026-01-03');
add.run('4', 'b', 'bee', '🐶', 'memory', 300, '2026-01-04');
for (const f of later) db.exec(readFileSync('drizzle/' + f, 'utf8'));

const bests = db.prepare("SELECT player_id, score, played_at FROM player_bests WHERE game_id = 'memory' ORDER BY score DESC, played_at").all();
assert.deepEqual(bests.map(r => [r.player_id, r.score]), [['a', 300], ['b', 300]]);
const a = db.prepare("SELECT * FROM player_totals WHERE player_id = 'a'").get();
assert.equal(a.total_score, 450); assert.equal(a.last_played_at, '2026-01-03'); assert.equal(a.username, 'new');
// The ranking backfill itself is safe to repeat after subsequent schema changes.
db.exec(readFileSync('drizzle/0004_play_tokens_and_ranking_tables.sql', 'utf8'));
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM player_bests').get().n, 3);
console.log('migration backfill ok');
