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
function match(parallel=false) {
  const players=Array.from({length:12},(_,i)=>({id:'p'+i,name:'مرشح '+i,role:'player'}));
  const s={parallel,players,host:{id:'p0'},judge:{id:'judge',role:'judge',auto:true},phase:'lobby',
    mode:'auto',format:'quick',swapRule:'balanced',deckProfile:'balanced',districtMode:'random',dealRule:'balanced'};
  E.normalize(s);E.start(s,s.host,{first:'p0'});
  const [first,me]=players;
  me.hand=[{id:'plan',key:'vote',value:60},{id:'reply',key:'cancel'}];
  // The draft target must be zero even when the random deal already
  // put district zero on a different tile. Keep every tile ID unique.
  const zero=players.flatMap(p=>p.regions).find(r=>r.id===0);
  [me.regions[0].id,zero.id]=[zero.id,me.regions[0].id];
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

function submit(page,selector,dataset={}) {
  return JSON.parse(page.run(`
    globalThis.response=null;
    quickAction=action=>{globalThis.response=action;};
    roomClick({target:{closest:s=>s===${JSON.stringify(selector)}?{dataset:${JSON.stringify(dataset)}}:null}});
    JSON.stringify(response)
  `));
}
function passRally(s,actor) {
  const {pendingId,turnId}=E.view(s,actor).choices.find(c=>c.type==='rallyPass');
  E.act(s,actor,{type:'rallyPass',pendingId,turnId});
}
for (const compact of [true,false]) test('private group selection survives other responses and requires confirmation '+(compact?'on mobile':'on desktop'),()=>{
  const page=ui(compact),{s,first,me,view}=match(true);
  const initial=view();
  assert.match(page.apply(initial),/rally-pass/);
  assert.match(page.element('clock').textContent,/وقت الاختيار/);
  page.run("showCard('reply')");
  assert.match(page.element('action-fields').innerHTML,/للأصوات والحماية والدبل/);
  page.run("byId('action-dialog').close(); showCard('plan'); chooseDirect('region',0)");
  assert.match(page.element('room').innerHTML,/data-direct-confirm/);
  assert.equal(s.pending.submitted[me.id],undefined);
  passRally(s,first);
  const count={};
  page.element('room').querySelector=selector=>selector==='.rally-count bdi'?count:null;
  page.apply(view());
  assert.equal(count.textContent,page.run('rallyCount(state.pending)'));
  assert.match(page.apply({...view(),notice:'تحديث آخر'}),/data-direct-confirm/);
  assert.equal(page.run('directValues.region'),0);
  assert.equal(s.pending.submitted[me.id],undefined);
  const action=submit(page,'[data-direct-confirm]');
  assert.deepEqual(action,{type:'rally',turnId:s.turnId,pendingId:s.pending.id,card:'plan',region:0});
  E.act(s,me,action);
  const committed=page.apply(view());
  assert.match(committed,/سجّلنا اختيارك/);
  assert.doesNotMatch(committed,/rally-pass|data-direct-confirm|data-save-plan/);
  assert.equal(page.element('clock').hidden,true);
  assert.equal(me.regions[0].cards.length,0);
  assert.equal(E.view(s,first).pending.submitted,2);
  for(const p of s.players.slice(2))passRally(s,p);
  assert.doesNotMatch(page.apply(view()),/rally-hub/);
  assert.equal(me.regions[0].cards[0].id,'plan');
  assert.equal(s.moves,2);
  assert.equal(s.turn,first.id);
});

test('one tap passes, retains cards and shows the next group opportunity before an individual turn',()=>{
  const page=ui(),{s,me,view}=match(true);
  const initial=view();
  page.apply(initial);
  page.run("handFilter='playable'");
  const action=submit(page,'[data-choice]',{choice:String(initial.choices.findIndex(c=>c.type==='rallyPass'))});
  assert.deepEqual(action,{type:'rallyPass',turnId:s.turnId,pendingId:s.pending.id});
  E.act(s,me,action);
  const waiting=page.apply(view());
  assert.match(waiting,/data-hand="plan"/);
  assert.doesNotMatch(waiting,/rally-pass/);
  for(const p of s.players)if(p!==me)passRally(s,p);
  assert.equal(me.hand.length,2);
  const interval=view().rallyInterval??6;
  const afterBreak=s.players[s.orders[0][interval]];
  const later=E.view(s,afterBreak);
  assert.equal(later.turnsAhead,later.untilRally);
  assert.match(page.apply(later),/جماعي بعد/);
  page.run("tableInfo('lap')");
  assert.match(page.element('info-content').innerHTML,/اختيارك سرّي/);
  for(let i=0;i<interval;i++){
    const player=s.players.find(p=>p.id===s.turn);
    E.act(s,player,{type:'end',turnId:s.turnId});
  }
  assert.match(page.apply(E.view(s,afterBreak)),/الثانية/);
  assert.equal(page.element('table-info').open,false);
  assert.match(page.element('table-moment').innerHTML,/الكل يلعب الحين/);
});

test('turn meter counts down to the nearest group or individual play and opens both details',()=>{
  const page=ui(),{s,view}=match(true);
  for(const p of s.players)passRally(s,p);
  const initial={...view(),rallyInterval:4,turnsAhead:7,untilRally:4};
  const status=v=>page.apply({...initial,...v}).match(/<button [^>]*class="turn-position queue-link[^]*?<\/button>/)?.[0]??'';
  const first=status({});
  assert.match(first,/جماعي بعد 4 أدوار/);
  assert.equal((first.match(/class="left"/g)||[]).length,4);
  assert.match(first,/data-info="lap"/);
  submit(page,'[data-info]',{info:'lap'});
  const details=page.element('info-content').innerHTML;
  assert.match(details,/اللعب الجماعي بعد 4 أدوار/);
  assert.match(details,/قبلك 7/);
  assert.match(details,/الدور الثامن/);
  const approaching=status({turnsAhead:3,untilRally:3});
  assert.match(approaching,/جماعي بعد 3 أدوار/);
  assert.equal((approaching.match(/class="left"/g)||[]).length,3);
  assert.match(status({turnsAhead:2}),/دورك بعد دورين/);
  assert.match(status({turnsAhead:1}),/أنت التالي/);
  assert.match(status({turnsAhead:1,untilRally:1}),/جماعي بعد هالدور/);
  assert.equal(status({turnsAhead:null,untilRally:null}),'');
  assert.equal(status({parallel:false}),'');
  assert.equal(status({paused:true}),'');
  const legacy=status({rallyInterval:undefined,untilRally:6});
  assert.match(legacy,/جماعي بعد 6 أدوار/);
  assert.equal((legacy.match(/class="left"/g)||[]).length,6);
});

test('group stage label, rules and pace selection agree in four- and six-turn rooms',()=>{
  const page=ui(),{view}=match(true);
  const initial=view();
  for(const [interval,stage,word,pace,summary] of [[4,3,'الثالثة','parallel','ثلاث مرات'],[6,2,'الثانية','six','مرتين']]){
    const html=page.apply({...initial,rallyInterval:interval,pending:{...initial.pending,stage}});
    assert.match(html,new RegExp('المرحلة '+stage+' من '+stage));
    assert.match(html,new RegExp(word));
    page.run("tableInfo('help')");
    assert.match(page.element('info-content').innerHTML,new RegExp(summary));
    const select={};
    page.element('action-fields').querySelector=()=>select;
    page.run("openChoice({type:'setParallel',label:'الإيقاع',fields:[{name:'pace',label:'طريقة اللعب',options:['parallel','six','sequential'].map(value=>({value,label:value}))}]})");
    assert.equal(['parallel','six','sequential'][select.value],pace);
  }
});

test('a group transfer opens the ordinary picker, survives polling, and closes at reveal',()=>{
  const page=ui(),{s,first,me,view}=match(true);
  me.regions[0].cards.push(me.hand.shift());
  const before=view(),move=before.choices.find(c=>c.type==='rallyMove');
  const html=page.apply(before);
  assert.match(html,/تقدر تنقل صوتًا بين مناطقك/);
  assert.match(html,/rally-pass/);
  assert.match(html,/rally-move/);
  assert.doesNotMatch(html,/اختر كرتًا مضيئًا/);
  assert.equal(submit(page,'[data-choice]',{choice:String(before.choices.indexOf(move))}),null);
  assert.equal(page.element('action-dialog').open,true);
  assert.match(page.element('action-fields').innerHTML,/<select name="0"/);
  assert.equal(page.run('chosen.fields[0].name'),'transfer');
  passRally(s,first);
  page.apply(view());
  assert.equal(page.element('action-dialog').open,true);
  assert.equal(s.pending.submitted[me.id],undefined);
  E.act(s,me,{type:'rallyMove',turnId:s.turnId,pendingId:s.pending.id,transfer:0});
  assert.doesNotMatch(page.apply(view()),/rally-move|rally-pass/);
  assert.equal(page.element('action-dialog').open,false);
  assert.equal(me.regions[0].cards.length,1);
  for(const p of s.players.slice(2))passRally(s,p);
  assert.equal(me.regions[0].cards.length,0);
});

test('preview is private, accounts for doubles and never edits the district before confirmation',()=>{
  const page=ui(true),{s,me,view}=match(true);
  me.regions[0].cards=[{id:'d',key:'double'},{id:'v',key:'vote',value:40}];
  page.apply(view());
  page.run("showCard('plan');chooseDirect('region',0)");
  const html=page.element('room').innerHTML;
  assert.match(html,/تصير <bdi>200<\/bdi>/);
  assert.equal((html.match(/class="region-preview"/g)||[]).length,1);
  assert.equal(view().players[1].regions[0].score,80);
  assert.deepEqual(s.pending.submitted,{});
  page.run("clearDirect();render(state)");
  assert.doesNotMatch(page.element('room').innerHTML,/region-preview/);
});

test('after a joint pick a player may prepare another card privately, never the reserved one',()=>{
  const page=ui(true),{s,me,first,view}=match(true);
  me.hand.push({id:'other',key:'vote',value:80});
  page.apply(view());
  const choice=view().choices.find(c=>c.card==='plan');
  E.act(s,me,{...choice,region:0});
  assert.equal(view().pending.reservedCard,'plan');
  assert.equal(E.view(s,first).pending.reservedCard,undefined);
  assert.equal(E.view(s,{id:'spectator'}).pending.reservedCard,undefined);
  assert.match(page.apply(view()),/لتجهيزه لدورك/);
  page.run("showCard('plan')");
  assert.doesNotMatch(page.element('action-fields').innerHTML,/data-save-plan/);
  page.run("byId('action-dialog').close();showCard('other')");
  assert.match(page.element('action-fields').innerHTML,/data-save-plan="other"/);
  assert.equal(Object.keys(s.pending.submitted).length,1);
  assert.equal(me.regions[0].cards.length,0);
});

test('a multi-status seat stays one line on phones and retains all facts on its district board',()=>{
  const page=ui(true),{view,me}=match(true);
  me.immunity=3;me.rest=1;me.mute=1;
  const html=page.apply(view());
  assert.match(html,/class="seat condensed/);
  assert.match(html,/<small>حصانة 3<\/small>/);
  assert.match(html,/class="district-status">كرتين · حصانة 3 · حركة واحدة · صامت/);
  assert.match(html,/aria-label="عرض مناطق مرشح 1، كرتين · حصانة 3 · حركة واحدة · صامت/);
});

test('a timed objection displays a single separate decline button beside the available intervention',()=>{
  const page=ui(true),{view}=match(true);
  const current=view();
  const html=page.apply({...current,pending:{kind:'swap',accepted:true,duration:5,deadline:Date.now()+5000},
    choices:[{type:'intervene',card:'reply',label:'كسر البدل',fields:[],pendingId:'test'},
      {type:'pass',label:'لا أتدخل',fields:[],pendingId:'test'}]});
  assert.match(html,/class="objection-buttons".*كسر البدل.*class="utility decline-intervention"/);
  assert.equal((html.match(/>لا أتدخل<\/button>/g)||[]).length,1);
});

for(const compact of [true,false]) test('opponents have private votes and targetable districts '+(compact?'on mobile':'on desktop'),()=>{
  const page=ui(compact),{me,view}=match();
  me.regions[0].cards=[{id:'mine',key:'vote',value:80}];
  const current=view(),other=current.players[0];
  other.scoreHidden=true;
  delete other.boardScore;
  delete other.districtBonus;
  other.regions=[{id:92,name:'منطقتهم',voteCount:2,double:true,protected:true}];
  current.activity=[];
  const html=page.apply(current);
  assert.match(html,/أصواتك على اللوحة مخفية عن خصومك/);
  assert.match(html,/aria-label="عرض مناطق مرشح 0، [^"]+، أصوات مخفية"/);
  assert.match(html,/aria-label="عرض مناطق مرشح 1، [^"]+، 80 صوت"/);
  assert.match(html,/class="region-score">80<\/b>/);
  assert.equal((html.match(/line-icon score-lock/g)||[]).length,11);
  const picker=page.run("planEditor({id:'next',key:'swap'})");
  assert.match(picker,/<option value="p0">مرشح 0<\/option>/);
  assert.match(picker,/ · 80 صوت<\/option>/);
  assert.doesNotMatch(html+picker,/NaN|undefined/);

  // Even a response from an older server must not reveal values in the DOM.
  Object.assign(other,{boardScore:951,districtBonus:952});
  Object.assign(other.regions[0],{score:953,votes:[954,955]});
  current.discard=[{key:'vote',value:956}];
  current.choices=[{type:'play',card:'plan',label:'اختر منطقة',fields:[{name:'region',options:[{value:92,label:'منطقتهم'}]}]}];
  page.apply(current);
  page.run('directChoice=choices[0];render(state)');
  const selected=page.element('room').innerHTML;
  assert.match(selected,/data-region-target="92" class="region target"/);
  assert.match(selected,/منطقتهم.*aria-label="أصوات مخفية".*2\/4.*×2 · محمية/);
  assert.equal((selected.match(/<i class="filled">/g)||[]).length,2);
  assert.match(selected,/كرت أصوات مخفي/);
  assert.doesNotMatch(selected+page.element('extras-content').innerHTML,/95[1-6]|NaN|undefined|vote-values|region-preview/);
});

test('only the current player gets a round score before final standings, with no false first place',()=>{
  const page=ui(false),{me,first,view}=match();
  const rows=[{id:first.id,name:first.name,score:957},{id:me.id,name:me.name,score:210}];
  const current={...view(),results:[{cycle:1,rows}],turn:null,choices:[]};
  const playing=page.apply(current);
  assert.match(playing,/نتائجك في الدورات السابقة.*<strong>210<\/strong>/);
  assert.doesNotMatch(playing,/957|المركز الأول/);
  const pause=page.apply({...current,phase:'intermission'});
  assert.match(pause,/حصيلتك.*<strong>210<\/strong>/);
  assert.doesNotMatch(pause,/957|المركز الأول/);
  const judge=page.apply({...current,phase:'intermission',me:current.judge.id,mode:'manual',judge:{...current.judge,auto:false}});
  assert.match(judge,/الترتيب.*المركز الأول.*957/);
  const end=page.apply({...current,phase:'finished',ledger:rows});
  assert.match(end,/النتيجة النهائية.*المركز الأول.*957.*210/);
});

test('the secret ledger opens briefly without revealing any opponent board score',()=>{
  const page=ui(),{first,view}=match();
  const current=view();
  Object.assign(current.players[0],{scoreHidden:true,boardScore:958});
  current.ledger=[{id:first.id,name:first.name,score:959}];
  current.secretUntil=Date.now()+60000;
  page.apply(current);
  assert.match(page.element('info-content').innerHTML,/الأصوات المسجّلة.*959/);
  page.run('focusedBoard="p0";render(state)');
  assert.doesNotMatch(page.element('room').innerHTML+page.element('extras-content').innerHTML,/958|959/);
  page.run('state.secretUntil=0;updateInfoClock()');
  assert.equal(page.element('table-info').open,false);
  assert.equal(page.element('info-content').innerHTML,'');
  const untimed=page.apply({...current,secretUntil:undefined});
  assert.doesNotMatch(untimed,/data-info="secret"|959/);
});

test('a reflected burn counts hidden selections, while a normal burn still checks values',()=>{
  const page=ui(),{view,s,me,first}=match();
  const fields=page.element('action-fields'),confirm=page.element('apply-action'),total=page.element('selection-total');
  for(const player of [first,me]){
    player.regions[0].cards=[40,60].map(value=>({id:player.id+'-'+value,key:'vote',value}));
  }
  s.pending={kind:'burnVotes',id:'reflected',chooser:me.id,target:first.id,minimum:100};
  page.apply(view());
  page.run('openChoice(choices[0])');
  assert.match(fields.innerHTML,/القيم مخفية.*تكمّل الحرق تلقائيًا.*كرت 1 مخفي/);
  assert.doesNotMatch(fields.innerHTML,/ · (40|60)/);
  assert.equal(confirm.disabled,true);
  const checked=[{name:'0',value:'0'}];
  fields.querySelectorAll=selector=>selector==='input:checked'?checked:[];
  page.run('updateSelectionTotal()');
  assert.equal(confirm.disabled,false);
  assert.equal(total.textContent,'عدد الكروت المختارة 1 ✓');
  page.run("byId('action-dialog').close()");
  s.pending={kind:'burnVotes',id:'normal',chooser:me.id,target:me.id,minimum:100};
  page.apply(view());
  page.run('openChoice(choices[0])');
  assert.equal(confirm.disabled,true);
  assert.match(total.textContent,/40 \/ 100 صوت/);
  checked.push({name:'0',value:'1'});
  page.run('updateSelectionTotal()');
  assert.equal(confirm.disabled,false);
  assert.match(total.textContent,/100 \/ 100 صوت/);
});
