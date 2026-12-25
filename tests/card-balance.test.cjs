'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../lib/engine.cjs');

let serial=0;
const card=(key,value)=>({id:'fixture-'+(++serial),key,...(value==null?{}:{value})});
const vote=n=>card('vote',n);
function room({n=5,mode='auto',deckProfile='balanced'}={}){
  const players=Array.from({length:n},(_,i)=>({id:'p'+i,name:'مرشح '+i,role:'player'}));
  const judge={id:'judge',name:'الحكم',role:'judge'};
  const s={mode,parallel:false,phase:'lobby',players,host:{id:players[0].id},judge,format:'quick',
    swapRule:'balanced',districtMode:'random',dealRule:'balanced',deckProfile};
  E.normalize(s);
  E.start(s,mode==='auto'?s.host:judge,{first:players[0].id,judgeEpoch:s.judgeEpoch});
  for(const p of players)p.hand=[];
  return s;
}
function choose(s,p,type,match={}){
  const choice=E.view(s,p).choices.find(c=>c.type===type&&Object.entries(match).every(([k,v])=>c[k]===v));
  assert.ok(choice,'Missing '+type+' for '+p.id);
  return choice;
}
function act(s,p,type,fields={},match={}){
  E.act(s,p,{...choose(s,p,type,match),...fields});
}

test('balanced fee validates the 1–3 selected opponents before spending a move or card',()=>{
  const s=room({n:12}),[a,b,c,d,e,f,g,h,i,j,k,l]=s.players;
  for(const p of [b,c,d,e,f,g,h,i,j,k])p.regions[0].cards=[vote(120)];
  f.out=true;g.immunity=2;a.restricted=[h.id];i.regions[0].locked=true;j.regions[0].cards=[vote(0)];
  a.hand=[card('fee')];
  const option=choose(s,a,'play'),field=option.fields[0];
  assert.deepEqual([field.name,field.multiple,field.min,field.max],['targets',true,1,3]);
  assert.deepEqual(field.options.map(o=>o.value),[b.id,c.id,d.id,e.id,k.id]);
  for(const targets of [undefined,b.id,[],[b.id,b.id],[b.id,c.id,d.id,e.id],
    [a.id],[f.id],[g.id],[h.id],[i.id],[j.id],[l.id],['unknown']]){
    assert.throws(()=>E.act(s,a,{...option,targets}));
    assert.equal(a.hand.length,1);
    assert.equal(s.moves,3);
    assert.equal(s.pending,null);
  }
  E.act(s,a,{...option,targets:[d.id,b.id,k.id]});
  assert.equal(s.moves,2);
  for(const p of [b,d,k]){
    assert.equal(s.pending.target,p.id);
    act(s,p,'pay',{cards:[p.regions[0].cards[0].id]});
    act(s,a,'allocate',{region:a.regions[0].id});
  }
  assert.equal(s.pending,null);
  assert.deepEqual(a.regions[0].cards.map(c=>c.value),[120,120,120]);
  assert.equal(c.regions[0].cards.length,1);
  assert.equal(e.regions[0].cards.length,1);
});

test('joker as a fee allows one opponent and respects a cancellation',()=>{
  const s=room(),[a,b,c]=s.players;
  a.hand=[card('joker')];b.hand=[card('cancel')];
  for(const p of [b,c])p.regions[0].cards=[vote(120)];
  act(s,a,'play',{targets:[b.id]},{as:'fee'});
  act(s,b,'respond');
  assert.equal(s.pending,null);
  assert.equal(b.regions[0].cards.length,1);
  assert.equal(c.regions[0].cards.length,1);
});

