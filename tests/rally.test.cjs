'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../lib/engine.cjs');

function lobby(options={}){
  const players=Array.from({length:12},(_,i)=>({id:'p'+i,name:'مرشح '+i,role:'player'}));
  const s={players,phase:'lobby',judge:{id:'judge',role:'judge'},host:{id:'p0'},mode:'auto',
    format:'quick',deckProfile:'balanced',dealRule:'balanced',swapRule:'balanced',districtMode:'random',...options};
  E.normalize(s);
  return s;
}
function start(s=lobby(),first=9){
  E.start(s,s.mode==='auto'?s.host:s.judge,{first:s.players[first].id,judgeEpoch:s.judgeEpoch});
  return s;
}
const current=s=>s.players.find(p=>p.id===s.turn);
const end=s=>E.act(s,current(s),{type:'end',turnId:s.turnId});
const expire=s=>assert.equal(E.tick(s,s.pending.deadline),true);
const vote=(id,value=60)=>({id,key:'vote',value});
const option=(s,p,type)=>E.view(s,p).choices.find(c=>c.type===type);

test('every format rotates the opener, balances three bands and inserts a joint play every four solo turns',()=>{
  for(const format of Object.keys(E.formats)){
    const s=start(lobby({format}));
    for(let cycle=1;cycle<=s.cycles;cycle++){
      assert.equal(s.cycle,cycle);
      assert.equal(s.orders[0][0],(9+cycle-1)%12);
      assert.equal(s.orders.length,s.laps);
      assert.equal(s.rallyInterval,4);
      for(const p of s.players){
        assert.equal(p.hand.length,7);
        const votes=p.hand.filter(c=>c.key==='vote');
        assert.equal(votes.length,3);
        const total=votes.reduce((sum,c)=>sum+c.value,0);
        assert.equal(total,200,'the first draw must complement the holder’s opening pair');
      }
      const schedule=s.orders.flat();
      for(let seat=0;seat<12;seat++){
        const ranks=s.orders.map(row=>row.indexOf(seat));
        assert.ok(ranks.every(i=>i>=0));
        for(let i=0;i+2<ranks.length;i+=3){
          assert.deepEqual(ranks.slice(i,i+3).map(n=>Math.floor(n/4)).sort(),[0,1,2]);
        }
        const sum=ranks[0]+ranks[1]+ranks[2];
        assert.ok(sum>=15&&sum<=18);
      }
      // A movable vote guarantees eligibility even after random end-of-turn discards.
      for(const p of s.players)p.regions[0].cards=[vote('held-'+p.id)];
      for(const [i,seat] of schedule.entries()){
        const p=s.players[seat];
        if(i%4===0){
          const v=E.view(s,p);
          assert.equal(v.rallyInterval,4);
          assert.equal(v.turn,null);
          assert.equal(v.nextTurn,p.id);
          assert.equal(v.untilRally,0);
          assert.equal(v.pending.kind,'rally');
          assert.equal(v.pending.stage,1+(i%12)/4);
          assert.equal(v.pending.eligible,12);
          assert.equal(v.deckCount,(s.laps-v.lap)*24);
          expire(s);
        }
        const v=E.view(s,p);
        assert.equal(v.pending,null);
        assert.equal(v.turn,p.id);
        assert.equal(v.turnsAhead,0);
        assert.equal(v.nextTurn,s.players[schedule[i+1]]?.id??null);
        assert.equal(v.untilRally,i>=schedule.length-4?null:4-(i%4));
        assert.equal(v.moves,2);
        end(s);
      }
      assert.equal(s.deck.length,s.bonusCount);
      if(cycle<s.cycles){
        assert.equal(s.phase,'intermission');
        assert.ok(E.tick(s,s.nextAt));
      }
    }
    assert.equal(s.phase,'finished');
    E.act(s,s.host,{type:'rematch'});
    assert.equal(s.orders,undefined);
    assert.equal(s.cursor,undefined);
    assert.equal(E.view(s,s.host).parallel,true);
  }
});

test('hosts can switch between both shared schedules and the original solo rules before starting',()=>{
  const s=lobby();
  const pace=option(s,s.host,'setParallel').fields[0];
  assert.deepEqual(pace.options.map(o=>o.value).sort(),['parallel','sequential','six']);
  assert.equal(E.view(s,s.host).rallyInterval,4);
  for(const [pace,interval] of [['six',6],['sequential',null],['parallel',4]]){
    E.act(s,s.host,{type:'setParallel',pace});
    const v=E.view(s,s.host);
    assert.equal(v.parallel,interval!==null);
    if(v.parallel)assert.equal(v.rallyInterval,interval);
  }
  start(s);
  assert.equal(s.rallyInterval,4);
  assert.throws(()=>E.act(s,s.host,{type:'setParallel',pace:'six'}));
  assert.equal(s.rallyInterval,4);
});

