const test=require('node:test'), assert=require('node:assert/strict');
const engine=require('../lib/engine.cjs');
const {createHandler}=require('../api/room.js');
function setup(n=3,{mode='auto',format='quick',swapRule='balanced'}={}){
  const ps=Array.from({length:n},(_,i)=>({id:'p'+i,name:'P'+i,role:'player',seenAt:Date.now()}));
  const judge={id:'judge',name:'Judge',role:'judge'};
  const s={phase:'lobby',mode,host:ps[0],judge,players:ps,format,swapRule};
  engine.normalize(s);
  engine.start(s,mode==='auto'?ps[0]:judge,{first:ps[0].id,judgeEpoch:s.judgeEpoch});
  return s;
}
function choice(s,p,type,id){return engine.view(s,p).choices.find(c=>c.type===type&&(!id||c.card===id));}
function action(s,p,c,vals={}){
  assert(c,'missing choice');
  const {label,description,fields,...a}=c;
  for(const field of fields)a[field.name]=vals[field.name]??(field.multiple?field.options.map(o=>o.value):field.options[0]?.value);
  engine.act(s,p,a);
}
function fixture(s,key,value){const [a,b,c]=s.players;a.hand=[{id:'test',key,...(value!==undefined?{value}:{})}];b.hand=[];c.hand=[];return [a,b,c];}
test('illegal burn on empty or protected board never spends card or move',()=>{
  const s=setup(),[a,b]=fixture(s,'burn100');
  b.regions[0].cards=[{key:'vote',value:200,id:'v'},{key:'protect',id:'prot'}];
  assert.equal(choice(s,a,'play','test'),undefined);
  assert.throws(()=>engine.act(s,a,{type:'play',card:'test',target:b.id,turnId:s.turnId}),/لم يُخصم/);
  assert.equal(s.moves,3);assert.equal(a.hand.length,1);
  b.regions[0].cards.pop();assert(choice(s,a,'play','test'));
});
test('burnCard, fee and extraDraw exclude no-effect options',()=>{
  for(const key of ['burnCard','fee','extraDraw']){
    const s=setup(),[a]=fixture(s,key);
    if(key==='extraDraw')s.deck=[];
    assert.equal(choice(s,a,'play','test'),undefined,key);
    assert.equal(s.moves,3);
  }
});
test('invalid stale destination rejected atomically',()=>{
  const s=setup(),[a]=fixture(s,'vote',500);
  assert.throws(()=>engine.act(s,a,{type:'play',card:'test',region:999,turnId:s.turnId}),/لم يُخصم/);
  assert.equal(a.hand[0].value,500);assert.equal(s.moves,3);
});
test('balanced and original swap both supported, locked regions not counted twice',()=>{
  for(const rule of ['balanced','classic']){
    const s=setup(3,{swapRule:rule}),[a,b]=fixture(s,'swap');
    a.regions[0].cards=[{id:'a',key:'vote',value:20}];b.regions[0].cards=[{id:'b',key:'vote',value:500}];
    action(s,a,choice(s,a,'play','test'),{region:a.regions[0].id,target:b.id});
    const v=engine.view(s,b);assert.equal(v.pending.source,a.name);assert.equal(v.pending.target,b.name);
    action(s,b,choice(s,b,'accept'),{region:b.regions[0].id});
    assert.deepEqual([a.points,b.points],rule==='balanced'?[30,510]:[520,520]);
    assert(a.regions[0].locked&&b.regions[0].locked);
    assert.equal(engine.view(s,a).players[0].boardScore,0);
  }
});
test('judge expulsion of unrelated player preserves pending attack',()=>{
  const s=setup(3,{mode:'human'}),[a,b,c]=fixture(s,'burn100');
  b.regions[0].cards=[{id:'v',key:'vote',value:100}];
  action(s,a,choice(s,a,'play','test'),{target:b.id});
  assert.equal(s.pending.kind,'response');
  action(s,s.judge,choice(s,s.judge,'expel'),{target:c.id});
  assert.equal(s.pending.kind,'response');
  assert.equal(s.pending.target,b.id);
});
test('setup formats preserve deck totals and all district allocation sizes',()=>{
  for(let n=3;n<=6;n++)for(const [format,bank,cycles] of [['quick',72,1],['standard',100,3],['classic',149,n]]){
    const s=setup(n,{format});
    assert.equal(s.cycles,cycles);
    assert.equal(s.deck.length+s.players.reduce((sum,p)=>sum+p.hand.length,0),bank);
    assert.equal(new Set(s.players.flatMap(p=>p.regions.map(r=>r.id))).size,n==5?25:24);
  }
});
test('public response context identifies source target and hides other hands',()=>{
  const s=setup(),[a,b,c]=fixture(s,'burn100');
  b.regions[0].cards=[{id:'v',key:'vote',value:120}];b.hand=[{id:'secret',key:'cancel'}];
  action(s,a,choice(s,a,'play','test'),{target:b.id});
  const v=engine.view(s,c);
  assert.equal(v.pending.source,a.name);assert.equal(v.pending.target,b.name);
  assert(!JSON.stringify(v).includes('"id":"secret"'));assert.equal(v.ledger,undefined);
  action(s,b,choice(s,b,'respond','secret'));
  assert.equal(b.regions[0].cards.length,1);
});
test('all 3–6 player quick matches complete under deterministic eligible play',()=>{
  for(let n=3;n<=6;n++){
    const s=setup(n);
    let steps=0;
    while(s.phase!=='finished'&&steps++<400){
      if(s.phase==='intermission'){engine.tick(s,Date.now()+60000);continue;}
      if(s.pending){
        // Automatically resolve only due public timer; no hidden-hand access.
        assert(engine.tick(s,Math.max(s.pending.deadline??0,Date.now())+1));
        continue;
      }
      const p=s.players.find(p=>p.id===s.turn);
      const v=engine.view(s,p);
      const vote=v.choices.find(x=>x.type==='play'&&v.hand.find(c=>c.id===x.card)?.key==='vote');
      const c=vote??v.choices.find(x=>x.type==='end');
      action(s,p,c);
      assert(s.moves>=0);
      assert(s.players.every(p=>p.regions.every(r=>r.cards.filter(c=>c.key==='vote'||typeof c.as==='number').length<=4)));
    }
    assert.equal(s.phase,'finished','n='+n);
    assert.equal(s.results.length,1);assert.equal(s.results[0].rows.length,n);
  }
});
test('spectator endpoint exposes only public board, and heartbeat / create does not require a DB migration',async()=>{
  const rows=new Map();
  const store=async(op,code,revision,state)=>{
    if(op==='create'){rows.set(code,{state:structuredClone(state),revision:1});return true;}
    if(op==='read')return rows.has(code)?structuredClone(rows.get(code)):null;
    if(op==='write'){if(rows.get(code)?.revision!==revision)return false;rows.set(code,{state:structuredClone(state),revision:revision+1});return true;}
  };
  const api=createHandler(store);
  const request=body=>new Promise(resolve=>api({method:'POST',body},{setHeader(){},status(status){this.code=status;return this},json(payload){resolve({status:this.code,payload});}}));
  const {payload:host,status}=await request({op:'create',mode:'auto',name:'Host'});assert.equal(status,201);assert.equal(host.state.format,'standard');assert.equal(host.state.swapRule,'balanced');
  await request({op:'join',code:host.code,name:'P2'});await request({op:'join',code:host.code,name:'P3'});
  const get=await request({op:'get',code:host.code,token:host.token});
  assert(!get.payload.state.choices.some(x=>x.type==='start'));
  const selected=await request({op:'act',code:host.code,token:host.token,action:{type:'setDistrictMode',districtMode:'random'}});
  assert.equal(selected.status,200);assert(selected.payload.state.choices.some(x=>x.type==='start'));
  const launched=await request({op:'act',code:host.code,token:host.token,action:{type:'start',first:get.payload.state.me}});
  assert.equal(launched.status,200);assert(launched.payload.state.hand.length);
  const spec=await request({op:'spectate',code:host.code});
  assert.equal(spec.status,200);assert.equal(spec.payload.state.phase,'playing');
  for(const secret of ['hand','choices','ledger','entries','inspection','token','discard'])assert.equal(spec.payload.state[secret],undefined);
  assert(!JSON.stringify(spec.payload).includes(launched.payload.state.hand[0].id));
});

