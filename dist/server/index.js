import { HttpError, readJson, getSession, createSession, checkOrigin, rateLimit, secureResponse } from './security.js';
import { GAME_IDS, SCORE_CAPS } from './games.js';
const AVATARS = new Set(['🎮','🙂','🐣','🦊','🐱','🐶','🐼','🐸','🤖','👻','🧙','🥷','🐉','👑','👾','🚀','🐹','🐰','🐧','🐵','🐙','🦁','🦄','🦈','🦖','🧛','🧚','🌠','💠','🍉','🔨','🧩','🃏','⚔️','🛸']);

// A play token is valid this long after its round starts; it matches the durationMs limit.
const PLAY_TTL_MS = 86400000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

function cleanText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

async function getRankings(request, env) {
  const url = new URL(request.url);
  const type = cleanText(url.searchParams.get('type'), 16) || 'game';
  if (type === 'level' || type === 'points') {
    const order = type === 'level'
      ? 'level DESC, total_points DESC, updated_at ASC'
      : 'total_points DESC, level DESC, updated_at ASC';
    const result = await env.DB.prepare(
      `SELECT player_id, username, avatar, level, total_points, updated_at
       FROM player_profiles
       ORDER BY ${order}
       LIMIT 10`
    ).all();
    return json({
      type,
      rows: (result.results || []).map((row) => ({
        playerId: row.player_id,
        username: row.username,
        avatar: row.avatar,
        level: row.level,
        totalPoints: row.total_points,
        updatedAt: row.updated_at
      }))
    });
  }
  if (type === 'earned') {
    const result = await env.DB.prepare(
      `SELECT totals.player_id,
              COALESCE(profile.username, totals.username) AS username,
              COALESCE(profile.avatar, totals.avatar) AS avatar,
              totals.total_score,
              COALESCE(profile.updated_at, totals.last_played_at) AS updated_at
       FROM player_totals AS totals
       LEFT JOIN player_profiles AS profile ON profile.player_id = totals.player_id
       ORDER BY totals.total_score DESC, updated_at ASC
       LIMIT 10`
    ).all();
    return json({ type, rows: (result.results || []).map((row) => ({
      playerId: row.player_id, username: row.username, avatar: row.avatar,
      totalScore: row.total_score,
      updatedAt: row.updated_at
    })) });
  }
  if (type !== 'game') return json({ error: 'Unknown ranking type' }, 400);
  const gameId = cleanText(url.searchParams.get('gameId'), 32);
  const rulesVersion = Math.max(1, Math.min(100, Number(url.searchParams.get('rulesVersion')) || 1));
  if (!GAME_IDS.has(gameId)) return json({ error: 'Unknown game' }, 400);

  const result = await env.DB.prepare(
    `SELECT best.player_id,
            COALESCE(profile.username, best.username) AS username,
            COALESCE(profile.avatar, best.avatar) AS avatar,
            best.score, best.played_at
     FROM player_bests AS best
     LEFT JOIN player_profiles AS profile ON profile.player_id = best.player_id
     WHERE best.game_id = ? AND best.rules_version = ?
     ORDER BY best.score DESC, best.played_at ASC
     LIMIT 10`
  ).bind(gameId, rulesVersion).all();

  return json({
    rows: (result.results || []).map((row) => ({
      playerId: row.player_id,
      username: row.username,
      avatar: row.avatar,
      score: row.score,
      playedAt: row.played_at
    }))
  });
}

function parsePlayerProfile(body) {
  const playerId = cleanText(body.playerId, 80);
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const avatar = AVATARS.has(body.avatar) ? body.avatar : '🎮';
  const level = body.level;
  const totalPoints = body.totalPoints;
  const totalEarnedPoints = body.totalEarnedPoints === undefined ? totalPoints : body.totalEarnedPoints;
  if (
    playerId.length < 8 || username.length < 1 || username.length > 16 || /[<>\x00-\x1f\x7f]/.test(username) ||
    !Number.isInteger(level) || level < 1 || level > 1000 ||
    !Number.isSafeInteger(totalPoints) || totalPoints < 0 || totalPoints > 1000000000 ||
    !Number.isSafeInteger(totalEarnedPoints) || totalEarnedPoints < totalPoints || totalEarnedPoints > 1000000000
  ) return null;
  return { playerId, username, avatar, level, totalPoints, totalEarnedPoints, updatedAt: new Date().toISOString() };
}

