const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const E=require('../lib/engine.cjs');
const script=fs.readFileSync(path.join(__dirname,'../practice.js'),'utf8');
function practice(storage=new Map()){
  const localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
  const context={ElectionEngine:E,console,localStorage};
  context.window=context;
  vm.runInNewContext(script,context);
  const request=async(op,data)=>(await context.ElectionPractice.request(op,data)).state;
  return {request,act:action=>request('act',{action}),choose:context.ElectionPractice.chooseAction,localStorage};
}

test('practice accepts numeric form input, keeps the original names and allocates unique bot seats',async()=>{
  const {request}=practice();
  const small=await request('create',{participants:'6'});
  assert.equal(small.players.map(p=>p.name).join(','),'أنت,بدر,فيصل,نورة,فهد,ريم');
  for(const n of [3,7,13,50,128]){
    const view=await request('create',{participants:String(n),name:'بدر 2'});
    assert.equal(view.players.length,n);
    assert.equal(new Set(view.players.map(p=>p.name)).size,n);
    assert.equal(new Set(view.players.map(p=>p.id)).size,n);
  }
});

test('manual practice keeps the human selections, fills the remaining seats and restores the game',async()=>{
  const storage=new Map(),{request,act}=practice(storage);
  await request('create',{participants:48,name:'فيصل'});
  const setup=await act({type:'setDistrictMode',districtMode:'manual'});
  const picked=setup.districtCatalog.slice(-setup.districtLimit).map(r=>r.id);
  const ready=await act({type:'districts',districts:picked});
  assert(ready.districtReady);
  assert.equal(ready.players[0].regions.map(r=>r.id).join(','),picked.join(','));
  assert(ready.players.every(p=>p.regions.length===ready.districtLimit));
  assert.equal(new Set(ready.players.flatMap(p=>p.regions.map(r=>r.id))).size,48*ready.districtLimit);
  const started=await act({type:'start',first:ready.me});
  const restored=await practice(storage).request('get');
  assert.equal(restored.phase,'playing');
  assert.equal(restored.players.length,48);
  assert.equal(restored.players[0].regions.map(r=>r.id).join(','),picked.join(','));
  assert.equal(restored.hand.map(c=>c.id).join(','),started.hand.map(c=>c.id).join(','));
});

test('random practice lets a newly added bot take the opening turn',async()=>{
  const storage=new Map(),{request,act}=practice(storage);
  await request('create',{participants:'30',difficulty:'hard'});
  await act({type:'setDistrictMode',districtMode:'random'});
  const started=await act({type:'start',first:'bot-28'});
  assert.equal(started.turn,'bot-28');
  assert(started.players.every(p=>p.handCount>=5));
  const revision=()=>JSON.parse(storage.get('laylat-practice-v2')).gameRevision;
  const initial=revision();
  await request('get');
  assert(revision()>initial);
});

test('invalid, impractical, and quota-exceeding practice requests preserve the previous save',async()=>{
  const storage=new Map(),{request,localStorage}=practice(storage);
  await request('create',{participants:10});
  const previous=storage.get('laylat-practice-v2');
  for(const participants of ['','abc',2,4.5,Infinity,1e12,Number.MAX_VALUE]){
    await assert.rejects(request('create',{participants}),{status:422});
  }
  localStorage.setItem=()=>{throw Object.assign(new Error('Full'),{name:'QuotaExceededError'});};
  await assert.rejects(request('create',{participants:30}),{status:422});
  assert.equal(storage.get('laylat-practice-v2'),previous);
  assert.equal((await request('get')).players.length,10);
});

