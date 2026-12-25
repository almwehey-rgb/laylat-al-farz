'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../lib/engine.cjs');
const {createHandler}=require('../api/room.js');
function lobby(n=12,options={}){
  const players=Array.from({length:n},(_,i)=>({id:'p'+i,name:'مرشح '+i,role:'player'}));
  const s={players,parallel:false,phase:'lobby',judge:{id:'judge',role:'judge'},host:{id:'p0'},mode:'auto',
    format:'quick',deckProfile:'balanced',dealRule:'balanced',swapRule:'balanced',districtMode:'random',...options};
  E.normalize(s);
  return s;
}
function start(s,first=0){
  E.start(s,s.mode==='auto'?s.host:s.judge,{first:s.players[first].id,judgeEpoch:s.judgeEpoch});
  return s;
}
const current=s=>s.players.find(p=>p.id===s.turn);
const end=s=>E.act(s,current(s),{type:'end',turnId:s.turnId});
const roundOut=s=>{let limit=1000;while(s.phase==='playing'&&limit--)end(s);assert.ok(limit>0);};
const vote=(id,value)=>({key:'vote',id,value});
test('the advertised 12-seat plan gives all 12 three turns, including the last draw, with a nonzero opener',()=>{
  const s=lobby(),v=E.view(s,s.host);
  assert.deepEqual([v.plannedBank,v.bonusCount,v.laps,v.moveDuration],[144,12,3,15]);
  start(s,10);
  const counts=Array(12).fill(0);
  const openers=[10];
  assert.equal(s.shifts.length,2);
  for(const shift of s.shifts){
    assert(shift>=3&&shift<=6);
    openers.push((openers.at(-1)+12-shift)%12);
  }
  const schedule=openers.flatMap(start=>Array.from({length:12},(_,i)=>(start+i)%12));
  for(let turn=0;turn<36;turn++){
    const p=current(s),seat=schedule[turn];
    assert.equal(p.id,'p'+seat);
    const b=E.view(s,p);
    assert.equal(b.turnsAhead,0);
    assert.equal(b.lap,1+Math.floor(turn/12));
    assert.equal(b.lapFirst,'p'+openers[b.lap-1]);
    assert.equal(b.nextLapFirst,b.lap<3?'p'+openers[b.lap]:null);
    assert.equal(b.nextTurn,turn<35?'p'+schedule[turn+1]:null);
    assert.equal(b.deckCount,70-2*turn);
    assert.equal(b.bonusCount,12);
    for(const [index,player] of s.players.entries()){
      const wait=schedule.slice(turn).indexOf(index);
      assert.equal(E.view(s,player).turnsAhead,wait<0?null:wait);
    }
    counts[seat]++;
    end(s);
  }
  assert.equal(s.phase,'finished');
  assert.deepEqual(counts,Array(12).fill(3));
});
test('saved balanced tables without a rotation marker retain the original seat order',()=>{
  const s=start(lobby(),7);
  delete s.rotatingLaps;delete s.lapStart;
  E.normalize(s);
  for(let i=0;i<36;i++){
    assert.equal(s.turn,'p'+((7+i)%12));
    assert.equal(E.view(s,current(s)).nextTurn,i===35?null:'p'+((8+i)%12));
    end(s);
  }
  assert.equal(s.phase,'finished');
});
test('rotation avoids consecutive turns when the planned next opener is the last survivor to play',()=>{
  const s=start(lobby(6));
  s.shifts=[2,2];
  s.players[5].out=true;
  const order=[];
  while(s.phase==='playing'){
    const view=E.view(s,current(s));
    assert.notEqual(view.nextTurn,s.turn);
    if(!order.length)assert.equal(view.nextLapFirst,'p3');
    order.push(s.turn);
    end(s);
    assert.equal(s.turn,view.nextTurn);
  }
  assert.deepEqual(order,['p0','p1','p2','p3','p4','p3','p4','p0','p1','p2','p1','p2','p3','p4','p0']);
});
test('a single active seat finishes each lap exactly once',()=>{
  const s=start(lobby(6));
  for(const p of s.players.slice(1))p.out=true;
  for(let i=1;i<=3;i++){
    assert.equal(s.lap,i);
    assert.equal(E.view(s,current(s)).nextTurn,i===3?null:'p0');
    end(s);
  }
  assert.equal(s.phase,'finished');
});
test('all balanced banks reserve a separate tail without starving any remaining candidate',()=>{
  for(const n of [3,4,5,6,7,8,9,12,13,18,32,51,107])for(const format of ['quick','standard','classic']){
    const s=start(lobby(n,{format}),n-1);
    const quota=s.laps;
    const total=E.bankSize(s);
    assert.equal(s.bonusCount+quota*2*n+5*n,total);
    const counts=Array(n).fill(0);
    let turns=0;
    while(s.phase==='playing'){
      assert(++turns<=n*quota);
      const p=current(s);
      const shift=s.shifts.slice(0,s.lap-1).reduce((sum,value)=>sum+n-value,0);
      assert.equal(p.id,'p'+((n-1+shift+turns-1)%n));
      counts[s.players.indexOf(p)]++;
      p.hand=[{id:'x',key:'extraDraw'}];
      const before=E.view(s,p);
      const act=before.choices.find(c=>c.card==='x');
      if(s.bonusCount>=2){
        assert(act);
        const bonus=s.deck.slice(-2);
        E.act(s,p,act);
        assert.deepEqual(p.hand,bonus);
        assert.equal(E.view(s,p).deckCount,before.deckCount);
        assert.equal(s.bonusCount,before.bonusCount-2);
      }else assert.equal(act,undefined);
      end(s);
    }
    assert.deepEqual(counts,Array(n).fill(quota));
    assert.equal(s.deck.length,s.bonusCount);
  }
});
test('withdrawn first seat does not cause a surviving player to miss or repeat a lap',()=>{
  const s=start(lobby(12),5),p=current(s);
  p.hand=[{id:'leave',key:'resign'}];
  E.act(s,p,{type:'play',card:'leave',turnId:s.turnId});
  const counts=new Map();
  while(s.phase==='playing'){
    counts.set(s.turn,(counts.get(s.turn)??0)+1);end(s);
  }
  assert.equal(counts.size,11);
  assert.deepEqual([...counts.values()],Array(11).fill(3));
});
test('calling for a count or adjournment announces the final lap and honors all remaining seats',()=>{
  for(const key of ['count','adjourn']){
    const s=start(lobby(12,{format:'standard'}));
    roundOut(s);
    E.tick(s,s.nextAt);
    assert.equal(s.cycle,2);
    assert.equal(s.turn,'p1');
    for(let i=0;i<12;i++)end(s);
    assert.equal(s.turn,'p'+((13-s.shifts[0])%12));
    end(s);end(s);
    const p=current(s);
    p.hand=[{id:'z',key},{id:'other',key:key==='count'?'adjourn':'count'}];
    p.regions[0].cards=[vote('v',80)];
    E.act(s,p,{type:'play',card:'z',turnId:s.turnId});
    assert.equal(s.laps,2);
    assert.equal(E.view(s,p).nextLapFirst,null);
    assert.equal(E.view(s,p).closing,key);
    assert.equal(E.view(s,p).choices.some(c=>c.card==='other'),false);
    let remaining=0;
    while(s.phase==='playing'){remaining++;end(s);}
    assert.equal(remaining,10);
    assert.equal(p.total,key==='count'?80:0);
    E.tick(s,s.nextAt);
    assert.equal(s.closing,undefined);
    assert.equal(s.lap,1);
    assert.equal(s.turn,'p2');
    assert.ok(s.laps>1);
  }
});
test('district preview includes doubles and only the best eligible route, paid once at counting',()=>{
  const s=start(lobby(6,{districtMode:'manual',players:lobby(6).players.map((p,i)=>({...p,districts:i===0?[0,5,1,2]:[3,4,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23].slice(4*i-4,4*i)}))}));
  const p=s.players[0], [a,b,c,d]=p.regions;
  const mine=()=>E.view(s,p).players[0];
  a.cards=[vote('a',60),{id:'double',key:'double'}];b.cards=[vote('b',120)];
  assert.equal(mine().districtBonus,40);
  c.cards=[vote('c',60)];d.cards=[vote('d',60)];
  assert.equal(mine().districtBonus,60);
  assert.equal(mine().boardScore,420);
  c.locked=true;assert.equal(mine().districtBonus,40);
  a.locked=true;assert.equal(mine().districtBonus,0);
  a.locked=c.locked=false;
  roundOut(s);
  assert.equal(p.total,420);
  assert.deepEqual(s.entries.filter(r=>r.id===p.id).map(r=>r.points),[360,60]);
  E.act(s,s.host,{type:'rematch'});
  assert.equal(s.lap,undefined);assert.equal(s.bonusCount,undefined);
  assert.equal(s.rotatingLaps,undefined);assert.equal(s.lapStart,undefined);
  assert.equal(E.view(s,s.host).laps,3);
});
test('automatic pace follows group size until overridden, with original and stored games unchanged',()=>{
  for(const [n,time] of [[3,45],[5,45],[6,30],[8,30],[9,15],[12,15]]){
    const s=lobby(n);assert.equal(E.view(s,s.host).moveDuration,time);
    E.act(s,s.host,{type:'setMoveDuration',seconds:90});start(s);
    assert.equal(E.view(s,s.host).moveDuration,90);
    assert(!E.tick(s,s.turnAt+89999));assert(E.tick(s,s.turnAt+90000));
  }
  const s=start(lobby(12,{deckProfile:'classic'}));
  assert.equal(s.laps,undefined);
  // Old persisted balanced matches used a single bank like the original.
  s.deckProfile='balanced';delete s.fairMatch;E.normalize(s);
  assert.equal(E.view(s,s.host).moveDuration,60);
  let turns=0;while(s.phase==='playing'){turns++;end(s);}
  assert.equal(turns,42);
});
test('undo restores the lap, reserve, seat and actual cards in a human-judged match',()=>{
  const s=start(lobby(6,{mode:'human'}));
  for(let i=0;i<5;i++)end(s);
  const last=s.turn,remaining=s.deck.map(c=>c.id);
  const opener=6-s.shifts[0];
  end(s);assert.equal(s.lap,2);assert.equal(s.lapStart,opener);assert.equal(s.turn,'p'+opener);
  const judge=type=>E.act(s,s.judge,E.view(s,s.judge).choices.find(c=>c.type===type));
  judge('pause');judge('undo');
  assert.equal(s.lap,1);assert.equal(s.turn,last);assert.equal(s.bonusCount,6);
  assert.equal(s.lapStart,0);assert.equal(E.view(s,s.judge).nextTurn,'p'+opener);
  assert.deepEqual(s.deck.map(c=>c.id),remaining);
});
test('spectators see the schedule, never the extra bank contents or a temporary private ledger',async()=>{
  const s=start(lobby(12)),p=current(s);
  p.hand=[{key:'secret',id:'private-id'}];
  E.act(s,p,{type:'play',card:'private-id',turnId:s.turnId});
  const privateView=E.view(s,p);
  assert(privateView.secretUntil>Date.now());assert.ok(privateView.ledger);
  assert.equal(E.view(s,s.players[1]).secretUntil,undefined);
  const api=createHandler(async()=>({state:s,revision:1}));
  let result;
  await api({method:'POST',body:{op:'spectate',code:'ABCDEF'}},{setHeader(){},status(){return this},json(v){result=v.state}});
  assert.deepEqual([result.laps,result.lap,result.nextTurn,result.bonusCount],[3,1,'p1',12]);
  for(const field of ['hand','deck','choices','ledger','entries','secretUntil','inspection'])assert.equal(result[field],undefined);
  assert(!JSON.stringify(result).includes(s.deck.at(-1).id));
});