test('balanced rest preserves the next draw and gives one base move, then wears off',()=>{
  const s=room(),[a,b]=s.players;
  a.hand=[card('rest')];
  act(s,a,'play',{target:b.id});
  assert.equal(b.rest,1);
  act(s,a,'end');
  assert.equal(s.turn,b.id);
  assert.equal(b.hand.length,2);
  assert.deepEqual([s.moves,s.baseMoves,b.rest],[1,1,0]);
  b.hand=[vote(40)];
  act(s,b,'play',{region:b.regions[0].id});
  assert.equal(s.turn,s.players[2].id);
  while(s.phase==='playing'&&s.turn!==b.id)act(s,s.players.find(p=>p.id===s.turn),'end');
  assert.equal(s.turn,b.id);
  assert.equal(s.moves,3);
});

test('reflected rest affects the source on the next lap, not the current turn',()=>{
  const s=room(),[a,b]=s.players;
  a.hand=[card('rest')];b.hand=[card('reverse')];
  act(s,a,'play',{target:b.id});
  act(s,b,'respond');
  assert.deepEqual([s.turn,s.moves,a.rest,b.rest],[a.id,2,1,0]);
  do {act(s,s.players.find(p=>p.id===s.turn),'end');} while(s.phase==='playing'&&s.turn!==a.id);
  assert.deepEqual([s.turn,s.moves,a.hand.length,a.rest],[a.id,1,2,0]);
});

test('balanced steal only offers open districts with at most 300 votes including doubles',()=>{
  const s=room(),[a,b,c]=s.players;
  a.hand=[card('steal')];
  for(const p of s.players.slice(1))for(const r of p.regions)r.cards=[vote(500)];
  b.regions[0].cards=[vote(300)];
  b.regions[1].cards=[vote(180),card('double')];
  b.regions[2].cards=[vote(120),card('double')];
  c.regions[0].locked=true;c.regions[0].cards=[vote(20)];
  assert.deepEqual(choose(s,a,'play').fields[0].options.map(o=>o.value),[b.id]);
  assert.throws(()=>act(s,a,'play',{target:c.id}));
  act(s,a,'play',{target:b.id});
  const option=choose(s,a,'steal'),eligible=option.fields[0].options.map(o=>o.value);
  assert.deepEqual(eligible,[b.regions[0].id,b.regions[2].id]);
  assert.throws(()=>E.act(s,a,{...option,region:b.regions[1].id}));
  E.act(s,a,{...option,region:eligible[0]});
  assert.equal(a.regions.at(-1).id,eligible[0]);
});

test('a reflected steal with no qualifying district finishes without a pending choice',()=>{
  const s=room(),[a,b]=s.players;
  a.hand=[card('steal')];b.hand=[card('reverse')];
  for(const r of a.regions)r.cards=[vote(500)];
  act(s,a,'play',{target:b.id});
  act(s,b,'respond');
  assert.equal(s.pending,null);
  assert.equal(s.moves,2);
});

function offer(settings={},counter='breakSwap'){
  const s=room(settings),[a,b,c]=s.players;
  a.hand=[card('swap')];c.hand=counter?[card(counter)]:[];
  a.regions[0].cards=[vote(120)];b.regions[0].cards=[vote(80)];
  act(s,a,'play',{region:a.regions[0].id,target:b.id});
  return s;
}
function accept(s){
  const b=s.players[1];
  act(s,b,'accept',{region:b.regions[0].id});
}

test('automatic acceptance opens a single private-counter window and commits once on expiry',()=>{
  const s=offer(),[a,b,c,d]=s.players;
  d.hand=[card('redirectSwap')];
  const stale=choose(s,b,'accept');
  const start=Date.now();accept(s);
  const publicView=E.view(s,{id:'spectator'});
  assert.equal(publicView.pending.accepted,true);
  assert.equal(publicView.pending.duration,5);
  const deadline=publicView.pending.deadline;
  assert.ok(deadline>=start+5000&&deadline<=Date.now()+5000);
  assert.ok(!JSON.stringify(publicView).includes(c.hand[0].id));
  assert.ok(!JSON.stringify(E.view(s,b)).includes(c.hand[0].id));
  assert.equal(E.view(s,b).choices.some(o=>o.type==='accept'),false);
  assert.throws(()=>E.act(s,b,{...stale,region:b.regions[0].id}));
  act(s,d,'pass');
  assert.equal(s.pending.deadline,deadline);
  assert.equal(E.tick(s,deadline-1),false);
  assert.equal(E.tick(s,deadline),true);
  assert.equal(s.pending,null);
  assert.ok(a.regions[0].locked&&b.regions[0].locked);
  assert.equal(s.entries.filter(e=>e.kind==='بدل').length,2);
  assert.equal(E.tick(s,deadline+1),false);
});

