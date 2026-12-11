// Online results are sent with a one-use play token, kept for retry on passing failures
// (offline, 429, 5xx) and dropped when the server rejects them.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {clientRoot}=require('./client-html.cjs');
const core=fs.readFileSync(path.join(clientRoot,'js/core.js'),'utf8');
const block=core.slice(core.indexOf('// Online scores.'),core.indexOf("if(typeof window!=='undefined'&&window.addEventListener)window.addEventListener('online'"));
assert.ok(block.length>500,'queue code found');
assert.match(core,/activeGameStartedAt=Date\.now\(\);requestPlayToken\(name\);/,'a round requests its token when the game starts');
assert.match(fs.readFileSync(path.join(clientRoot,'js/main.js'),'utf8'),/flushScoreQueue\(\)/,'queued results are retried at startup');

function setup(){
  const store={},posts=[],toasts=[],timers=[];let tokenN=0,responder=()=>({ok:true});
  const ctx={
    localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];}},
    setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout(){},
    showToast:(m)=>toasts.push(m),renderLocalRanking(){},rankingMode:'game',rankingGame:'memory',
    buildScoreSubmission:e=>({gameId:e.gameId,score:e.score,level:1}),buildProfileSubmission:()=>({level:9}),
    async onlinePost(url,body){
      posts.push([url,body]);
      if(url==='/api/play')return {json:async()=>({playId:'t'+(++tokenN)})};
      const r=responder(body);if(r.ok)return r;const e=new Error('x');e.status=r.status;throw e;
    }
  };
  vm.createContext(ctx);vm.runInContext(block,ctx);
  return {ctx,store,posts,toasts,timers,respond:f=>{responder=f;},queue:()=>vm.runInContext('loadScoreQueue()',ctx)};
}

(async()=>{
  // Success: the round's token is used once, the next round gets a fresh one, profile is current.
  let t=setup();
  t.ctx.requestPlayToken('memory');
  await t.ctx.submitOnlineScore({gameId:'memory',score:10});
  const scorePosts=t.posts.filter(p=>p[0]==='/api/scores');
  assert.equal(scorePosts.length,1);assert.equal(scorePosts[0][1].playId,'t1');assert.equal(scorePosts[0][1].level,9);
  assert.equal(t.posts.filter(p=>p[0]==='/api/play').length,2,'a fresh token is fetched for the next round');
  assert.equal(t.queue().length,0);

  // Passing failure: kept, retried on a timer, one toast; succeeds later.
  t=setup();t.respond(()=>({ok:false,status:503}));
  t.ctx.requestPlayToken('memory');
  await t.ctx.submitOnlineScore({gameId:'memory',score:20});
  assert.equal(t.queue().length,1);assert.equal(t.toasts.length,1);assert.equal(t.timers.at(-1).ms,60000);
  t.ctx.requestPlayToken('memory');t.respond(()=>({ok:false}));
  await t.ctx.submitOnlineScore({gameId:'memory',score:30});
  assert.equal(t.queue().length,2,'offline results pile up in order');
  t.respond(()=>({ok:true}));await t.ctx.flushScoreQueue();
  assert.equal(t.queue().length,0);
  assert.deepEqual(t.posts.filter(p=>p[0]==='/api/scores').slice(-2).map(p=>p[1].score),[20,30]);

  // Rejection (used/expired token): dropped, the rest of the queue still goes out.
  t=setup();
  t.store.minigameland_score_queue=JSON.stringify([{gameId:'memory',score:1,playId:'old'},{gameId:'memory',score:2,playId:'new'}]);
  t.respond(b=>b.playId==='old'?{ok:false,status:409}:{ok:true});
  await t.ctx.flushScoreQueue();
  assert.equal(t.queue().length,0);assert.equal(t.posts.at(-1)[1].playId,'new');

  // No token (offline at round start): not queued, the player is told.
  t=setup();t.ctx.onlinePost=async()=>{throw new Error('offline');};
  vm.runInContext('playTokens.memory=null',t.ctx);
  await t.ctx.submitOnlineScore({gameId:'memory',score:5});
  assert.equal(t.queue().length,0);assert.equal(t.toasts.length,1);

  // The queue is capped.
  t=setup();t.respond(()=>({ok:false,status:429}));
  for(let i=0;i<55;i++){t.ctx.requestPlayToken('memory');await t.ctx.submitOnlineScore({gameId:'memory',score:i});}
  assert.equal(t.queue().length,50);assert.equal(t.queue()[0].score,5);
  console.log('score queue ok');
})().catch(e=>{console.error(e);process.exit(1);});
