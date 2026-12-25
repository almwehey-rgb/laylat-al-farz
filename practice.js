(function(root){
'use strict';
const E=root.ElectionEngine;
const KEY='laylat-practice-v2';
const PLAYER='practice-player';
const names=['بدر','فيصل','نورة','فهد','ريم','يوسف','مريم','حمد','شيخة','جاسم','سارة','سالم','دلال','ناصر','لولو','خالد','دانة','عبدالله','هند','راشد'];
let game=null,temporary=false;
const problem=(message,status=422)=>Object.assign(new Error(message),{status});
const storageProblem=()=>problem('مساحة المتصفح ما تكفي لحفظ هذا التدريب. جرّب عددًا أقل من المرشحين.');
// Before allocating a user-sized array, check whether even the opening cards
// would fit a typical 5 MiB localStorage save. Actual quota is checked on write.
const cardBytes=2*JSON.stringify({id:'0'.repeat(36),key:'vote'}).length;
function load(){
  if(game)return game;
  try{const saved=JSON.parse(localStorage.getItem(KEY));if(saved?.practice&&saved.players?.some(p=>p.id===PLAYER))game=saved;}catch{}
  if(game)E.normalize(game);
  return game;
}
function save(state=game){
  if(temporary)return;
  try{localStorage.setItem(KEY,JSON.stringify(state));}
  catch(error){
    if(error.name==='QuotaExceededError'||error.name==='NS_ERROR_DOM_QUOTA_REACHED'){
      // setItem is atomic. Reload the previous good save on the next request.
      game=null;
      throw storageProblem();
    }
    // A browser with storage turned off can still use this tab in memory.
  }
}
const human=()=>game.players.find(p=>p.id===PLAYER);
function result(){return {code:'PRACTICE',token:'practice',state:E.view(game,human())};}
function create(name,participants=3,difficulty='normal'){
  const count=Number(participants);
  if(!Number.isSafeInteger(count)||count<3)throw problem('أدخل عددًا صحيحًا من ٣ مرشحين أو أكثر.');
  if(E.bankSize({format:'quick',players:{length:count}})*cardBytes>5*1024*1024)throw storageProblem();
  const me={id:PLAYER,name,role:'player',seenAt:Date.now()};
  const players=[me];
  for(let i=0;i<count-1;i++){
    const suffix=i<names.length?'':' '+(Math.floor(i/names.length)+1);
    const botName=names[i%names.length]+suffix;
    players.push({id:'bot-'+i,name:botName===me.name?botName+' (آلي)':botName,role:'player'});
  }
  const next={practice:true,mode:'auto',phase:'lobby',host:me,judge:{id:'auto',name:'الحكم الآلي',role:'judge',auto:true},players,format:'quick',swapRule:'balanced',districtMode:'undecided',dealRule:'balanced',deckProfile:'balanced',difficulty:['easy','normal','hard'].includes(difficulty)?difficulty:'normal',gameRevision:0};
  E.normalize(next);save(next);game=next;return result();
}
function actionFrom(choice,values={}){
  const {label,description,fields,...action}=choice;
  for(const f of fields)action[f.name]=values[f.name]??(f.multiple?f.options.map(o=>o.value):f.options[0]?.value);
  return action;
}
const pointsOf=p=>p?.boardScore??0;
function chooseOption(options,fn){
  let best,score=-Infinity;
  for(const option of options){
    const n=fn(option);
    if(n>score){best=option;score=n;}
  }
  return best?.value;
}
function minVotes(field,minimum){
  const cards=field.options.map(o=>({value:o.value,n:Number(o.label.match(/ · (\d+)$/)?.[1]??0)}));
  if(cards.reduce((sum,c)=>sum+c.n,0)<minimum)return cards.map(c=>c.value);
  // Minimum printed total >= required; at equal total, discard fewer cards.
  const best=new Map([[0,[]]]);
  for(const card of cards){
    if(!card.n)continue;
    for(const [sum,ids] of [...best]){
      if(sum>=minimum)continue;
      const total=sum+card.n,next=[...ids,card.value];
      if(!best.has(total)||best.get(total).length>next.length)best.set(total,next);
    }
  }
  const reachable=[...best.keys()].filter(n=>n>=minimum).sort((a,b)=>a-b);
  return best.get(reachable[0])??cards.map(c=>c.value);
}
function targetId(choice,view,players){
  const field=choice.fields.find(f=>f.name==='target');
  if(!field)return null;
  const key=choice.as??view.hand.find(c=>c.id===choice.card)?.key;
  return chooseOption(field.options,o=>{
    const other=players.get(o.value);
    if(key==='swap')return Math.max(0,...other.regions.filter(r=>!r.locked&&r.votes?.length).map(r=>r.score??0));
    if(key==='burnCard'||key==='exchange')return (other?.handCount??0)*60+pointsOf(other)/4;
    return pointsOf(other);
  });
}
function botAction(view,difficulty='normal'){
  const choices=view.choices;
  if(!choices.length)return null;
  const players=new Map(view.players.map(p=>[p.id,p]));
  const regionsById=new Map();
  for(const p of view.players)for(const r of p.regions)regionsById.set(r.id,r);
  const own=players.get(view.me);
  const keyFor=c=>c.as??view.hand.find(h=>h.id===c.card)?.key;
  let chosen;
  if(view.pending){
    const direct=choices.find(c=>c.type==='respond'&&keyFor(c)==='reverse')??choices.find(c=>c.type==='respond'&&keyFor(c)==='cancel');
    const accept=choices.find(c=>c.type==='accept');
    const must=choices.find(c=>['burnVotes','burnCard','steal','pay','allocate','redirect','confidenceVote'].includes(c.type));
    chosen=direct??must??accept??choices.find(c=>c.type==='pass'||c.type==='decline')??choices[0];
  }else{
    const rank=c=>{
      if(c.type==='end')return 0;
      if(c.type!=='play')return -8;
      const key=keyFor(c),card=view.hand.find(h=>h.id===c.card);
      const regions=c.fields.find(f=>f.name==='region')?.options??[];
      const best=Math.max(0,...regions.map(o=>regionsById.get(o.value)?.score??0));
      const target=players.get(targetId(c,view,players));
      if(typeof key==='number'||key==='vote'){
        const value=typeof key==='number'?key:card?.value??0;
        return value===0?-1:12+value/14+(regions.some(o=>regionsById.get(o.value)?.double)?12:0);
      }
      switch(key){
        case 'double':return best/12+4;
        case 'protect':return best/30+5;
        case 'swap':return best/24+pointsOf(target)/80+8;
        case 'burn100':case 'burn200':case 'burn300':return 7+Math.min(pointsOf(target),Number(key.slice(4)))/15;
        case 'steal':return Math.max(0,...(target?.regions??[]).filter(r=>!r.locked).map(r=>r.score??0))/13+8;
        case 'extraMove':return 60;
        case 'extraDraw':return view.hand.length<6?30:8;
        case 'immunity':return own?.immunity?7:17;
        case 'fee':return 20;
        case 'recover':return 17;
        case 'count':return pointsOf(own)>=Math.max(...view.players.filter(p=>p.id!==view.me).map(pointsOf))?35:-6;
        case 'adjourn':case 'resign':return -5;
        case 'confidence':return pointsOf(target)>pointsOf(own)?22:-3;
        case 'rest':return 17;
        case 'burnCard':return 8+(target?.handCount??0);
        case 'exchange':return view.hand.length<4?20:-3;
        default:return 5;
      }
    };
    const scores=new Map(choices.map(c=>[c,rank(c)]));
    const ranked=[...choices].sort((a,b)=>scores.get(b)-scores.get(a));
    if(difficulty==='easy'){
      const playable=ranked.filter(c=>c.type==='play'&&scores.get(c)>0);
      chosen=playable.length?playable[Math.floor(Math.random()*Math.min(playable.length,4))]:ranked[0];
    }else if(difficulty==='hard'){
      const threats=Math.max(0,...view.players.filter(p=>p.id!==view.me).map(pointsOf));
      const hardRank=c=>scores.get(c)+(keyFor(c)==='protect'&&pointsOf(own)>100?12:0)+(keyFor(c)==='rest'&&threats>pointsOf(own)?10:0)+(keyFor(c)==='double'&&pointsOf(own)>100?8:0);
      chosen=ranked.sort((a,b)=>hardRank(b)-hardRank(a))[0];
    }else chosen=ranked[0];
  }
  const values={};
  for(const f of chosen.fields){
    const key=keyFor(chosen);
    if(f.multiple&&['burnVotes','pay'].includes(chosen.type)){
      values[f.name]=minVotes(f,Number(chosen.label.match(/\d+/)?.[0]??100));continue;
    }
    if(f.name==='targets'&&f.multiple){
      values.targets=[...f.options].sort((a,b)=>pointsOf(players.get(b.value))-pointsOf(players.get(a.value)))
        .slice(0,f.max).map(o=>o.value);
      continue;
    }
    if(f.name==='target'){values[f.name]=targetId(chosen,view,players)??f.options[0].value;continue;}
    if(f.name==='region'||f.name==='to'){
      values[f.name]=chooseOption(f.options,o=>{
        const r=regionsById.get(o.value);
        if(!r)return 0;
        if(['steal','accept'].includes(chosen.type)||['double','protect','swap'].includes(key))return r.score??0;
        // Spread enough votes to qualify for the district bonus, unless a
        // double or protection makes concentration worthwhile.
        const spread=r.group&&!own.districtBonus&&r.score<60&&
          !own.regions.some(q=>!q.locked&&q.group===r.group&&q.score>=60);
        const pair=r.group&&!own.districtBonus&&r.score<100&&
          own.regions.some(q=>!q.locked&&q.group===r.group&&q.score>=100);
        return (spread?65:pair?45:0)+(r.double?1000:0)+(r.protected?150:0)+(r.score??0)/8-(r.votes?.length??0)*2;
      });continue;
    }
    if(f.name==='vote'){
      const target=view.players.find(p=>p.name===view.pending?.target);
      values[f.name]=Boolean(target&&target.id!==view.me&&pointsOf(target)>pointsOf(own));continue;
    }
    if(f.name==='from'){values[f.name]=chooseOption(f.options,o=>Number(o.label.match(/\d+/)?.[0]??50));continue;}
    values[f.name]=f.options[0]?.value;
  }
  return actionFrom(chosen,values);
}
function advanceBot(){
  if(game.phase!=='playing')return false;
  const pending=game.pending;
  const chooser=!pending?game.turn:pending.kind==='redirect'?pending.swap.source:pending.chooser;
  const passed=new Set(pending?.passed);
  for(const bot of game.players){
    if(bot.id===PLAYER||bot.out||(chooser&&bot.id!==chooser))continue;
    if(pending?.kind==='vote'&&Object.hasOwn(pending.votes,bot.id))continue;
    if(passed.has(bot.id)&&pending.swap?.target!==bot.id)continue;
    const view=E.view(game,bot);
    const action=botAction(view,game.difficulty);
    if(!action)continue;
    try{E.act(game,bot,action);game.gameRevision++;return true;}catch(error){
      console.warn('Practice decision skipped',error.message);
      const pass=view.choices.find(c=>c.type==='pass'||c.type==='end');
      if(pass){try{E.act(game,bot,actionFrom(pass));game.gameRevision++;return true;}catch{}}
    }
  }
  return false;
}
async function request(op,input){
  if(op==='create')return create(input.name||'أنت',input.participants,input.difficulty);
  if(!load())throw problem('لا يوجد تدريب محفوظ. ابدأ تدريبًا جديدًا.',404);
  if(op==='get'){
    const previous=game.gameRevision;
    if(E.tick(game))game.gameRevision++;
    else{
      // Keep the wait between human turns manageable without blocking the UI.
      const steps=Math.ceil(game.players.length/6),until=Date.now()+16;
      for(let i=0;i<steps;i++){
        const pending=game.pending;
        if(!advanceBot()||Date.now()>=until)break;
        if(game.pending&&game.pending!==pending&&E.view(game,human()).choices.length)break;
      }
    }
    if(game.gameRevision!==previous)save();
    return result();
  }
  if(op!=='act')throw problem('التدريب فردي ولا يحتاج دعوة.');
  if(E.tick(game)){game.gameRevision++;save();throw problem('انتهت المهلة. حدّث الطاولة.',409);}
  try{
    if(input.action.type==='start')E.start(game,human(),input.action);
    else {
      E.act(game,human(),input.action);
      // Leave every district available to the human until they confirm.
      if(input.action.type==='districts'&&game.districtMode==='manual'){
        for(const bot of game.players)if(bot.id!==PLAYER)bot.districts=[];
        E.fillDistricts(game);
      }
    }
    game.gameRevision++;save();return result();
  }catch(error){throw problem(error.message);}
}
// An instant, in-memory walkthrough. It must never replace the player's
// normal saved practice game, even when actions are played or retried.
function demo(){
  temporary=true;
  create('أنت',12);
  E.act(game,human(),{type:'setDistrictMode',districtMode:'random'});
  E.start(game,human(),{first:PLAYER});
  return result();
}
root.ElectionPractice={request,chooseAction:botAction,demo};
})(window);
