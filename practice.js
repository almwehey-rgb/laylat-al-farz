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
// Opponent strength is a rough weight per occupied slot. Treat even a
// legacy view with visible cards as face down, including locked regions.
function publicOpponent(p){
  const regions=p.regions.map(r=>{
    const voteCount=r.voteCount??(p.scoreHidden?0:r.votes?.length??0);
    return {id:r.id,group:r.group,locked:r.locked,protected:r.protected,double:r.double,
      voteCount,score:80*voteCount*(r.double?2:1)};
  });
  const boardScore=regions.reduce((sum,r)=>sum+(r.locked?0:r.score),0);
  return {id:p.id,name:p.name,out:p.out,handCount:p.handCount,regions,boardScore};
}
const pointsOf=p=>p?p.boardScore+p.regions.reduce((sum,r)=>sum+(r.locked?r.score:0),0):0;
const openStakes=p=>p?.regions.filter(r=>!r.locked&&(r.voteCount??r.votes?.length??0)>0)??[];
const bestOpen=p=>Math.max(0,...openStakes(p).map(r=>r.score));
function shuffledOptions(options){
  const copy=options.slice();
  for(let i=copy.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy;
}
function projectedBonus(p,stake,newScore=0){
  const groups=new Set(),strong=new Set();
  let pair=false;
  for(const r of p.regions){
    if(r.locked||!r.group)continue;
    const score=r===stake?newScore:r.score;
    if(score>=60)groups.add(r.group);
    if(score>=100){if(strong.has(r.group))pair=true;strong.add(r.group);}
  }
  return groups.size>=3?60:pair?40:0;
}
// Only the acting candidate's hand and the still-public board are visible.
// Evaluate the exact region as part of the move, including whether the
// placement would open a new district bonus or use an existing double.
function rallyAction(view,own,difficulty){
  if(view.pending.mine)return null;
  const pass=view.choices.find(c=>c.type==='rallyPass');
  const move=view.choices.find(c=>c.type==='rallyMove');
  if(move){
    const best=shuffledOptions(move.fields[0].options).map(o=>{
      const mine={...own,regions:own.regions.map(r=>({...r,score:r.score+
        (r.id===o.to?1:r.id===o.from?-1:0)*o.points*(r.double?2:1)}))};
      const score=mine.regions.reduce((sum,r)=>sum+(r.locked?0:r.score),0)+projectedBonus(mine);
      return {value:o.value,score};
    }).sort((a,b)=>b.score-a.score)[0];
    return best.score>own.boardScore?actionFrom(move,{transfer:best.value}):actionFrom(pass);
  }
  const candidates=[];
  for(const choice of view.choices){
    if(choice.type!=='rally')continue;
    const card=view.hand.find(c=>c.id===choice.card);
    for(const option of choice.fields.find(f=>f.name==='region').options){
      const r=own.regions.find(r=>r.id===option.value);
      const gain=card.key==='vote'?card.value*(r.double?2:1):card.key==='double'?r.score:0;
      const bonus=projectedBonus(own,r,r.score+gain)-(own.districtBonus||0);
      // Avoid spending a zero, or protecting an empty region. A shield
      // becomes preferable to a small placement on a valuable district.
      const shield=card.key==='protect'?Math.min(100,r.score/3):0;
      const utility=gain+bonus+shield;
      if(utility>0)candidates.push({choice,region:r.id,utility:utility+(r.protected?5:0)});
    }
  }
  if(!candidates.length)return pass?actionFrom(pass):null;
  const ranked=shuffledOptions(candidates).sort((a,b)=>b.utility-a.utility);
  const best=ranked[difficulty==='easy'?Math.floor(Math.random()*Math.min(3,ranked.length)):0];
  return actionFrom(best.choice,{region:best.region});
}
// Estimate the marginal return, not the full amount printed on an offer.
// The region's own votes were already on the board before locking it.
function tradeValue(view,own,stake,partner,offer,difficulty){
  if(!stake||!offer||!partner)return -Infinity;
  const classic=view.swapRule==='classic';
  const gain=classic?offer.score:Math.min(200,Math.floor(Math.min(stake.score,offer.score)/2));
  const gift=classic?stake.score:gain;
  if(view.closing==='adjourn')return stake.score+gain;
  const lostBonus=(own.districtBonus||0)-projectedBonus(own,stake);
  const future=view.turnsAhead!=null||!view.laps;
  const giveUpDouble=future&&stake.double&&stake.votes.length<4?60:0;
  const lastSpace=future&&!own.regions.some(r=>r!==stake&&!r.locked&&r.votes.length<4)?100:0;
  const lead=pointsOf(partner)-pointsOf(own);
  const risk=difficulty==='easy'?0:difficulty==='hard'?1.25:1;
  const leaderCost=lead>0?Math.min(80,lead/4):0;
  // A low offer would lock a premium region for almost no return.
  const lowOffer=future?Math.max(0,stake.score-offer.score)/4:0;
  return gain-lostBonus-lastSpace-giveUpDouble-risk*(leaderCost+lowOffer+Math.max(0,gift-gain));
}
function bestSwap(view,own,players,choice,difficulty,offered){
  const field=choice.fields.find(f=>f.name==='target');
  const options=shuffledOptions(field.options).map(o=>players.get(o.value));
  let best={value:-Infinity};
  for(const stake of offered?[offered]:openStakes(own)){
    for(const partner of options)for(const offer of openStakes(partner)){
      const value=tradeValue(view,own,stake,partner,offer,difficulty);
      // At equal payouts prefer a partner who is behind, and bank the
      // riskier unprotected region before a protected one.
      const score=value-pointsOf(partner)/100-(stake.protected?4:0);
      if(score>best.value)best={value:score,target:partner.id,region:stake.id};
    }
  }
  return best;
}
function chooseOption(options,fn){
  // Reservoir sampling avoids giving the first joined player every tie.
  let best,score=-Infinity,ties=0;
  for(const option of options){
    const n=fn(option);
    if(n>score){best=option;score=n;ties=1;}
    else if(n===score&&Math.random()<1/(++ties))best=option;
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
    if(key==='steal')return bestOpen(other);
    if(key==='burnCard'||key==='exchange')return (other?.handCount??0)*60+pointsOf(other)/4;
    return pointsOf(other);
  });
}
function botAction(view,difficulty='normal'){
  const choices=view.choices;
  if(!choices.length)return null;
  const own=view.players.find(p=>p.id===view.me);
  if(view.pending?.kind==='rally')return rallyAction(view,own,difficulty);
  view={...view,players:view.players.map(p=>p===own?p:publicOpponent(p))};
  const players=new Map(view.players.map(p=>[p.id,p]));
  const regionsById=new Map();
  for(const p of view.players)for(const r of p.regions)regionsById.set(r.id,r);
  const keyFor=c=>c.as??view.hand.find(h=>h.id===c.card)?.key;
  const swapPlans=new Map();
  let chosen;
  if(view.pending){
    const t=view.pending,find=type=>choices.find(c=>c.type===type);
    const counter=key=>choices.find(c=>['intervene','respond'].includes(c.type)&&keyFor(c)===key&&!c.as)
      ??choices.find(c=>['intervene','respond'].includes(c.type)&&keyFor(c)===key);
    const offered=regionsById.get(t.swapRegion);
    const redirect=find('redirect');
    if(redirect){
      const plan=bestSwap(view,own,players,redirect,difficulty,offered);
      return plan.value>0?actionFrom(redirect,plan):actionFrom(find('decline'));
    }
    const accept=find('accept');
    if(accept){
      const partner=players.get(t.swapSource??view.turn);
      const best=chooseOption(accept.fields[0].options,o=>tradeValue(view,own,regionsById.get(o.value),partner,offered,difficulty));
      if(tradeValue(view,own,regionsById.get(best),partner,offered,difficulty)>0)
        return actionFrom(accept,{region:best});
      // A concurrent counter only permits accepting early. Wait for the
      // normal decline option instead of burning a card to reject an offer.
      if(find('decline'))return actionFrom(find('decline'));
      if(!find('pass'))return null;
    }
    if(t.kind==='swap'){
      // In the balanced format the two players settle on regions first.
      // Passing before acceptance would forfeit the intervention window.
      if(!t.accepted&&view.laps&&view.mode==='auto')return null;
      const source=players.get(t.swapSource),target=players.get(t.swapTarget);
      const other=regionsById.get(t.swapAcceptedRegion)?.score??Math.max(0,...openStakes(target).map(r=>r.score));
      const stake=offered?.score??0;
      const gain=view.swapRule==='classic'?Math.max(stake,other):Math.min(200,Math.floor(Math.min(stake,other)/2));
      const threat=Math.max(pointsOf(source),pointsOf(target));
      const leader=Math.max(...view.players.filter(p=>!p.out).map(pointsOf));
      const margin=difficulty==='easy'?100:difficulty==='hard'?-40:0;
      const foil=pointsOf(target)>pointsOf(source)?counter('redirectSwap')??counter('breakSwap'):counter('breakSwap')??counter('redirectSwap');
      if(foil&&gain>0&&threat+gain>=leader+margin&&(!foil.as||gain>=100))chosen=foil;
    }else if(t.kind==='response'){
      chosen=counter('reverse')??counter('cancel');
      const aid=counter('aid');
      if(!chosen&&aid&&!aid.as){
        // The defended side changes after each counter. Follow its ID,
        // not the original target, and avoid helping a stronger rival.
        const ally=players.get(aid.side);
        const rival=view.players.find(p=>p.name===(ally.name===t.source?t.target:t.source));
        const gap=pointsOf(rival)-pointsOf(ally);
        const threshold=difficulty==='easy'?180:difficulty==='hard'?40:80;
        const ownDeal=t.swapTarget===view.me;
        if(ownDeal?aid.side===t.swapSource:gap>=threshold&&pointsOf(rival)>=pointsOf(own))chosen=aid;
      }
    }
    chosen??=find('pass')??choices[0];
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
        case 'swap':{
          const plan=bestSwap(view,own,players,c,difficulty);
          swapPlans.set(c,plan);
          return plan.value>0?8+plan.value/8:-3;
        }
        case 'burn100':case 'burn200':case 'burn300':return 7+Math.min(pointsOf(target),Number(key.slice(4)))/15;
        case 'steal':return bestOpen(target)/13+8;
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
  if(swapPlans.has(chosen))return actionFrom(chosen,swapPlans.get(chosen));
  const values={};
  for(const f of chosen.fields){
    const key=keyFor(chosen);
    if(f.multiple&&['burnVotes','pay'].includes(chosen.type)){
      // For reflected burns the engine completes the amount privately.
      values[f.name]=f.blind?[chooseOption(f.options,()=>0)]:
        minVotes(f,Number(chosen.label.match(/\d+/)?.[0]??100));continue;
    }
    if(chosen.type==='burnCard'&&f.name==='index'){values.index=chooseOption(f.options,()=>0);continue;}
    if(f.name==='targets'&&f.multiple){
      values.targets=shuffledOptions(f.options).sort((a,b)=>pointsOf(players.get(b.value))-pointsOf(players.get(a.value)))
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
  const chooser=!pending?game.turn:pending.kind==='redirect'?pending.swap.source:
    pending.kind==='swap'&&game.laps&&pending.accepted==null?pending.target:pending.chooser;
  if(chooser===PLAYER)return false;
  const passed=new Set(pending?.passed);
  for(const bot of chooser?game.players:shuffledOptions(game.players)){
    if(bot.id===PLAYER||bot.out||(chooser&&bot.id!==chooser))continue;
    if(pending?.kind==='rally'&&Object.hasOwn(pending.submitted,bot.id))continue;
    if(pending?.kind==='vote'&&Object.hasOwn(pending.votes,bot.id))continue;
    if(passed.has(bot.id)&&pending.swap?.target!==bot.id)continue;
    const view=E.view(game,bot);
    const action=botAction(view,game.difficulty);
    if(!action)continue;
    try{E.act(game,bot,action);game.gameRevision++;return true;}catch(error){
      console.warn('Practice decision skipped',error.message);
      const pass=view.choices.find(c=>['pass','end','rallyPass'].includes(c.type));
      if(pass){try{E.act(game,bot,actionFrom(pass));game.gameRevision++;return true;}catch{}}
    }
  }
  return false;
}
function humanDecision(){
  const p=game.pending;
  // Everyone can commit independently in a rally or a confidence ballot.
  // A bot may accept an offer before the human's counter window opens.
  if(!p||p.kind==='rally'||p.kind==='vote'||
     (p.kind==='swap'&&p.accepted==null&&p.target!==PLAYER))return false;
  // When a counter is already being resolved the recipient can accept
  // early, but cannot refuse until resolution. Let that chain advance.
  return E.view(game,human()).choices.some(c=>c.type!=='pass'&&!(p.kind==='response'&&c.type==='accept'));
}
async function request(op,input){
  if(op==='create')return create(input.name||'أنت',input.participants,input.difficulty);
  if(!load())throw problem('لا يوجد تدريب محفوظ. ابدأ تدريبًا جديدًا.',404);
  if(op==='get'){
    const previous=game.gameRevision;
    if(E.tick(game))game.gameRevision++;
    else{
      // Keep the wait between human turns manageable without blocking the UI.
      const steps=game.parallel?game.players.length:Math.ceil(game.players.length/6);
      const until=Date.now()+16;
      let turns=0;
      for(let i=0;i<steps;i++){
        const pending=game.pending,turn=game.turn;
        if(game.parallel&&humanDecision())break;
        if(!advanceBot()||Date.now()>=until)break;
        // Reveal the group result before continuing. A new choice always
        // gets its full response window, including after a page refresh.
        if(game.pending!==pending&&(pending?.kind==='rally'||game.pending?.kind==='rally'))break;
        if(!game.parallel&&humanDecision())break;
        if(turn!==game.turn&&++turns>=2)break;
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
