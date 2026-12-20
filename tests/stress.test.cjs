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
  assert.equal(all.filter(c=>c.key==='vote'&&c.value===500).length,profile==='balanced'?1:2);
  assert.equal(all.filter(c=>c.key==='cancel').length,profile==='balanced'?7:6);
  assert.equal(all.filter(c=>c.key==='swap').length,profile==='balanced'?6:8);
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