test('the selected six-turn pace and pre-upgrade saved matches retain two windows per lap',()=>{
  for(const legacy of [false,true]){
    const s=lobby();
    if(!legacy)E.act(s,s.host,{type:'setParallel',pace:'six'});
    start(s);
    if(!legacy)for(const p of s.players){
      assert.equal(p.hand.reduce((sum,c)=>sum+(c.value??0),0),200);
    }
    if(legacy){
      delete s.rallyInterval;
      E.normalize(s);
    }
    assert.equal(E.view(s,s.host).rallyInterval,6);
    for(let step=0;step<12;step++){
      if(step%6===0){
        assert.equal(s.pending.kind,'rally');
        assert.equal(s.pending.stage,1+step/6);
        expire(s);
      }
      assert.equal(s.pending,null);
      const p=current(s);
      assert.equal(p,s.players[s.orders[0][step]]);
      assert.equal(E.view(s,p).untilRally,6-step%6);
      end(s);
    }
    assert.equal(s.lap,2);
    assert.equal(s.pending.stage,1);
  }
});

test('a shared deadline preserves skipped hands and only valid choices are committed exactly once',()=>{
  const s=start(lobby({moveDuration:30})),[a,b,c]=s.players;
  const {deadline,id}=s.pending;
  const pick=option(s,a,'rally');
  const action={...pick,region:pick.fields[0].options[0].value};
  const before=s.players.map(p=>p.hand.map(c=>c.id));
  assert.equal(E.view(s,a).pending.duration,30);
  assert.throws(()=>E.act(s,a,{...action,region:b.regions[0].id}));
  assert.throws(()=>E.act(s,a,{...action,card:b.hand[0].id}));
  assert.throws(()=>E.act(s,a,{...action,pendingId:id+'-old'}));
  assert.throws(()=>E.act(s,a,{...action,type:'play'}));
  assert.deepEqual(s.pending.submitted,{});
  E.act(s,a,action);
  E.act(s,b,option(s,b,'rallyPass'));
  assert.throws(()=>E.act(s,a,action));
  assert.equal(s.pending.deadline,deadline);
  assert.equal(E.tick(s,deadline-1),false);
  assert.deepEqual(s.players.map(p=>p.hand.map(c=>c.id)),before);
  assert.equal(E.view(s,c).pending.submitted,2);
  assert.equal(E.view(s,c).pending.mine,false);
  const restored=JSON.parse(JSON.stringify(s));
  E.normalize(restored);
  expire(restored);
  assert.equal(restored.pending,null);
  assert.equal(restored.turnAt,deadline);
  assert.equal(E.view(restored,restored.host).moveDeadline,deadline+30000);
  assert.equal(restored.players[0].regions.flatMap(r=>r.cards).filter(c=>c.id===pick.card).length,1);
  before[0]=before[0].filter(id=>id!==pick.card);
  assert.deepEqual(restored.players.map(p=>p.hand.map(c=>c.id)),before);
  assert.throws(()=>E.act(restored,a,action));
});

test('the fallback can move a vote between eligible own districts, without charging a hand card',()=>{
  const s=start();
  expire(s);
  for(let i=0;i<3;i++)end(s);
  for(const p of s.players)p.hand=[];
  const [a,b,c]=s.players;
  const [src,dest,locked]=a.regions;
  src.cards=[vote('move-me')];
  locked.locked=true;
  b.hand=[vote('held')];
  b.regions[0].cards=[vote('no-transfer')];
  c.regions[0].cards=[vote('stuck')];
  c.regions[1].locked=true;
  c.regions[2].cards=Array.from({length:4},(_,i)=>vote('full'+i));
  c.regions[0].cards.push(...Array.from({length:3},(_,i)=>vote('other'+i)));
  end(s);
  assert.deepEqual(s.pending.eligible,[a.id,b.id]);
  assert.equal(option(s,b,'rallyMove'),undefined);
  assert.deepEqual(E.view(s,c).choices,[]);
  assert.equal(E.view(s,c).pending.submittedByMe,false);
  const choice=option(s,a,'rallyMove');
  const options=choice.fields[0].options;
  assert.equal(options.length,1);
  assert.deepEqual([options[0].from,options[0].to],[src.id,dest.id]);
  assert.throws(()=>E.act(s,a,{...choice,transfer:1}));
  E.act(s,a,{...choice,transfer:options[0].value});
  assert.equal(src.cards[0].id,'move-me');
  assert.equal(dest.cards.length,0);
  E.act(s,b,option(s,b,'rallyPass'));
  assert.equal(s.pending,null);
  assert.equal(src.cards.length,0);
  assert.equal(dest.cards[0].id,'move-me');
  assert.equal(a.hand.length,0);
  assert.equal(s.cursor,4);
});