test('instant 12-player demo plays without reading or replacing the normal practice save',async()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const calls=[];
  const context={ElectionEngine:E,console,localStorage:{
    getItem:k=>calls.push(['read',k]),setItem:k=>calls.push(['write',k])
  }};
  context.window=context;
  vm.runInNewContext(fs.readFileSync(require.resolve('../practice.js'),'utf8'),context);
  const practice=context.ElectionPractice;
  const {state}=practice.demo();
  assert.equal(state.players.length,12);
  assert.equal(state.turn,null);assert.equal(state.nextTurn,state.me);
  assert.equal(state.pending.kind,'rally');
  assert.equal(state.laps,3);assert.equal(state.moves,0);
  assert.equal(state.districtLimit,3);assert.equal(state.moveDuration,15);
  let next=await practice.request('act',{action:state.choices.find(c=>c.type==='rallyPass')});
  for(let poll=0;poll<30&&next.state.pending;poll++)next=await practice.request('get');
  assert.equal(next.state.turn,state.me);
  assert.equal(next.state.moves,2);
  assert.deepEqual(calls,[]);
});

test('rest cannot be wasted on a seat that has no future turn, including wrap-around',()=>{
  const s=start(lobby(12),2);
  s.shifts=[4,4];
  for(let i=0;i<26;i++)end(s);
  const p=current(s);
  p.hand=[{id:'last-rest',key:'rest'}];
  const choice=E.view(s,p).choices.find(c=>c.card==='last-rest');
  assert.equal(p.id,'p8');
  assert.deepEqual(choice.fields[0].options.map(o=>o.value),['p0','p1','p2','p3','p4','p5','p9','p10','p11']);
  assert.throws(()=>E.act(s,p,{...choice,target:'p7'}));
  assert.equal(p.hand.length,1);
  for(let i=0;i<9;i++)end(s);
  current(s).hand=[{id:'last-rest-2',key:'rest'}];
  assert(!E.view(s,current(s)).choices.some(c=>c.card==='last-rest-2'));
});