function profileUpsert(env, profile, scoreId = null) {
  // A shared allowance across both write endpoints. Each point consumes 10 ms
  // of recovery time. Spending never refunds the allowance.
  const now = Date.now();
  const burst = 50000;
  return env.DB.prepare(
    `WITH previous AS (
       SELECT total_points, total_earned_points, growth_debt_until_ms FROM player_profiles WHERE player_id = ?1
     ), growth AS (
       SELECT MAX(0, ?5 - COALESCE((SELECT total_points FROM previous), 0),
                     ?6 - COALESCE((SELECT total_earned_points FROM previous), 0)) AS gain
     ), budget AS (
       SELECT MAX(?9, COALESCE((SELECT growth_debt_until_ms FROM previous), 0))
         + 10 * MAX(0, gain - COALESCE((SELECT score FROM scores WHERE id = ?8
                                       AND game_id IN ('blackjack','roulette','slot')), 0)) AS debt_until FROM growth
     )
     INSERT INTO player_profiles (player_id, username, avatar, level, total_points, total_earned_points, updated_at, growth_debt_until_ms)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, debt_until FROM budget
     WHERE debt_until <= ?9 + 10 * ?10 AND (?8 IS NULL OR EXISTS (SELECT 1 FROM scores WHERE id = ?8))
     ON CONFLICT(player_id) DO UPDATE SET
       username = excluded.username,
       avatar = excluded.avatar,
       level = MAX(player_profiles.level, excluded.level),
       total_points = excluded.total_points,
       total_earned_points = MAX(player_profiles.total_earned_points, excluded.total_earned_points),
       growth_debt_until_ms = excluded.growth_debt_until_ms,
       updated_at = excluded.updated_at`
  ).bind(profile.playerId, profile.username, profile.avatar, profile.level, profile.totalPoints, profile.totalEarnedPoints, profile.updatedAt, scoreId, now, burst);
}

async function savePlayerProfile(request, env, playerId) {
  const body = await readJson(request, 2048);
  body.playerId = playerId;
  const profile = parsePlayerProfile(body);
  if (!profile) return json({ error: 'Invalid profile' }, 400);
  const result = await profileUpsert(env, profile).run();
  if (!result.meta.changes) return json({ error: 'Point increase exceeds allowance' }, 422);
  return json({ ok: true }, 201);
}