test('an empty shared window skips immediately and rest only reduces the next solo turn',()=>{
  const s=start();
  expire(s);
  for(let i=0;i<3;i++)end(s);
  for(const p of s.players)p.hand=[];
  end(s);
  assert.equal(s.pending,null);
  assert.equal(s.cursor,4);
  for(let i=0;i<4;i++)end(s);
  assert.equal(s.pending,null);
  assert.equal(s.cursor,8);
  for(let i=0;i<3;i++)end(s);
  const rested=s.players[s.orders[1][0]];
  rested.hand=[vote('still-eligible')];
  rested.rest=1;
  end(s);
  assert.ok(option(s,rested,'rallyPass'));
  E.act(s,rested,option(s,rested,'rallyPass'));
  if(s.pending)expire(s);
  assert.equal(current(s),rested);
  assert.equal(s.moves,1);
  assert.equal(rested.rest,0);
  end(s);
  assert.equal(s.moves,2);
});

test('withdrawal skips the seat but retains everyone else’s draw pair and remaining solo turns',()=>{
  const s=start();
  expire(s);
  const first=current(s),counts=Array(12).fill(0),pairs=s.deck.slice(0,24);
  first.hand=[{id:'leave',key:'resign'}];
  E.act(s,first,{type:'play',card:'leave',turnId:s.turnId});
  while(s.phase==='playing'){
    if(s.pending){
      assert.ok(!s.pending.eligible.includes(first.id));
      if(s.lap===2&&s.cursor===0){
        for(const [i,seat] of s.orders[1].entries()){
          const p=s.players[seat],pair=pairs.slice(2*i,2*i+2);
          if(p===first)assert.ok(pair.every(c=>s.discard.includes(c)));
          else assert.deepEqual(p.hand.slice(-2),pair);
        }
      }
      expire(s);
    }
    counts[s.players.indexOf(current(s))]++;
    end(s);
  }
  assert.deepEqual(counts,s.players.map(p=>p===first?0:3));
  assert.equal(s.deck.length,s.bonusCount);
});

test('human judgement, classic decks, manual opt-out and stored sequential games retain solo rules',()=>{
  for(const overrides of [{mode:'human'},{deckProfile:'classic'},{players:lobby().players.slice(0,11)},{}]){
    const s=lobby(overrides);
    if(!Object.keys(overrides).length){
      assert.ok(option(s,s.host,'setParallel'));
      E.act(s,s.host,{type:'setParallel',pace:'sequential'});
    }
    assert.equal(E.view(s,s.host).parallel,false);
    start(s);
    assert.equal(s.turn,'p9');
    assert.equal(s.pending,null);
    assert.equal(s.moves,3);
    delete s.parallel;
    E.normalize(s);
    assert.equal(E.view(s,s.host).parallel,false);
    end(s);
    assert.equal(s.turn,'p10');
  }
});

test('a seat already offline does not keep eleven people waiting or lose a personal turn',()=>{
  const s=lobby(), away=s.players[9];
  away.seenAt=Date.now()-61000;
  start(s,9);
  const before=structuredClone(away.hand);
  assert.equal(E.view(s,s.host).pending.eligible,11);
  for(const p of s.players)if(p!==away)E.act(s,p,option(s,p,'rallyPass'));
  assert.equal(s.pending,null);
  assert.equal(s.turn,away.id);
  assert.deepEqual(away.hand,before);
  assert.equal(s.moves,2);
});

test('rejoining an open window restores an opportunity without resetting the deadline',()=>{
  const s=lobby(),away=s.players[11];
  away.seenAt=Date.now()-80000;
  start(s);
  const deadline=s.pending.deadline;
  for(const p of s.players.slice(0,10))E.act(s,p,option(s,p,'rallyPass'));
  away.seenAt=Date.now();
  E.act(s,s.players[10],option(s,s.players[10],'rallyPass'));
  assert.equal(E.view(s,away).pending.eligible,12);
  assert.equal(s.pending.deadline,deadline);
  const pick=option(s,away,'rally');
  E.act(s,away,{...pick,region:pick.fields[0].options[0].value});
  assert.equal(s.pending,null);
  assert.equal(away.hand.length,6);
});

test('balanced schedule keeps solo gaps bounded and opens with 200 even after seat reordering',()=>{
  for(let round=0;round<48;round++){
    const s=lobby(),order=s.players.map(p=>p.id).reverse();
    E.start(s,s.host,{order,first:order[round%12]});
    assert.equal(s.players[s.orders[0][0]].id,order[round%12]);
    for(const [seat,p] of s.players.entries()){
      assert.equal(p.hand.reduce((n,c)=>n+(c.value??0),0),200);
      const ranks=s.orders.map(row=>row.indexOf(seat));
      assert.equal(new Set(ranks.map(i=>Math.floor(i/4))).size,3);
      const sum=ranks.reduce((a,b)=>a+b);
      assert.ok(sum>=15&&sum<=18);
      for(let lap=1;lap<ranks.length;lap++){
        const gap=11+ranks[lap]-ranks[lap-1];
        assert.ok(gap>=1&&gap<=16);
      }
    }
  }
});
