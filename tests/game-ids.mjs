// The game list lives in several places: GAME_DEFS on the client, one file per game, and the
// server's SCORE_CAPS (which also defines the IDs the API accepts). Keep them identical.
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {GAME_IDS, SCORE_CAPS} from '../dist/server/games.js';

const js = 'dist/client/js/';
const sources = [js + 'core.js', ...readdirSync(js + 'games').map(f => js + 'games/' + f)];
const listed = sources.flatMap(f => [...readFileSync(f, 'utf8').matchAll(/\{\s*id:\s*'([a-z]+)',\s*icon:/g)].map(m => m[1]));
const files = readdirSync(js + 'games').map(f => f.replace(/\.js$/, ''));
const sorted = a => [...new Set(a)].sort();

assert.equal(listed.length, new Set(listed).size, 'no game is listed twice');
assert.deepEqual(sorted(listed), sorted(files), 'every listed game has a file, and every file is listed');
assert.deepEqual(sorted(GAME_IDS), sorted(listed), 'the server accepts exactly the listed games');
for (const id of GAME_IDS) assert.ok(Number.isSafeInteger(SCORE_CAPS[id]) && SCORE_CAPS[id] > 0, `${id} has a score cap`);
console.log(`game ids ok: ${listed.length} games`);