test('swap resolves immediately when there is no legal counter or the only holder passes',()=>{
  for(const counter of [null,'cancel','breakSwap']){
    const s=offer({},counter);
    accept(s);
    if(counter==='breakSwap')act(s,s.players[2],'pass');
    assert.equal(s.pending,null);
    assert.ok(s.players[0].regions[0].locked);
  }
});

test('post-acceptance break and redirect both work, including a new acceptance',()=>{
  const first=offer();
  accept(first);
  act(first,first.players[2],'intervene');
  assert.equal(first.pending,null);
  assert.ok(!first.players[0].regions[0].locked);
  const s=offer({},'redirectSwap'),[a,b,c,d]=s.players;
  d.regions[0].cards=[vote(60)];
  accept(s);
  act(s,c,'intervene');
  act(s,a,'redirect',{target:d.id});
  assert.equal(E.view(s,d).pending.accepted,false);
  act(s,d,'accept',{region:d.regions[0].id});
  assert.equal(s.pending,null);
  assert.ok(d.regions[0].locked&&!b.regions[0].locked);
});

test('accept during an intervention can be countered without repeating acceptance',()=>{
  const s=offer(),[a,b,c,d]=s.players;
  a.hand=[card('cancel')];d.hand=[card('redirectSwap')];
  const original=choose(s,b,'accept');
  act(s,c,'intervene');
  E.act(s,b,{...original,region:b.regions[0].id});
  assert.equal(E.view(s,b).pending.accepted,true);
  assert.throws(()=>E.act(s,b,{...original,region:b.regions[0].id}));
  act(s,a,'respond');
  assert.equal(E.view(s,b).pending.duration,5);
  assert.equal(E.view(s,b).pending.accepted,true);
  act(s,d,'pass');
  assert.equal(s.pending,null);
  assert.ok(b.regions[0].locked);
});

test('unaccepted offer expires unscored and a human judge can still settle accepted offers',()=>{
  const s=offer();
  assert.equal(E.tick(s,s.pending.deadline),true);
  assert.equal(s.pending,null);
  assert.ok(!s.players[0].regions[0].locked);
  const human=offer({mode:'human'});
  accept(human);
  assert.equal(human.pending.deadline,undefined);
  assert.equal(E.tick(human,Date.now()+60000),false);
  act(human,human.judge,'resolve');
  assert.ok(human.players[0].regions[0].locked);
});

test('classic cards keep the original fee, rest, steal and automatic swap rules',()=>{
  const classic={deckProfile:'classic'};
  const s=room(classic),[a,b,c]=s.players;
  a.hand=[card('fee'),card('rest'),card('steal')];
  for(const q of s.players.slice(1))for(const r of q.regions)r.cards=[vote(500)];
  assert.deepEqual(choose(s,a,'play',{card:a.hand[0].id}).fields,[]);
  assert.ok(choose(s,a,'play',{card:a.hand[2].id}).fields[0].options.some(o=>o.value===b.id));
  act(s,a,'play',{target:b.id},{card:a.hand[1].id});
  act(s,a,'end');
  assert.equal(s.turn,c.id);
  assert.equal(b.hand.length,0);
  const swap=offer(classic);
  accept(swap);
  assert.equal(swap.pending,null);
  assert.ok(swap.players[0].regions[0].locked);
});
