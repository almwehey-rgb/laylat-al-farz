(function(root){
'use strict';
const E=root.ElectionEngine;
const KEY='laylat-practice-v2';
const PLAYER='practice-player';
const names=['بدر','فيصل','نورة','فهد','ريم'];
let game=null;
const problem=(message,status=422)=>Object.assign(new Error(message),{status});
function load(){
  if(game)return game;
  try{const saved=JSON.parse(localStorage.getItem(KEY));if(saved?.practice&&saved.players?.some(p=>p.id===PLAYER))game=saved;}catch{}
  if(game)E.normalize(game);
  return game;
}
function save(){try{localStorage.setItem(KEY,JSON.stringify(game));}catch{}}
const human=()=>game.players.find(p=>p.id===PLAYER);
function result(){return {code:'PRACTICE',token:'practice',state:E.view(game,human())};}
function create(name,participants=3,difficulty='normal'){
  const count=Math.max(3,Math.min(6,Number(participants)||3));
  const me={id:PLAYER,name,role:'player',seenAt:Date.now()};
  game={practice:true,mode:'auto',phase:'lobby',host:me,judge:{id:'auto',name:'الحكم الآلي',role:'judge',auto:true},players:[me,...names.slice(0,count-1).map((name,i)=>({id:'bot-'+i,name:name===me.name?name+' (آلي)':name,role:'player'}))],format:'quick',swapRule:'balanced',districtMode:'undecided',dealRule:'balanced',deckProfile:'balanced',difficulty:['easy','normal','hard'].includes(difficulty)?difficulty:'normal',moveDuration:60,gameRevision:0};
  E.normalize(game);save();return result();
}
function actionFrom(choice,values={}){
  const {label,description,fields,...action}=choice;
  for(const f of fields)action[f.name]=values[f.name]??(f.multiple?f.options.map(o=>o.value):f.options[0]?.value);
  return action;
}
const regionOf=(view,id)=>view.players.flatMap(p=>p.regions).find(r=>r.id===id);
const pointsOf=p=>p?.boardScore??0;
function chooseOption(options,fn){
  return [...options].sort((a,b)=>fn(b)-fn(a))[0]?.value;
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
function targetId(choice,view){
  const field=choice.fields.find(f=>f.name==='target');
  if(!field)return null;
  const key=choice.as??view.hand.find(c=>c.id===choice.card)?.key;
  return chooseOption(field.options,o=>{
    const other=view.players.find(p=>p.id===o.value);
    if(key==='swap')return Math.max(0,...other.regions.filter(r=>!r.locked&&r.votes?.length).map(r=>r.score??0));
    if(key==='burnCard'||key==='exchange')return (other?.handCount??0)*60+pointsOf(other)/4;
    return pointsOf(other);
  });
}
function botAction(view,difficulty='normal'){
  const choices=view.choices;
  if(!choices.length)return null;
  const own=view.players.find(p=>p.id===view.me);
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
      const best=Math.max(0,...regions.map(o=>regionOf(view,o.value)?.score??0));
      const target=view.players.find(p=>p.id===targetId(c,view));
      if(typeof key==='number'||key==='vote'){
        const value=typeof key==='number'?key:card?.value??0;
        return value===0?-1:12+value/14+(regions.some(o=>regionOf(view,o.value)?.double)?12:0);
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
    const ranked=[...choices].sort((a,b)=>rank(b)-rank(a));
    if(difficulty==='easy'){
      const playable=ranked.filter(c=>c.type==='play'&&rank(c)>0);
      chosen=playable.length?playable[Math.floor(Math.random()*Math.min(playable.length,4))]:ranked[0];
    }else if(difficulty==='hard'){
      const threats=Math.max(0,...view.players.filter(p=>p.id!==view.me).map(pointsOf));
      const hardRank=c=>rank(c)+(keyFor(c)==='protect'&&pointsOf(own)>100?12:0)+(keyFor(c)==='rest'&&threats>pointsOf(own)?10:0)+(keyFor(c)==='double'&&pointsOf(own)>100?8:0);
      chosen=ranked.sort((a,b)=>hardRank(b)-hardRank(a))[0];
    }else chosen=ranked[0];
  }
  const values={};
  for(const f of chosen.fields){
    const key=keyFor(chosen);
    if(f.multiple&&['burnVotes','pay'].includes(chosen.type)){
      values[f.name]=minVotes(f,Number(chosen.label.match(/\d+/)?.[0]??100));continue;
    }
    if(f.name==='target'){values[f.name]=targetId(chosen,view)??f.options[0].value;continue;}
    if(f.name==='region'||f.name==='to'){
      values[f.name]=chooseOption(f.options,o=>{
        const r=regionOf(view,o.value);
        if(!r)return 0;
        if(['steal','accept'].includes(chosen.type)||['double','protect','swap'].includes(key))return r.score??0;
        return (r.double?1000:0)+(r.protected?150:0)+(r.score??0)/8-(r.votes?.length??0)*2;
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
  const candidates=game.pending?game.players.filter(p=>p.id!==PLAYER):game.players.filter(p=>p.id!==PLAYER&&p.id===game.turn);
  for(const bot of candidates){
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
    if(E.tick(game))game.gameRevision++;
    else advanceBot();
    save();return result();
  }
  if(op!=='act')throw problem('التدريب فردي ولا يحتاج دعوة.');
  if(E.tick(game)){game.gameRevision++;save();throw problem('انتهت المهلة. حدّث الطاولة.',409);}
  try{
    if(input.action.type==='start')E.start(game,human(),input.action);
    else {
      E.act(game,human(),input.action);
      // Leave every district available to the human until they confirm.
      if(input.action.type==='districts'&&game.districtMode==='manual'){
        for(const bot of game.players.filter(p=>p.id!==PLAYER)){
          const v=E.view(game,bot), c=v.choices.find(c=>c.type==='districts');
          if(!c)continue;
          const candidates=[...c.fields[0].options].sort(()=>Math.random()-.5);
          E.act(game,bot,actionFrom(c,{districts:candidates.slice(0,v.districtLimit).map(o=>o.value)}));
        }
      }
    }
    game.gameRevision++;save();return result();
  }catch(error){throw problem(error.message);}
}
root.ElectionPractice={request,chooseAction:botAction};
})(window);
