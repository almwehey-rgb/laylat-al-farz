const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const E=require('../lib/engine.cjs');
const script=fs.readFileSync(path.join(__dirname,'../practice.js'),'utf8');
function practice(storage=new Map(),random){
  const localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
  const context={ElectionEngine:E,console,localStorage};
  if(random)context.Math=Object.assign(Object.create(Math),{random});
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

function table(first=0,n=6,parallel=false){
  const players=Array.from({length:n},(_,i)=>({id:i?'bot-'+i:'practice-player',name:'مرشح '+i,role:'player'}));
  const s={mode:'auto',practice:true,phase:'lobby',players,host:{id:players[0].id},judge:{id:'auto',role:'judge',auto:true},
    format:'quick',parallel,dealRule:'balanced',districtMode:'random',deckProfile:'balanced',swapRule:'balanced',gameRevision:0};
  E.normalize(s);
  E.start(s,s.host,{first:players[first].id});
  if(s.pending?.kind==='rally')E.tick(s,s.pending.deadline);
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
  score(a,20,250,180,60);score(b,180);
  b.hand=[card('breakSwap')];
  play(a,'swap',b);act(b,'decline');
  assert.equal(s.pending,null);
  assert.equal(b.hand.length,1);
});

test('an accepted deal protects a district bonus instead of locking the highest total',()=>{
  const {s,players:[a,b],card,score,play,act}=table();
  [0,1,2,5].forEach((id,i)=>{b.regions[i].id=id;});
  // Give all other regions unique IDs, independent of the random draw.
  for(const [i,p] of s.players.entries())if(p!==b)p.regions.forEach((r,j)=>{r.id=10+4*i+j;});
  score(a,60);a.regions[0].cards.push(card('vote',60));score(b,60,180,120,120);
  play(a,'swap',b);
  assert.equal(E.view(s,b).players[1].districtBonus,60);
  assert.equal(act(b,'accept').region,b.regions[3].id);
  assert.equal(E.view(s,b).players[1].districtBonus,60);
});

