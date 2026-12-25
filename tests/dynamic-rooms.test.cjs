'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../lib/engine.cjs');
const {createHandler}=require('../api/room.js');

function lobby(n,options={}){
  const players=Array.from({length:n},(_,i)=>({id:'p'+i,name:'مرشح '+i,role:'player'}));
  const judge={id:'judge',name:'حكم',role:'judge'};
  const s={mode:'auto',phase:'lobby',players,host:{id:players[0].id},judge,format:'quick',
    swapRule:'balanced',deckProfile:'balanced',districtMode:'random',dealRule:'balanced',...options};
  E.normalize(s);
  return s;
}

function checkLayout(s,n,quota){
  const regions=s.players.flatMap(p=>p.regions);
  assert(s.players.every(p=>p.regions.length===quota));
  assert(regions.every(r=>r.name&&Number.isInteger(r.id)));
  assert.equal(new Set(regions.map(r=>r.id)).size,n*quota);
  assert.equal(new Set(regions.map(r=>r.name)).size,n*quota);
}

test('minimum stays at three, and a human judge is never a candidate',()=>{
  const s=lobby(2,{mode:'human'});
  assert.equal(E.view(s,s.judge).districtLimit,0);
  assert(!E.view(s,s.judge).choices.some(c=>c.type==='start'));
  assert.throws(()=>E.start(s,s.judge,{judgeEpoch:s.judgeEpoch}),/3 مرشحين/);
});

test('districts, opening hands and unique cards scale across all formats and both decks',()=>{
  for(const n of [3,4,5,6,7,8,9,12,13,20,30,50,100,257]){
    for(const format of ['quick','standard','classic'])for(const deckProfile of ['classic','balanced']){
      const s=lobby(n,{format,deckProfile});
      const view=E.view(s,s.host);
      const quota=({3:8,4:6,5:5,6:4})[n]??3;
      const bank=Math.round(({quick:72,standard:100,classic:149})[format]*Math.max(n,6)/6);
      assert.equal(view.districtLimit,quota);
      assert.equal(view.districtCatalog.length,Math.max(25,quota*n));
      assert.equal(view.plannedBank,bank);
      assert(view.choices.some(c=>c.type==='start'));
      E.start(s,s.host,{first:s.host.id});
      assert.equal(s.cycles,({quick:1,standard:3,classic:n})[format]);
      checkLayout(s,n,quota);
      assert(s.players.every((p,i)=>p.hand.length===(i===0||s.parallel?7:5)));
      assert(s.players.every(p=>p.hand.filter(c=>c.key==='vote'&&c.value>0&&c.value<=180).length>=2));
      const cards=[...s.deck,...s.players.flatMap(p=>p.hand)];
      assert.equal(cards.length,bank);
      assert.equal(new Set(cards.map(c=>c.id)).size,bank);
      if(format!=='classic')assert(!cards.some(c=>['adjourn','confidence','count'].includes(c.key)));
      assert(s.deck.length>=n*2);
    }
  }
});

test('manual choices include generated sectors, stay unique, and survive subsequent cycles',()=>{
  const n=34,s=lobby(n,{format:'standard',districtMode:'manual',dealRule:'random'});
  const catalog=E.view(s,s.host).districtCatalog;
  assert(catalog.some(c=>c.name.includes('قطاع')));
  for(const [i,p] of s.players.entries()){
    const view=E.view(s,p);
    const picks=view.choices.find(c=>c.type==='districts').fields[0].options;
    assert.equal(picks.length,(n-i)*3);
    const districts=picks.slice(-3).map(o=>o.value);
    if(i===1)assert.throws(()=>E.act(s,p,{type:'districts',districts:s.players[0].districts}));
    E.act(s,p,{type:'districts',districts});
    if(i<n-1)assert(!E.view(s,s.host).districtReady);
  }
  assert(E.view(s,s.host).districtReady);
  const chosen=s.players.map(p=>p.districts.map(id=>catalog[id].name));
  E.start(s,s.host);
  for(let cycle=1;cycle<=3;cycle++){
    assert.equal(s.cycle,cycle);
    assert.deepEqual(s.players.map(p=>p.regions.map(r=>r.name)),chosen);
    assert.equal(s.deck.length+5*n+2,Math.round(100*n/6));
    while(s.phase==='playing')assert(E.tick(s,s.turnAt+61000));
    if(cycle<3)assert(E.tick(s,s.nextAt+1));
  }
  assert.equal(s.phase,'finished');
  assert.equal(E.view(s,s.host).ledger.length,n);
  E.act(s,s.host,{type:'rematch'});
  assert.equal(s.phase,'lobby');
  assert.equal(s.districtMode,'undecided');
  assert(s.players.every(p=>!p.districts.length));
});

test('simultaneous arrivals can pass six and twelve, with manual lock, reopening and spectating',async()=>{
  let record;
  const store=async(op,code,revision,state)=>{
    await new Promise(resolve=>setImmediate(resolve));
    if(op==='read')return structuredClone(record);
    if(op==='write'&&record.revision!==revision)return false;
    record={state:structuredClone(state),revision:(revision??0)+1};
    return true;
  };
  const handler=createHandler(store);
  async function request(body,status=200){
    let result;
    await handler({method:'POST',body},{
      setHeader(){},status(code){this.code=code;return this;},json(data){result={status:this.code,data};}
    });
    assert.equal(result.status,status,result.data.error);
    return result.data;
  }
  const {code,token}=await request({op:'create',mode:'human',name:'الحكم'},201);
  const join=(name,status)=>request({op:'join',code,name},status);
  const act=async action=>{
    const {state}=await request({op:'get',code,token});
    return request({op:'act',code,token,action:{...action,judgeEpoch:state.choices.find(c=>c.type===action.type).judgeEpoch}});
  };
  const players=await Promise.all(Array.from({length:24},(_,i)=>join('لاعب '+i)));
  assert.equal(new Set(players.map(p=>p.token)).size,24);
  await join('لاعب 0',409);
  const manual=await act({type:'setDistrictMode',districtMode:'manual'});
  assert.equal(manual.state.players.length,24);
  await join('الأخير',409);
  const reservations=await Promise.all(players.map(({token},i)=>request({
    op:'act',code,token,action:{type:'districts',districts:[3*i,3*i+1,3*i+2]}
  })));
  assert(reservations.some(r=>r.state.districtReady));
  const reserved=await request({op:'get',code,token});
  checkLayout(reserved.state,24,3);
  await act({type:'setDistrictMode',districtMode:'undecided'});
  const last=await join('الأخير');
  assert.equal(last.state.players.length,25);
  await act({type:'setDistrictMode',districtMode:'random'});
  await act({type:'start',first:last.state.me});
  await join('متأخر',409);
  const {state}=await request({op:'get',code,token:last.token});
  assert.equal(state.hand.length,7);
  assert.equal(state.players.length,25);
  const tv=await request({op:'spectate',code});
  assert.equal(tv.state.turn,state.me);
  assert.equal(tv.state.players.length,25);
  assert.equal(tv.state.hand,undefined);
  assert.equal(tv.state.choices,undefined);
  assert(!JSON.stringify(tv).includes(state.hand[0].id));
  checkLayout(tv.state,25,3);
});
