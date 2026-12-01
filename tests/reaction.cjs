const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../dist/client/js/games/reaction.js'), 'utf8');
const timers = new Set();
const area = {}, screen = {}, resultSession = {gameId: 'reaction'};
let now = 1000, pause, key, wins = 0;
const context = {
  games: {}, resultSession, Date: {now: () => now},
  document: {getElementById: () => area},
  gameTimeouts: timers,
  gameDelay(fn) { timers.add(fn); return fn; },
  clearTimeout(fn) { timers.delete(fn); },
  clearGameTimeouts() { timers.clear(); },
  setGamePause(el, handlers) { pause = handlers; },
  onGameKey(handler) { key = handler; },
  recordWin() { wins++; return 10; }
};
function advance() {
  assert.equal(timers.size, 1);
  const [fn] = timers;
  timers.delete(fn);
  fn();
}
vm.runInNewContext(source, context);
context.games.reaction(screen);
area.onclick(); // Start, then tap too early.
area.onclick();
key('Enter', {});
area.onclick();
advance();
assert.match(screen.innerHTML, /待って/);
for (const ms of [200, 180, 220, 250, 150]) {
  advance();
  assert.match(screen.innerHTML, /今！/);
  now += ms;
  key(' ', {});
  area.onclick();
  key('Enter', {});
  if (ms === 180) {
    assert.equal(pause.pause(), true);
    area.onclick();
    assert.equal(timers.size, 0);
    pause.resume();
  } else {
    advance();
  }
}
assert.equal(wins, 1);
assert.equal(timers.size, 0);
assert.match(resultSession.detailHtml, /平均 <strong>200ms/);
assert.match(resultSession.detailHtml, /最速 <strong>150ms/);
assert.match(resultSession.detailHtml, /200ms \/ 180ms \/ 220ms \/ 250ms \/ 150ms/);
