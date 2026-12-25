const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const E=require('../lib/engine.cjs');
const ctx={ElectionEngine:E,console,Math};ctx.window=ctx;
vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'../practice.js'),'utf8'),ctx);
const choose=ctx.ElectionPractice.chooseAction;
function game(n,format,profile='balanced'){
 const ps=Array.from({length:n},(_,i)=>({id:'p'+i,name:'P'+i,role:'player'}));
 const s={phase:'lobby',mode:'auto',host:ps[0],judge:{id:'auto',name:'Auto'},players:ps,format,deckProfile:profile,dealRule:'balanced',districtMode:'random',swapRule:'balanced'};
 E.normalize(s);E.start(s,ps[0],{first:'random'});return s;
}
function invariant(s){
 const cards=[...s.deck,...s.discard,...s.players.flatMap(p=>[...p.hand,...p.regions.flatMap(r=>r.cards)]),...(s.pending?.kind==='allocate'?s.pending.cards:[])];
 assert.equal(cards.length,E.formats[s.format].bank,'card conservation');
 assert.equal(new Set(cards.map(c=>c.id)).size,cards.length,'duplicate card');
 assert.equal(new Set(s.players.flatMap(p=>p.regions.map(r=>r.id))).size,s.players.reduce((a,p)=>a+p.regions.length,0),'duplicate district');
 assert(s.players.every(p=>p.regions.every(r=>r.cards.filter(c=>c.key==='vote'||typeof c.as==='number').length<=4)),'district capacity');
 assert(s.moves>=0,'negative moves');
}
test('all action families in simulated bot matches: no deadlocks, lost cards, duplicate districts or negative moves',()=>{
 const wins={};let played=0,actions=0;
 for(const n of [3,4,5,6])for(const format of ['quick','standard','classic'])for(let run=0;run<5;run++){
  const s=game(n,format);let steps=0;
  while(s.phase!=='finished'&&steps++<3500){
   invariant(s);
   if(s.phase==='intermission'){assert(E.tick(s,Date.now()+60000));continue;}
   const eligible=s.pending?s.players.filter(p=>!p.out):[s.players.find(p=>p.id===s.turn)];
   let acted=false;
   for(const p of eligible){
    const view=E.view(s,p),a=choose(view,run%3===0?'hard':'normal');
    if(!a)continue;
    try{E.act(s,p,a);}catch(e){throw Error(JSON.stringify({n,format,run,cycle:s.cycle,p:p.name,action:a,pending:s.pending?.kind,error:e.message}));}
    acted=true;actions++;break;
   }
   if(!acted)assert(E.tick(s,(s.pending?.deadline??s.turnAt+60000)+1),'deadlock');
  }
  assert.equal(s.phase,'finished',JSON.stringify({n,format,steps,phase:s.phase,pending:s.pending?.kind}));
  invariant(s);
  assert.equal(s.results.length,s.cycles);
  const r=E.view(s,s.players[0]).ledger;
  wins[n]??=Array(n).fill(0);
  for(const winner of r.filter(p=>p.score===r[0].score))wins[n][Number(winner.id.slice(1))]++;
  played++;
 }
 console.log(JSON.stringify({played,actions,wins}));
});
test('balanced full deck changes frequency but preserves original rules and 149 unique cards',()=>{
 for(const profile of ['classic','balanced']){
  const s=game(6,'classic',profile);
  const all=[...s.deck,...s.players.flatMap(p=>p.hand)];
  assert.equal(all.length,149);
  assert.equal(all.filter(c=>c.key==='vote'&&c.value===0).length,profile==='balanced'?4:10);
  assert.equal(all.filter(c=>c.key==='vote'&&c.value===500).length,profile==='balanced'?0:2);
  assert.equal(all.filter(c=>c.key==='vote'&&c.value===250).length,profile==='balanced'?3:4);
  assert.equal(Math.max(...all.map(c=>c.value||0)),profile==='balanced'?250:500);
  assert.equal(all.filter(c=>c.key==='cancel').length,profile==='balanced'?7:6);
  assert.equal(all.filter(c=>c.key==='swap').length,profile==='balanced'?6:8);
 }
});
test('new balanced games cap the joker in choices AND at execution, preserving original and saved games',()=>{
 for(const profile of ['classic','balanced','stored']){
   const s=game(6,'quick',profile==='classic'?'classic':'balanced');
   if(profile==='stored'){delete s.rotatingLaps;E.normalize(s);}
   const p=s.players.find(q=>q.id===s.turn);p.hand=[{id:'j',key:'joker'}];
   const v=E.view(s,p),max=profile==='balanced'?250:500;
   assert.equal(Math.max(...v.choices.filter(c=>typeof c.as==='number').map(c=>c.as)),max);
   const play=as=>E.act(s,p,{turnId:s.turnId,type:'play',card:'j',as,region:p.regions[0].id});
   if(profile==='balanced'){
     for(const value of [251,300,500])assert.throws(()=>play(value));
     assert.equal(s.moves,3);assert.equal(p.hand[0].id,'j');
   }
   play(max);
   assert.equal(E.view(s,p).players.find(q=>q.id===p.id).boardScore,max);
 }
});
test('balanced opening, first draw and physical bank remain valid at all deck sampling boundaries',()=>{
 for(const n of [...Array.from({length:65},(_,i)=>i+3),99,129,257]){
  for(const format of ['quick','standard','classic']){
   const s=game(n,format);
   const all=[...s.deck,...s.players.flatMap(p=>p.hand)];
   assert.equal(all.length,E.bankSize(s));
   assert.equal(new Set(all.map(c=>c.id)).size,all.length);
   assert(all.every(c=>c.key!=='vote'||c.value<=250));
   const first=s.players.findIndex(p=>p.id===s.turn);
   for(const [seat,p] of s.players.entries()){
    const hand=p.hand.slice(0,5),distance=(seat-first+n)%n;
    const draw=distance&&!s.parallel?s.deck.slice(distance*2-2,distance*2):p.hand.slice(5);
    const values=hand.filter(c=>c.key==='vote').map(c=>c.value);
    assert.equal(values.length,2);
    assert([120,140].includes(values[0]+values[1]));
    assert.equal(hand.filter(c=>['reverse','aid','cancel','breakSwap','redirectSwap'].includes(c.key)).length,1);
    assert.equal(draw.filter(c=>c.key==='vote').length,1);
    assert([40,60,80].includes(draw.find(c=>c.key==='vote').value));
    assert([...hand,...draw].every(c=>!['joker','double','fee','resign','count','adjourn','confidence','recover'].includes(c.key)));
   }
  }
 }
});
test('timeout pays minimum face value and avoids burning 500 when 100 is available',()=>{
 const s=game(3,'quick');const target=s.players[1],source=s.players[0];
 target.regions[0].cards=[{id:'v100',key:'vote',value:100},{id:'v500',key:'vote',value:500}];
 s.pending={id:'pending',kind:'burnVotes',target:target.id,chooser:target.id,minimum:100,deadline:Date.now()-1};
 E.tick(s);
 assert(target.regions[0].cards.some(c=>c.id==='v500'));
 assert(!target.regions[0].cards.some(c=>c.id==='v100'));
});
test('three independent clients, simultaneous joins, manual reservation, stale conflict, idempotency and reconnect',async()=>{
 const {createHandler}=require('../api/room.js'),{randomUUID}=require('node:crypto');
 const rows=new Map();
 const store=async(op,code,revision,state)=>{
  await new Promise(r=>setImmediate(r));
  if(op==='create'){if(rows.has(code))return false;rows.set(code,{state:structuredClone(state),revision:1});return true;}
  if(op==='read')return rows.has(code)?structuredClone(rows.get(code)):null;
  if(op==='write'){if(rows.get(code)?.revision!==revision)return false;rows.set(code,{state:structuredClone(state),revision:revision+1});return true;}
 };
 const api=createHandler(store),request=body=>new Promise(resolve=>api({method:'POST',body},{setHeader(){},status(code){this.code=code;return this},json(data){resolve({status:this.code,data});}}));
 const host=(await request({op:'create',mode:'auto',name:'Host'})).data,code=host.code;
 const joins=await Promise.all(['Badr','Faisal'].map(name=>request({op:'join',code,name})));
 assert(joins.every(r=>r.status===200));const users=[host,...joins.map(x=>x.data)];
 const get=u=>request({op:'get',code,token:u.token});
 const act=(u,action,requestId=randomUUID())=>request({op:'act',code,token:u.token,action,requestId});
 const manual=await act(host,{type:'setDistrictMode',districtMode:'manual'});assert.equal(manual.status,200);
 assert.equal((await request({op:'join',code,name:'Late'})).status,409);
 const conflict=await Promise.all(users.slice(0,2).map(u=>act(u,{type:'districts',districts:[0,1,2,3,4,5,6,7]})));
 assert.equal(conflict.filter(r=>r.status===200).length,1);assert(conflict.some(r=>[409,422].includes(r.status)));
 for(const u of users){
  const view=(await get(u)).data.state,me=view.players.find(p=>p.id===view.me);
  if(me.regions.length===view.districtLimit)continue;
  const c=view.choices.find(c=>c.type==='districts');
  assert.equal((await act(u,{type:'districts',districts:c.fields[0].options.slice(0,view.districtLimit).map(o=>o.value)})).status,200);
 }
 const start=(await get(host)).data.state.choices.find(c=>c.type==='start');assert(start);
 const r=await act(host,{type:'start',first:host.state.me});assert.equal(r.status,200);
 const before=(await get(host)).data.state;
 const vote=before.choices.find(c=>c.type==='play'&&before.hand.find(h=>h.id===c.card)?.key==='vote');assert(vote);
 const a={type:'play',card:vote.card,turnId:vote.turnId,region:vote.fields[0].options[0].value},id=randomUUID();
 const result=await act(host,a,id);assert.equal(result.status,200);
 const duplicate=await act(host,a,id);assert.equal(duplicate.status,200);assert.equal(duplicate.data.state.moves,result.data.state.moves);
 const other=(await get(users[1])).data.state;
 assert.equal(other.hand.length,5);assert.equal(other.players.find(p=>p.id===host.state.me).handCount,6);
 assert(!other.hand.some(c=>c.id===vote.card));
 const reconnected=await get(host);assert.equal(reconnected.status,200);assert.deepEqual(reconnected.data.state.hand,result.data.state.hand);
});