test('bots seek a useful partner, redirect a front-runner and respect the exclusion',()=>{
  const {s,players:[a,b,c],card,score,play,decide,act}=table();
  score(a,120);score(b,60,60);score(c,120);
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
  score(a,120,120);score(b,40);score(c,80);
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

test('bot attack and fee ties are not resolved by lobby position',()=>{
  const {s,players:[a,b,c,d,e],score,card}=table();
  for(const target of [b,c,d,e])score(target,100);
  const first=practice(new Map(),()=>0.999).choose,last=practice(new Map(),()=>0).choose;
  a.hand=[card('burn100')];
  const attack=E.view(s,a);
  assert.equal(first(attack).target,b.id);
  assert.equal(last(attack).target,e.id);
  a.hand=[card('fee')];
  const fee=E.view(s,a);
  assert(!first(fee).targets.includes(e.id));
  assert(!last(fee).targets.includes(b.id));
});
test('bots estimate threats, fees, steals and swaps without accessing hidden votes or totals',()=>{
  const {choose}=practice(new Map(),()=>0.999);
  const hidden=()=>{throw new Error('bot read a private field');};
  const me={id:'me',regions:[{id:0,score:120,votes:[120]},{id:1,score:0,votes:[]}],boardScore:120};
  const others=[1,2,3,4].map(n=>({
    id:'p'+n,scoreHidden:true,handCount:4,get boardScore(){return hidden();},get districtBonus(){return hidden();},
    regions:[{id:n,voteCount:n,double:n===3,get votes(){return hidden();},get score(){return hidden();}}]
  }));
  const target={name:'target',options:others.map(p=>({value:p.id}))};
  const view={me:me.id,players:[me,...others],hand:[{key:'joker',id:'j'}],choices:[]};
  const play=(as,...fields)=>{view.choices=[{type:'play',card:'j',as,fields},{type:'end',fields:[]}];};
  play('burn100',target);
  assert.equal(choose(view).target,'p3');
  play('fee',{...target,name:'targets',multiple:true,max:3});
  assert.deepEqual(Array.from(choose(view).targets),['p3','p4','p2']);
  play('swap',target,{name:'region',options:[{value:0}]});
  assert.equal(choose(view).target,'p2');
  others[2].regions[0].locked=true;
  play('steal',target);
  assert.equal(choose(view).target,'p4');
  view.pending={kind:'steal'};
  view.choices=[{type:'steal',fields:[{name:'region',options:[{value:1},{value:4}]}]}];
  assert.equal(choose(view).region,4);
});
test('a reflected burn picks one face-down card and lets the engine complete the amount',()=>{
  const {s,players:[a,b],card,score,play,act}=table();
  score(a,60,60,60);score(b,100);
  b.hand=[card('reverse')];
  play(a,'burn100',b);
  act(b,'respond');
  const view=E.view(s,b);
  assert.equal(view.choices[0].fields[0].blind,true);
  assert.equal(act(b,'burnVotes').cards.length,1);
  assert.equal(s.pending,null);
  assert.equal(a.regions.flatMap(r=>r.cards).length,1);
});
test('rally decisions include the live pending ID, complete district bonuses and skip zero-only placements',()=>{
  const {choose}=practice();
  const regions=[{id:0,score:80,group:1},{id:1,score:80,group:2},{id:2,score:0,group:3}];
  const card={id:'a',key:'vote',value:60};
  const options=regions.map(r=>({value:r.id}));
  const view={pending:{kind:'rally',mine:false},me:'b',hand:[card],players:[{id:'b',regions,districtBonus:0}],
    choices:[{type:'rally',card:card.id,fields:[{name:'region',options}],pendingId:'rally-id'},
      {type:'rallyPass',fields:[],pendingId:'rally-id'}]};
  const move=choose(view);
  assert.equal(move.region,2);
  assert.equal(move.pendingId,'rally-id');
  card.value=0;
  assert.equal(choose(view).type,'rallyPass');
  card.key='double';delete card.value;
  regions[0].score=240;
  assert.equal(choose(view).region,0);
  view.pending.mine=true;
  assert.equal(choose(view),null);
});
test('parallel bots commit once each, persist their hidden plays and wait for the human after refresh',async()=>{
  const storage=new Map(),client=practice(storage);
  const initial=await client.request('create',{participants:12,name:'تركي'});
  await client.act({type:'setDistrictMode',districtMode:'random'});
  const opening=await client.act({type:'start',first:initial.me});
  assert.equal(opening.pending.kind,'rally');
  assert.equal(opening.pending.mine,false);
  assert.equal(opening.turn,null);
  const saved=()=>JSON.parse(storage.get('laylat-practice-v2'));
  const start=saved().gameRevision;
  let view=opening;
  for(let i=0;i<12&&view.pending.submitted<11;i++)view=await client.request('get');
  assert.equal(view.pending.submitted,11);
  assert.equal(saved().gameRevision,start+11);
  assert(view.players.every(p=>p.id===view.me?p.boardScore===0:
    p.scoreHidden&&p.boardScore===undefined&&p.regions.every(r=>r.voteCount===0)));
  const restored=practice(storage);
  view=await restored.request('get');
  assert.equal(saved().gameRevision,start+11);
  assert.equal(view.pending.submitted,11);
  const choice=restored.choose(view);
  assert.equal(choice.type,'rally');
  const revealed=await restored.act(choice);
  assert.equal(revealed.turn,initial.me);
  assert.equal(revealed.pending,null);
  assert(revealed.players.every(p=>p.id===revealed.me?p.boardScore>0:
    p.scoreHidden&&p.boardScore===undefined&&p.regions.some(r=>r.voteCount>0)));
  assert.equal(revealed.moves,2);
  assert.equal(saved().gameRevision,start+12);
});
test('parallel practice preserves the live human counter on each poll and on reload',async()=>{
  const {s,players:[me,a,b,c],score,card,play}=table(1,12,true);
  // Exercise the accelerated polling mode on a reproducible, accepted offer.
  score(a,180);score(b,120);score(c,80);
  me.hand=[card('breakSwap')];c.hand=[card('breakSwap')];
  play(a,'swap',b);
  const storage=new Map([['laylat-practice-v2',JSON.stringify(s)]]);
  const client=practice(storage);
  const view=await client.request('get');
  const reply=view.choices.find(c=>c.type==='intervene');
  assert(reply);
  for(const poll of [client,practice(storage)]){
    const next=await poll.request('get');
    assert.equal(next.pending.deadline,view.pending.deadline);
    assert(next.choices.some(c=>c.type==='intervene'&&c.pendingId===reply.pendingId));
  }
  assert.equal(JSON.parse(storage.get('laylat-practice-v2')).gameRevision,1);
});
