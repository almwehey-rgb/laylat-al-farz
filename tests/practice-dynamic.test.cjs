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
  return {request,act:action=>request('act',{action}),localStorage};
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