test('manual district selection requires precise unique picks and readiness for every seat',()=>{
  for(let n=3;n<=6;n++){
    const ps=Array.from({length:n},(_,i)=>({id:'p'+i,name:'P'+i}));
    const s={phase:'lobby',mode:'auto',host:ps[0],judge:{id:'auto'},players:ps,format:'quick',swapRule:'balanced',districtMode:'undecided'};
    engine.normalize(s);
    assert(!choice(s,ps[0],'start'));
    action(s,ps[0],choice(s,ps[0],'setDistrictMode'),{districtMode:'manual'});
    const quota=engine.view(s,ps[0]).districtLimit;
    assert.throws(()=>engine.start(s,ps[0],{first:ps[0].id}),/أكمل/);
    assert.throws(()=>action(s,ps[0],choice(s,ps[0],'districts'),{districts:[0]}),/بالضبط/);
    for(const p of ps){
      const c=choice(s,p,'districts');
      const picked=c.fields[0].options.slice(0,quota).map(o=>o.value);
      action(s,p,c,{districts:picked});
    }
    assert(choice(s,ps[0],'start'));
    const before=ps.map(p=>[...p.districts]);
    engine.start(s,ps[0],{first:ps[0].id});
    assert.deepEqual(ps.map(p=>p.regions.map(r=>r.id)),before);
    assert.equal(new Set(ps.flatMap(p=>p.regions.map(r=>r.id))).size,n*quota);
  }
});
test('switching district method clears previous reservations and automatic draw is equal',()=>{
  const ps=Array.from({length:3},(_,i)=>({id:'p'+i,name:'P'+i}));
  const s={phase:'lobby',mode:'auto',host:ps[0],judge:{id:'auto'},players:ps,districtMode:'undecided'};
  engine.normalize(s);
  action(s,ps[0],choice(s,ps[0],'setDistrictMode'),{districtMode:'manual'});
  action(s,ps[0],choice(s,ps[0],'districts'),{districts:[0,1,2,3,4,5,6,7]});
  assert(!choice(s,ps[1],'districts').fields[0].options.some(o=>o.value===0));
  action(s,ps[0],choice(s,ps[0],'setDistrictMode'),{districtMode:'random'});
  assert(ps.every(p=>p.districts.length===0));
  assert(!choice(s,ps[0],'districts'));
  engine.start(s,ps[0],{first:ps[0].id});
  assert(ps.every(p=>p.regions.length===8));
});

test('balanced opening hands guarantee positive votes and keep every card unique across all formats',()=>{
 for(let n=3;n<=6;n++)for(const format of ['quick','standard','classic'])for(let run=0;run<15;run++){
   const ps=Array.from({length:n},(_,i)=>({id:'p'+i,name:'P'+i}));
   const s={phase:'lobby',mode:'auto',host:ps[0],judge:{id:'auto'},players:ps,format,dealRule:'balanced',districtMode:'random'};
   engine.normalize(s);engine.start(s,ps[0],{first:ps[0].id});
   assert(ps.every(p=>p.hand.filter(c=>c.key==='vote'&&c.value>0).length>=2));
   assert.equal(ps[0].hand.length,7);assert(ps.slice(1).every(p=>p.hand.length===5));
   const cards=[...s.deck,...ps.flatMap(p=>p.hand)];
   assert.equal(new Set(cards.map(c=>c.id)).size,cards.length);
   assert.equal(cards.length,engine.formats[format].bank);
 }
});
