'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const crypto = require('node:crypto');
const E = require('../lib/engine.cjs');
const script = fs.readFileSync(require.resolve('../app.js'),'utf8');

function ui(compact=true) {
  const elements = new Map();
  const clocks = [];
  function element(id) {
    if (!elements.has(id)) {
      const classes = new Set();
      const handlers = {};
      elements.set(id,{
        dataset:{},open:false,hidden:false,innerHTML:'',style:{removeProperty(){}},
        addEventListener(event, fn){handlers[event]=fn;},
        showModal(){this.open=true;},close(){this.open=false;handlers.close?.();},
        replaceChildren(){this.innerHTML='';},setAttribute(){},
        querySelector(){return null;},querySelectorAll(){return [];},
        classList:{
          contains:c=>classes.has(c),toggle:(c,on)=>on?classes.add(c):classes.delete(c),
          add:c=>classes.add(c),remove:c=>classes.delete(c)
        }
      });
    }
    return elements.get(id);
  }
  clocks.push(element('clock'));
  const document = {
    getElementById:element,body:element('body'),documentElement:element('html'),
    querySelector:()=>null,querySelectorAll:q=>q==='[data-decision-clock]'?clocks:[],addEventListener(){}
  };
  const storage={getItem(){},removeItem(){}};
  const context = vm.createContext({
    window:{matchMedia:()=>({matches:compact})},document,crypto,URL,URLSearchParams,
    sessionStorage:storage,localStorage:storage,location:{href:'https://example.test/',search:''},
    setInterval(){},setTimeout(){},clearTimeout(){}
  });
  const run=code=>vm.runInContext(code,context);
  run(script+'\nsession={code:"TEST55"};');
  const apply=view=>{
    context.view=view;
    run('applyState({state:view})');
    return element('room').innerHTML;
  };
  return {apply,run,element};
}
function match() {
  const players=Array.from({length:12},(_,i)=>({id:'p'+i,name:'مرشح '+i,role:'player'}));
  const s={players,host:{id:'p0'},judge:{id:'judge',role:'judge',auto:true},phase:'lobby',
    mode:'auto',format:'quick',swapRule:'balanced',deckProfile:'balanced',districtMode:'random',dealRule:'balanced'};
  E.normalize(s);E.start(s,s.host,{first:'p0'});
  const [first,me]=players;
  me.hand=[{id:'plan',key:'vote',value:60},{id:'reply',key:'cancel'}];
  me.regions[0].id=0;
  return {s,first,me,view:()=>E.view(s,me),next:()=>E.act(s,first,{type:'end',turnId:s.turnId})};
}
function prepare(page) {
  page.run("showCard('plan')");
  const fields=page.element('action-fields');
  assert.match(fields.innerHTML,/data-save-plan/);
  fields.querySelectorAll=()=>[{dataset:{planField:'region'},value:'0'}];
  fields.onclick({target:{closest:selector=>selector.includes('data-save-plan')?{dataset:{savePlan:'plan'}}:null}});
  assert.match(page.element('room').innerHTML,/plan-star/);
  assert.equal(page.element('action-dialog').open,false);
}
for (const compact of [true,false]) test('private draft preselects a legal target and waits for confirmation '+(compact?'on mobile':'on desktop'),()=>{
  const page=ui(compact),{view,next,s,me}=match();
  page.apply(view());
  prepare(page);
  page.run("tableInfo('help')");
  next();
  const html=page.apply(view());
  assert.equal(page.element('table-info').open,false);
  assert.match(page.element('table-moment').innerHTML,/دورك الآن/);
  assert.match(html,/data-direct-confirm/);
  assert.equal(page.run('directValues.region'),0);
  assert.equal(page.run('locked'),false);
  assert.equal(s.moves,3);
  assert.equal(me.regions[0].cards.length,0);
  assert.equal(page.element('clock').hidden,false);
  page.run("tableInfo('help')");
  page.apply({...view(),notice:'تحديث آخر'});
  assert.equal(page.element('table-info').open,true);
  assert.equal(page.run('directValues.region'),0);
});
test('a stale target is removed, a missing card discards its draft',()=>{
  for(const removed of [true,false]) {
    const page=ui(),{me,next,view}=match();
    page.apply(view());prepare(page);
    if(removed)me.hand.shift();
    else me.regions[0].locked=true;
    next();
    assert.doesNotMatch(page.apply(view()),/data-direct-confirm|plan-star/);
    assert.equal(page.run('turnPlan'),null);
    assert.equal(page.run('directChoice?.card'),removed?undefined:'plan');
    assert.equal(page.run('directValues.region'),undefined);
  }
});
test('a real response clears overlays, exposes instructions and preserves a live choice across polls',()=>{
  const page=ui(),{first,s,me,view}=match();
  page.apply(view());
  page.run("showCard('reply')");
  assert.doesNotMatch(page.element('action-fields').innerHTML,/data-save-plan/);
  page.element('extras-dialog').open=true;
  first.hand=[{key:'rest',id:'attack'}];
  E.act(s,first,{type:'play',target:me.id,turnId:s.turnId,card:'attack'});
  const html=page.apply(view());
  assert.match(html,/شلون أرد/);
  assert.equal(page.element('extras-dialog').open,false);
  assert.equal(page.element('action-dialog').open,false);
  assert.match(page.element('table-moment').innerHTML,/تقدر ترد/);
  assert.match(page.element('clock').textContent,/وقت الرد/);
  page.run("showCard('reply')");
  assert.equal(page.element('action-dialog').open,true);
  page.apply({...view(),notice:'تحديث آخر'});
  assert.equal(page.element('action-dialog').open,true);
});
test('lap details expose the next opener and close on turn arrival',()=>{
  const page=ui(),{view,next}=match();
  const before={...view(),lapFirst:'p0',nextLapFirst:'p8'};
  assert.match(page.apply(before),/data-info="lap"/);
  page.run("tableInfo('lap')");
  assert.match(page.element('info-content').innerHTML,/مرشح 8/);
  next();
  page.apply(view());
  assert.equal(page.element('table-info').open,false);
});
test('a plan can be cancelled and does not follow the player into the next turn',()=>{
  const page=ui(),{view,next}=match();
  page.apply(view());prepare(page);
  page.run("showCard('plan')");
  const fields=page.element('action-fields');
  assert.match(fields.innerHTML,/data-clear-plan/);
  fields.onclick({target:{closest:s=>s.includes('data-clear-plan')?{dataset:{}}:null}});
  assert.equal(page.run('turnPlan'),null);
  next();
  assert.doesNotMatch(page.apply(view()),/plan-star|data-direct-confirm/);
  assert.equal(page.run('directChoice'),null);
});