async function saveScore(request, env, playerId) {
  const body = await readJson(request, 4096);
  body.playerId = playerId;
  const username = cleanText(body.username, 16);
  const avatar = AVATARS.has(body.avatar) ? body.avatar : '🎮';
  const gameId = cleanText(body.gameId, 32);
  const score = body.score;
  const rulesVersion = body.rulesVersion;
  const durationMs = body.durationMs;
  const won = body.won ? 1 : 0;
  const profile = parsePlayerProfile(body);

  if (
    playerId.length < 8 || username.length < 1 || /[<>]/.test(username) ||
    !GAME_IDS.has(gameId) || typeof body.won !== 'boolean' ||
    !Number.isSafeInteger(durationMs) || durationMs < 0 || durationMs > 86400000 ||
    !Number.isSafeInteger(score) || score < 0 ||
    score > (SCORE_CAPS[gameId] ?? 1000000) || !Number.isInteger(rulesVersion) ||
    rulesVersion !== 1 || !profile ||
    (gameId === 'quiz' && (score > 150 || score % 15 !== 0 || body.won !== (score >= 105))) ||
    (gameId === 'hangman' && (score > 120 || score % 20 !== 0 || body.won !== (score > 0)))
  ) {
    return json({ error: 'Invalid score' }, 400);
  }

  const playId = body.playId;
  if (typeof playId !== 'string' || !/^[a-f0-9]{32}$/.test(playId)) return json({ error: 'Play token required' }, 400);

  const id = crypto.randomUUID();
  const now = Date.now();
  const playedAt = new Date(now).toISOString();
  // One transaction: the score is inserted only while its play token is unused, belongs to
  // this player and game, and has not expired. The stored duration is the smaller of the
  // client's figure and the time the server saw since the token was issued.
  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO scores
        (id, player_id, username, avatar, game_id, score, won, played_at, duration_ms, rules_version)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, MIN(?, ? - started_at), ?
       FROM plays
       WHERE id = ? AND player_id = ? AND game_id = ? AND used_at IS NULL AND started_at > ?
         AND ? + (SELECT COALESCE(SUM(score), 0) FROM scores
                   WHERE player_id = ? AND game_id = ? AND played_at > ?) <= ?`
    ).bind(id, playerId, username, avatar, gameId, score, won, playedAt, durationMs, now, rulesVersion,
      playId, playerId, gameId, now - PLAY_TTL_MS, score, playerId, gameId,
      new Date(now - 60000).toISOString(), SCORE_CAPS[gameId] * 3),
    env.DB.prepare('UPDATE plays SET used_at = ? WHERE id = ? AND used_at IS NULL AND EXISTS (SELECT 1 FROM scores WHERE id = ?)')
      .bind(now, playId, id),
    env.DB.prepare(
      `INSERT INTO player_bests (player_id, game_id, rules_version, score, played_at, username, avatar)
       SELECT player_id, game_id, rules_version, score, played_at, username, avatar FROM scores WHERE id = ?
       ON CONFLICT(player_id, game_id, rules_version) DO UPDATE SET
         score = excluded.score, played_at = excluded.played_at,
         username = excluded.username, avatar = excluded.avatar
       WHERE excluded.score > player_bests.score`
    ).bind(id),
    env.DB.prepare(
      `INSERT INTO player_totals (player_id, total_score, last_played_at, username, avatar)
       SELECT player_id, score, played_at, username, avatar FROM scores WHERE id = ?
       ON CONFLICT(player_id) DO UPDATE SET
         total_score = player_totals.total_score + excluded.total_score,
         last_played_at = excluded.last_played_at,
         username = excluded.username, avatar = excluded.avatar`
    ).bind(id),
    profileUpsert(env, profile, id)
  ]);
  if (!results[0]?.meta?.changes) {
    const eligible = await env.DB.prepare('SELECT id FROM plays WHERE id = ? AND player_id = ? AND game_id = ? AND used_at IS NULL AND started_at > ?')
      .bind(playId, playerId, gameId, now - PLAY_TTL_MS).first();
    if (eligible) return json({ error: 'Score growth limit reached' }, 429);
    return json({ error: 'Play token invalid or already used' }, 409);
  }

  return json({ ok: true }, 201);
}

async function createPlay(request, env, playerId) {
  const body = await readJson(request, 256);
  const gameId = cleanText(body.gameId, 32);
  if (!GAME_IDS.has(gameId)) return json({ error: 'Unknown game' }, 400);
  const playId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM plays WHERE started_at <= ?').bind(now - PLAY_TTL_MS),
    env.DB.prepare('INSERT INTO plays (id, player_id, game_id, started_at) VALUES (?, ?, ?, ?)')
      .bind(playId, playerId, gameId, now)
  ]);
  return json({ playId }, 201);
}

async function route(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname.startsWith('/api/')) {
        await rateLimit(env.API_LIMITER, 'ip:' + (request.headers.get('cf-connecting-ip') || 'local'));
      }
      let session;
      if (request.method === 'POST' && url.pathname.startsWith('/api/')) {
        checkOrigin(request);
        if (url.pathname === '/api/session') {
          await rateLimit(env.SESSION_LIMITER, 'ip:' + (request.headers.get('cf-connecting-ip') || 'local'));
          await readJson(request, 128);
          return await createSession(request, env);
        }
        session = await getSession(request, env);
        if (!session) throw new HttpError(401, 'Session required');
        await rateLimit(url.pathname === '/api/play' ? env.PLAY_LIMITER : env.WRITE_LIMITER, session.player_id);
      }
      if (request.method === 'GET' && url.pathname === '/api/rankings') {
        return await getRankings(request, env);
      }
      if (request.method === 'POST' && url.pathname === '/api/scores') {
        return await saveScore(request, env, session.player_id);
      }
      if (request.method === 'POST' && url.pathname === '/api/play') {
        return await createPlay(request, env, session.player_id);
      }
      if (request.method === 'POST' && url.pathname === '/api/profile') {
        return await savePlayerProfile(request, env, session.player_id);
      }
      if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
      return await env.ASSETS.fetch(request);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error('Request failed', {path: new URL(request.url).pathname});
      return json({ error: 'Server error' }, 500);
    }
}

export default {
  async fetch(request, env) { return secureResponse(await route(request, env), request); }
};
