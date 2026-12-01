
// GAME 2: REACTION
games.reaction = function(el) {
  let state = 'idle', t0, timer, results = [], round = 0, maxRound = 5;
  function render(msg, cls) {
    el.innerHTML = `
      <div class="game-header"><h2>⚡ 反応速度テスト</h2><p>${round}/${maxRound}回</p></div>
      <div id="reaction-area" class="${cls||''}" role="button" tabindex="0" aria-live="assertive">${msg}</div>
      <p class="kbd-hint center mt"><kbd>Space</kbd>／<kbd>Enter</kbd> でも反応できます</p>
      <div id="reaction-results" style="margin-top:14px"></div>`;
    document.getElementById('reaction-area').onclick = click;
    showResults();
  }
  function showResults() {
    if (!results.length) return;
    const div = document.getElementById('reaction-results');
    if (!div) return;
    const avg = Math.round(results.reduce((a,b)=>a+b,0)/results.length);
    div.innerHTML = `<div class="result-box"><p>平均: <strong style="color:var(--accent2);font-size:22px">${avg}ms</strong></p><p style="margin-top:6px">${results.map(r=>r+'ms').join(' / ')}</p></div>`;
  }
  function next() {
    if (round >= maxRound) {
      const avg = Math.round(results.reduce((a,b)=>a+b,0)/results.length);
      const score = Math.max(10, Math.round(3000/avg * 50));
      state = 'finished';
      const details = `<p>平均 <strong>${avg}ms</strong> ／ 最速 <strong>${Math.min(...results)}ms</strong></p>
        <p>1〜5回目：${results.map(ms => ms + 'ms').join(' / ')}</p>`;
      if (resultSession?.gameId === 'reaction') resultSession.detailHtml = details;
      const xp = recordWin('reaction', score);
      el.innerHTML = `<div class="game-header"><h2>⚡ 結果</h2></div>
        <div class="result-box">${details}<div class="xp-gain">+${xp} XP</div>
        <button class="btn mt" onclick="startGame('reaction')">もう一度</button></div>`;
      return;
    }
    state = 'wait'; render('待って...', 'wait');
    timer = gameDelay(() => { state = 'go'; t0 = Date.now(); render('今！', 'go'); }, 1500 + Math.random()*2500);
  }
  function click() {
    if (state === 'idle') { next(); }
    else if (state === 'wait') {
      state = 'feedback';
      clearTimeout(timer);
      gameTimeouts.delete(timer);
      render('フライング！', 'wait');
      gameDelay(next,800);
    }
    else if (state === 'go') {
      const ms = Date.now()-t0; results.push(ms); round++;
      state = 'feedback'; render(`${ms}ms！`, ''); gameDelay(next,800);
    }
  }
  // Space/Enter anywhere counts as a tap, so keyboard players react as fast as mouse players.
  onGameKey((key,e)=>{if(key!==' '&&key!=='Enter')return false;if(!e.repeat&&document.getElementById('reaction-area'))click();return true;});
  if(typeof setGamePause==='function')setGamePause(el,{
    pause(){
      if (!['wait','go','feedback'].includes(state)) return false;
      clearGameTimeouts();
      state = 'paused';
      render('一時停止中','');
      return true;
    },
    resume(){
      if (state === 'paused') next();
    }
  });
  render('クリック・タップ・Spaceでスタート', '');
};