function table(first=0,n=6){
  const players=Array.from({length:n},(_,i)=>({id:i?'bot-'+i:'practice-player',name:'مرشح '+i,role:'player'}));
  const s={mode:'auto',practice:true,phase:'lobby',players,host:{id:players[0].id},judge:{id:'auto',role:'judge',auto:true},
    format:'quick',dealRule:'balanced',districtMode:'random',deckProfile:'balanced',swapRule:'balanced',gameRevision:0};
  E.normalize(s);
  E.start(s,s.host,{first:players[first].id});
  let id=0;
  const card=(key,value)=>({id:'fixture-'+(++id),key,value});
  for(const p of players)p.hand=[];
  const score=(p,...values)=>values.forEach((value,index)=>{p.regions[index].cards=[card('vote',value)];});
  const play=(source,key,target)=>{
    const c=card(key);source.hand.push(c);
    E.act(s,source,{type:'play',turnId:s.turnId,card:c.id,region:source.regions[0].id,target:target.id});
  };
  const {choose}=practice();
  const decide=(p,difficulty)=>choose(E.view(s,p),difficulty);
  const act=(p,type)=>{
    const a=decide(p);
    assert.equal(a?.type,type);
    E.act(s,p,a);
    return a;
  };
  return {s,players,card,score,play,decide,act};
}

test('bots decline low offers from leaders without paying an intervention card',()=>{
  const {s,players:[a,b],card,score,play,act}=table();
  score(a,20,250,180);score(b,180);
  b.hand=[card('breakSwap')];
  play(a,'swap',b);act(b,'decline');
  assert.equal(s.pending,null);
  assert.equal(b.hand.length,1);
});

test('an accepted deal protects a district bonus instead of locking the highest total',()=>{
  const {s,players:[a,b],score,play,act}=table();
  [0,1,2,5].forEach((id,i)=>{b.regions[i].id=id;});
  // Give all other regions unique IDs, independent of the random draw.
  for(const [i,p] of s.players.entries())if(p!==b)p.regions.forEach((r,j)=>{r.id=10+4*i+j;});
  score(a,120);score(b,60,180,120,120);
  play(a,'swap',b);
  assert.equal(E.view(s,b).players[1].districtBonus,60);
  assert.equal(act(b,'accept').region,b.regions[3].id);
  assert.equal(E.view(s,b).players[1].districtBonus,60);
});

test('bots seek a useful partner, redirect a front-runner and respect the exclusion',()=>{
  const {s,players:[a,b,c],card,score,play,decide,act}=table();
  score(a,120);score(b,180);score(c,120);
  a.hand=[card('swap')];
  assert.equal(decide(a).target,c.id);
  const redirect=card('redirectSwap');
  c.hand=[card('breakSwap'),redirect];
  play(a,'swap',b);
  assert.equal(decide(c),null);
  act(b,'accept');
  assert.equal(act(c,'intervene').card,redirect.id);
  assert.equal(s.pending.kind,'redirect');
  assert.equal(act(a,'redirect').target,c.id);
  act(c,'accept');
  assert.equal(s.pending,null);
});

test('bots save a counter on a harmless deal but break a deal that rewards the leader',()=>{
  for(const threatened of [true,false]){
    const {s,players:[a,b,c,d],card,score,play,act}=table();
    score(a,180);score(b,120);score(c,80);if(!threatened)score(d,250,200);
    c.hand=[card('breakSwap')];play(a,'swap',b);act(b,'accept');
    act(c,threatened?'intervene':'pass');
    assert.equal(s.pending,null);
    assert.equal(a.regions[0].locked,!threatened);
  }
});

test('aid protects a weaker candidate and tracks a change of sides in the same chain',()=>{
  const {s,players:[a,b,c,d],card,score,play,act}=table();
  score(a,250);score(b,40);score(c,80);
  c.hand=[card('aid')];d.hand=[card('aid')];
  play(a,'rest',b);
  assert.equal(act(c,'respond').side,b.id);
  act(d,'pass');
  assert.equal(s.pending,null);
  assert(!b.rest);
});

test('a 12-seat practice poll shows the human the new counter window before the next bot intervenes',async()=>{
  const {s,players:[me,a,b,c],card,score,play}=table(1,12);
  score(a,180);score(b,120);score(c,80);
  me.hand=[card('breakSwap')];c.hand=[card('breakSwap')];
  play(a,'swap',b);
  const storage=new Map([['laylat-practice-v2',JSON.stringify(s)]]);
  const {request}=practice(storage);
  const view=await request('get');
  assert.equal(view.pending?.accepted,true);
  assert(view.choices.some(c=>c.type==='intervene'));
});
