(function(root){
'use strict';
const nodeCrypto = typeof module === 'object' && module.exports ? require('node:crypto') : null;
function randomInt(max){
  if(nodeCrypto) return nodeCrypto.randomInt(max);
  if(!Number.isSafeInteger(max)||max<1) throw Error('Invalid random range');
  const buf=new Uint32Array(1), limit=Math.floor(0x100000000/max)*max;
  do root.crypto.getRandomValues(buf); while(buf[0]>=limit);
  return buf[0]%max;
}
const randomUUID=()=>nodeCrypto?nodeCrypto.randomUUID():root.crypto.randomUUID();

// The first 25 IDs are also used by existing saved rooms.
const districts = [
  'الشامية', 'سلوى', 'العدان', 'العيون', 'المنصورية',
  'جزيرة فيلكا', 'قرطبة', 'القصر', 'السالمية', 'حولي',
  'الرميثية', 'ضاحية عبدالله السالم', 'الشويخ', 'القادسية', 'الجابرية',
  'خيطان', 'الروضة', 'كيفان', 'الجهراء', 'الفروانية',
  'العارضية', 'الأحمدي', 'الفحيحيل', 'صباح السالم', 'المنقف',
  'الدسمة', 'الدعية', 'الفيحاء', 'النزهة', 'العديلية',
  'الخالدية', 'اليرموك', 'الدوحة', 'الصليبيخات', 'غرناطة',
  'بنيد القار', 'القبلة', 'المرقاب', 'شرق', 'الصوابر',
  'الشهداء', 'السلام', 'حطين', 'الزهراء', 'الصديق',
  'بيان', 'مشرف', 'الشعب', 'ميدان حولي', 'البدع',
  'القصور', 'القرين', 'مبارك الكبير', 'أبو فطيرة', 'الفنطاس',
  'الفنيطيس', 'المسيلة', 'أبو الحصانية', 'المهبولة', 'العقيلة',
  'الرقة', 'هدية', 'الظهر', 'الصباحية', 'جابر العلي',
  'علي صباح السالم', 'فهد الأحمد', 'الصليبية', 'النسيم', 'الواحة',
  'تيماء', 'سعد العبدالله', 'النعيم', 'القيروان', 'جابر الأحمد',
  'الأندلس', 'الرحاب', 'الرابية', 'الفردوس', 'العمرية',
  'إشبيلية', 'جليب الشيوخ', 'الرقعي', 'عبدالله المبارك', 'صباح الناصر'
];
const baseDistricts=25;
function districtName(id){
  const name=districts[id%districts.length];
  return id<districts.length ? name : name+' · قطاع '+(1+Math.floor(id/districts.length));
}
const votes = [[0,10],[20,10],[40,12],[60,12],[80,12],[120,8],[180,6],[250,4],[300,3],[500,2]];
// Same 149 cards, but fewer zero/extreme vote cards and more counters.
const legacyBalancedVotes=[[0,4],[20,12],[40,13],[60,14],[80,13],[120,10],[180,7],[250,3],[300,2],[500,1]];
const balancedVotes=[[0,4],[20,12],[40,13],[60,14],[80,13],[120,10],[180,10],[250,3]];
const balancedCounts={swap:6,breakSwap:4,cancel:7,extraDraw:5,aid:4,protect:3};
const deckProfiles={balanced:'رزمة متوازنة',classic:'الرزمة الأصلية'};
const deckProfileOf=s=>s.deckProfile==='balanced'?'balanced':'classic';
// Only a fresh start opts into the new table rules. A stored game may
// already have an old-style pending card or an uneven number of draws.
const balancedCards=s=>deckProfileOf(s)==='balanced'&&(s.phase==='lobby'||s.fairMatch===true);
// The version marker is set at start, never when an old table is restored.
const currentDeck=s=>balancedCards(s)&&(s.phase==='lobby'||s.rotatingLaps===true);
const structuredDeal=s=>currentDeck(s)&&dealRuleOf(s)==='balanced';
const voteLimit=s=>currentDeck(s)?250:500;
const definitions = {
  rest:['استريح',3,'يوقف المستهدف عن دوره القادم والسحب.'],
  swap:['بدل',8,'يُقفل منطقتين ويسجّل مجموعهما لكل طرف.'],
  exchange:['اطحس',2,'بدّل يدك مع يد الخصم.'],
  inspect:['تفتيش',2,'اعرض يد الخصم لك وحدك.'],
  mute:['اقطع المايك',2,'يمنع الكلام 3 أدوار.'],
  steal:['ما تستاهلها',2,'انقل منطقة مفتوحة بكل ما عليها.'],
  burnCard:['احرق ورقة',3,'احرق كرتًا مقلوبًا من يد الخصم.'],
  burn100:['احرق 100',3,'احرق أصواتًا بقيمة 100 أو أكثر حسب المتاح.'],
  burn200:['احرق 200',2,'احرق أصواتًا بقيمة 200 أو أكثر حسب المتاح.'],
  burn300:['احرق 300',1,'احرق أصواتًا بقيمة 300 أو أكثر حسب المتاح.'],
  strip:['رفع الحصانة',1,'يزيل الحصانة المتراكمة.'],
  confidence:['طرح الثقة',1,'يفتح تصويت طرد في الدورات الوسطى.'],
  restrict:['سحب صلاحيات',1,'يمنع الخصم من مهاجمتك لنهاية الدورة.'],
  fee:['رسوم التسجيل',1,'يطلب 100 صوت أو المتاح من كل خصم مؤهل.'],
  breakSwap:['كسر البدل',3,'أوقف عرض البدل قبل اعتماده.'],
  redirectSwap:['بدل غير مرشح',3,'استبعد الشريك الحالي من عرض البدل.'],
  cancel:['صعبة عليك',6,'ألغِ أمرًا أو ردًا موجهًا لك.'],
  aid:['ازهلها',3,'تدخل دفاعًا عن مرشح آخر.'],
  reverse:['وحدة بوحدة',2,'اعكس الهجوم على المهاجم.'],
  immunity:['حصانة',2,'تحميك 3 جولات وتتراكم مع التكرار.'],
  double:['دبل الصناديق',1,'ضاعف حصيلة منطقة مفتوحة.'],
  protect:['بالحفظ والصون',2,'يمنع حرق أصوات المنطقة من خصم.'],
  secret:['جلسة سرية',1,'اعرض القيد الكامل لك وحدك لمدة 60 ثانية.'],
  resign:['استقالة',1,'سجّل حصيلة مناطقك واخرج حتى الدورة التالية.'],
  extraDraw:['اسحب بطاقتين إضافيتين',7,'اسحب كرتين بحركة واحدة.'],
  extraMove:['زيادة لعبة',3,'أضف حركة قبل نفاد الحركات الأصلية.'],
  recover:['راحت عليكم',1,'خذ كرتًا من الساحة. قيمة كرت الأصوات تظهر لك بعد استرجاعه.'],
  count:['فرز الصناديق',1,'ينهي الدورة الوسطى ويسجّل الحصيلة.'],
  adjourn:['رفع الجلسة',1,'ينهي الدورة الوسطى ويلغي الحصيلة غير المسجلة.'],
  joker:['البشت',1,'اختر الكرت الذي يقلده البشت.']
};
const attacks = ['rest','exchange','inspect','mute','steal','burnCard','burn100','burn200','burn300','strip','confidence','restrict'];
const responses = ['breakSwap','redirectSwap','cancel','aid','reverse'];
const districtModes={undecided:'لم تحدد',random:'قرعة تلقائية',manual:'اختيار المرشحين'};
// Keep the original split for 3–6. Expand the pool before anyone drops below three.
const districtLimit=s=>s.players.length<3?0:Math.max(3,Math.floor(baseDistricts/s.players.length));
const districtCount=s=>Math.max(baseDistricts,s.players.length*districtLimit(s));
function districtCatalog(s){
  const owners=new Map();
  for(const p of s.players)for(const id of p.districts??[])owners.set(id,p.id);
  return Array.from({length:districtCount(s)},(_,id)=>({id,name:districtName(id),group:balancedCards(s)?groupOf(id):undefined,owner:owners.get(id)??null}));
}
function manualReady(s){
  const quota=districtLimit(s),count=districtCount(s),used=new Set();
  if(!quota)return false;
  for(const p of s.players){
    if(p.districts?.length!==quota)return false;
    for(const id of p.districts){
      if(!Number.isInteger(id)||id<0||id>=count||used.has(id))return false;
      used.add(id);
    }
  }
  return true;
}
function fillDistricts(s){
  const quota=districtLimit(s),count=districtCount(s),used=new Set();
  for(const p of s.players){
    const keep=[];
    for(const id of p.districts??[]){
      if(keep.length===quota)break;
      if(Number.isInteger(id)&&id>=0&&id<count&&!used.has(id)){keep.push(id);used.add(id);}
    }
    p.districts=keep;
  }
  const pool=shuffled(Array.from({length:count},(_,id)=>id).filter(id=>!used.has(id)));
  for(const p of s.players)while(p.districts.length<quota)p.districts.push(pool.pop());
}
const districtReady=s=>s.districtMode!=='undecided'&&(s.districtMode!=='manual'||manualReady(s));

const formats={
  quick:{label:'سريع · دورة واحدة',cycles:1,bank:72},
  standard:{label:'عادي · 3 دورات',cycles:3,bank:100},
  classic:{label:'طويل · القواعد الأصلية',cycles:null,bank:149}
};
const swapRules={balanced:'متوازن',classic:'أصلي'};
const dealRules={balanced:'بداية متوازنة',random:'سحب عشوائي بالكامل'};
const dealRuleOf=s=>s.dealRule==='balanced'?'balanced':'random';
const formatOf=s=>Object.hasOwn(formats,s.format)?s.format:'classic';
const swapRuleOf=s=>Object.hasOwn(swapRules,s.swapRule)?s.swapRule:'classic';
const cycleCount=s=>formats[formatOf(s)].cycles??s.players.length;
const bankSize=s=>Math.round(formats[formatOf(s)].bank*Math.max(6,s.players.length)/6);
// Reserve the back of the same shuffled bank for extra draws. Keeping a
// single physical array preserves unique IDs, card audits and saved games.
function roundPlan(s){
  const n=s.players.length;
  if(!balancedCards(s)||n<3)return null;
  const bank=bankSize(s), afterDeal=bank-5*n;
  const laps=Math.max(1,Math.floor((afterDeal-Math.ceil(bank*.06))/(2*n)));
  return {laps,bonusCount:afterDeal-2*n*laps};
}
const canDrawExtra=s=>s.laps?s.bonusCount>=2:s.deck.length>0;
function drawExtra(s,p){
  if(!s.laps)return draw(s,p,2);
  p.hand.push(...s.deck.splice(-2));
  s.bonusCount-=2;
}
const cycleFirst=s=>(s.first+s.cycle-1)%s.players.length;
const firstSeat=s=>s.rotatingLaps?s.lapStart:cycleFirst(s);
const offersParallel=s=>s.players.length===12&&isAuto(s)&&balancedCards(s);
const parallelMode=s=>s.phase==='lobby'?offersParallel(s)&&s.parallel!==false:s.parallel===true;
// Saved games from the first release of group play did not store a pace.
const rallyInterval=s=>s.rallyInterval===4||(!s.rallyInterval&&s.phase==='lobby')?4:6;
// Physical seats never determine priority. Randomly assign twelve distinct
// routes. Everyone gets an early, middle and late slot over three laps.
// Swap slots inside a band only when both paths stay balanced. The total
// rank stays within 1.5 places of the mean and nobody finishes one lap
// then immediately opens another.
function drawOrders(s,laps){
  const first=cycleFirst(s);
  const seats=[first,...shuffled(s.players.map((_,i)=>i).filter(i=>i!==first))];
  // Each template uses both directions through the bands. Rotating which
  // middle slot goes late avoids locking a whole group to the same finish.
  const slots=[
    [[5,10],[6,11],[4,9],[8,7],[9,2],[10,0],[11,1],[3,8],[7,3],[2,4],[0,5],[1,6]],
    [[5,10],[6,11],[7,9],[8,7],[9,3],[10,0],[11,1],[3,8],[1,6],[2,4],[0,5],[4,2]],
    [[5,10],[6,11],[4,9],[8,4],[9,3],[3,8],[11,1],[10,0],[7,2],[2,7],[0,5],[1,6]],
    [[5,10],[6,11],[4,9],[8,4],[3,8],[9,3],[11,1],[10,0],[2,7],[7,2],[0,5],[1,6]]
  ][randomInt(4)];
  const valid=i=>{
    const [b,c]=slots[i],sum=i+b+c;
    return sum>=15&&sum<=18&&b-i<=5&&c-b<=5&&i-b<=10&&b-c<=10;
  };
  for(const col of shuffled([0,1]))for(const i of shuffled(slots.map((_,i)=>i))){
    const j=i-i%4+randomInt(4);
    if(i===j||Math.floor(slots[i][col]/4)!==Math.floor(slots[j][col]/4))continue;
    const swap=()=>{[slots[i][col],slots[j][col]]=[slots[j][col],slots[i][col]];};
    swap();
    if(!valid(i)||!valid(j))swap();
  }
  const orders=[seats];
  for(let lap=1;lap<laps;lap++){
    const order=[];
    if(lap<3)seats.forEach((seat,i)=>order[slots[i][lap-1]]=seat);
    else orders[lap-1].forEach((seat,i)=>order[(i+4)%12]=seat);
    orders.push(order);
  }
  return orders;
}
function parallelQueue(s,me){
  const live=index=>!s.players[index].out;
  const row=s.orders[s.lap-1];
  const next=s.lap<s.laps?s.orders[s.lap].filter(live):[];
  const current=row.slice(s.cursor).filter(live);
  const playing=s.turn!=null;
  const line=current.concat(next).map(i=>s.players[i].id);
  const wait=line.indexOf(me);
  const interval=rallyInterval(s);
  const boundary=s.cursor+interval-s.cursor%interval;
  return {
    lapFirst:s.players[row[0]].id,nextLapFirst:s.players[next[0]]?.id??null,
    turnsAhead:wait<0?null:wait,nextTurn:line[playing?1:0]??null,
    untilRally:!playing?0:boundary===12&&!next.length?null:row.slice(s.cursor,boundary).filter(live).length
  };
}
// Draw each offset once per cycle. Persisting it keeps previews, restores
// and undo in agreement without sharing future deck contents.
function drawLapShifts(n,laps){
  const max=Math.max(2,Math.floor(n/2));
  const min=Math.max(2,Math.floor(n/4));
  return Array.from({length:laps-1},()=>min+randomInt(max-min+1));
}
function nextOpener(s,last){
  if(!s.rotatingLaps)return cycleFirst(s);
  const n=s.players.length;
  // Move back at least two seats to avoid repeating the last player.
  // The table still runs clockwise within each lap.
  const start=(firstSeat(s)+n-s.shifts[s.lap-1])%n;
  for(let i=0;i<n;i++){
    const index=(start+n-i)%n;
    if(!s.players[index].out&&index!==last)return index;
  }
  return last;
}
// Walk the remainder of this lap plus the whole next one. A seat passed
// over at the break may now have more than n-1 turns ahead. Both the
// projected queue and the actual advance must follow this same schedule.
function* upcomingSeats(s){
  const n=s.players.length, cursor=s.players.findIndex(p=>p.id===s.turn);
  if(!s.laps){
    // Original rules: the deck controls the end and rest skips a turn.
    for(let step=1;step<=2*n;step++){
      const index=(cursor+step)%n;
      if(!s.players[index].out)yield {index,step};
    }
    return;
  }
  let last=cursor;
  if(s.lap){
    const start=firstSeat(s);
    for(let step=1;step<n;step++){
      const index=(cursor+step)%n;
      if(index===start)break;
      if(!s.players[index].out){
        last=index;
        yield {index,lap:s.lap,start};
      }
    }
  }
  if(s.lap>=s.laps)return;
  const start=s.lap?nextOpener(s,last):cycleFirst(s);
  for(let step=0;step<n;step++){
    const index=(start+step)%n;
    if(!s.players[index].out)yield {index,lap:s.lap+1,start};
  }
}
function turnQueue(s,me){
  const result={turnsAhead:null,nextTurn:null};
  if(s.phase!=='playing')return result;
  if(s.parallel)return parallelQueue(s,me);
  if(s.rotatingLaps&&s.laps){
    result.lapFirst=s.players[firstSeat(s)].id;
    result.nextLapFirst=null;
  }
  if(s.turn===me)result.turnsAhead=0;
  let ahead=0;
  for(const {index,step,lap} of upcomingSeats(s)){
    const p=s.players[index];
    if(!s.laps){
      if(step>s.players.length||ahead*2>=s.deck.length)break;
      if(p.rest)continue;
    }
    if(s.rotatingLaps&&lap>s.lap)result.nextLapFirst??=p.id;
    result.nextTurn??=p.id;
    ahead++;
    if(p.id===me&&result.turnsAhead===null)result.turnsAhead=ahead;
  }
  return result;
}
const swapPayout=(s,a,b)=>{
  if(swapRuleOf(s)==='classic')return {source:a+b,target:a+b,bonus:null};
  const bonus=Math.min(200,Math.floor(Math.min(a,b)/2));
  return {source:a+bonus,target:b+bonus,bonus};
};
const hasBurnable=p=>eligibleVotes(p,true).some(({c})=>amount(c)>0);
const hasFeeVotes=p=>eligibleVotes(p,false).some(({c})=>amount(c)>0);
const turnDuration=60_000;
const moveDurations=[15,30,45,60,90,120];
const decisionDuration=30_000;
const interventionDuration=5_000;
const intermissionDuration=15_000;
const reactionDuration=5_000;
const reactionCooldown=3_000;
const reactions=new Set(['clap','wow','gg','thinking']);
const isAuto = s => s.mode==='auto';
const swapWindow=(s,t)=>isAuto(s)&&balancedCards(s)&&t?.kind==='swap'&&t.accepted!=null;
const pendingDuration=(s,t)=>t.kind==='rally'?moveDuration(s)*1000:swapWindow(s,t)?interventionDuration:balancedCards(s)&&s.players.length>=9?15_000:decisionDuration;
const isHost = (s,actor) => isAuto(s)&&actor.id===s.host?.id;
function moveDuration(s){
  if(moveDurations.includes(s.moveDuration))return s.moveDuration;
  if(!balancedCards(s))return turnDuration/1000;
  return s.players.length>=9?15:s.players.length>=6?30:45;
}
const amount = card => typeof card.as==='number' ? card.as : card.value;
const nameOf = card => amount(card)===undefined ? definitions[card.as || card.key][0] : amount(card)+' أصوات';
function cardDescription(s,key){
  if(key==='vote')return 'أضف الأصوات إلى منطقة مفتوحة.';
  if(key==='joker'&&currentDeck(s))return 'قلّد كرتًا بشروطه أو اختر أصواتًا حتى 250.';
  if(key==='swap'){
    const base=swapRuleOf(s)==='balanced'?'كل طرف يسجل أصوات منطقته ومكافأة نصف المنطقة الأصغر حتى 200.':definitions.swap[2];
    return isAuto(s)&&balancedCards(s)?base+' بعد القبول، للخصوم 5 ثوانٍ للتدخل إذا كان عندهم رد مناسب.':base;
  }
  if(balancedCards(s)){
    if(key==='rest'&&parallelMode(s))return 'للخصم حركة فردية واحدة بدل حركتين في دوره القادم. يشارك في اللعب الجماعي.';
    if(key==='extraDraw')return 'اسحب كرتين من الاحتياطي من غير ما تنقص أدوار الباقين.';
    if(key==='count')return 'اختم الدورة الوسطى بفرز كل المناطق بعد إكمال اللفة الحالية.';
    if(key==='adjourn')return 'اختم الدورة الوسطى بعد هاللفة. تحتسب الأصوات المسجّلة فقط.';
    if(key==='rest')return 'يسحب الخصم كرتين ويلعب بحركة واحدة بدل 3 في دوره القادم.';
    if(key==='steal')return 'خذ منطقة مفتوحة لا تتجاوز حصيلتها 300 صوت بعد احتساب الدبل.';
    if(key==='fee')return 'اختر من خصم واحد إلى 3 خصوم. يدفع كل واحد 100 صوت أو أكثر حسب كروته، أو المتاح إذا كان أقل.';
  }
  return definitions[key]?.[2];
}
function cardInfo(card,s){
  const value=amount(card);
  const key=value!==undefined?'vote':card.as||card.key;
  return {id:card.id,key,name:nameOf(card),value,
    description:cardDescription(s,key)};
}
const player = (s,id) => s.players.find(p=>p.id===id);
const region = (p,id) => p.regions.find(r=>r.id===id);
const open = p => p.regions.filter(r=>!r.locked);
const votesIn = r => r.cards.filter(c=>amount(c)!==undefined);
const regionScore = r => votesIn(r).reduce((sum,c)=>sum+amount(c),0)*(r.cards.some(c=>(c.as||c.key)==='double')?2:1);
const stealableRegions=(s,p)=>open(p).filter(r=>!balancedCards(s)||regionScore(r)<=300);
const boardScore = p => open(p).reduce((sum,r)=>sum+regionScore(r),0);
// Fictional game circles. Only open regions qualify, and the two routes
// never stack. A swap, theft, burn or transfer updates the preview instantly.
const groupOf=id=>id%5+1;
function districtBonus(s,p){
  if(!s.laps||!p.regions||p.out||s.closing==='adjourn')return 0;
  const varied=new Set(),strong=new Set();
  let pair=false;
  for(const r of open(p)){
    const value=regionScore(r),group=groupOf(r.id);
    if(value>=60)varied.add(group);
    if(value>=100){
      if(strong.has(group))pair=true;
      strong.add(group);
    }
  }
  return varied.size>=3?60:pair?40:0;
}
const protectedRegion = r => r.cards.some(c=>(c.as||c.key)==='protect');
const middle = s => s.cycle>1 && s.cycle<s.cycles;
const immune = p => p.immunity>0;
const assert = (ok,message='هذه الحركة غير متاحة.') => {if(!ok) throw new Error(message)};
const undoFields=['players','phase','cycle','cycles','first','deck','discard','pending','turn','turnId','turnAt',
  'moves','baseMoves','results','entries','notice','nextAt','turnPausedAt','finishedAt','laps','lap','lapStart','bonusCount','closing'];
const playerUndoActions=new Set(['play','end','ownBurn','move','accept','decline','pass','intervene',
  'respond','redirect','confidenceVote','steal','burnCard','burnVotes','pay','allocate']);
const judgeUndoActions=new Set(['resolve','acceptFirst','void','forceEnd','expel']);
const undoLabels={
  play:'لعب كرت',end:'إنهاء الدور',ownBurn:'حرق صوت',move:'نقل صوت',accept:'قبول البدل',
  decline:'رفض البدل',pass:'تمرير الرد',intervene:'تدخل في البدل',respond:'لعب رد',
  redirect:'تغيير شريك البدل',confidenceVote:'تصويت طرح الثقة',steal:'أخذ منطقة',
  burnCard:'حرق كرت',burnVotes:'حرق أصوات',pay:'دفع رسوم التسجيل',allocate:'توزيع أصوات',
  resolve:'اعتماد الردود',acceptFirst:'اعتماد قبول البدل',void:'إلغاء إجراء معلّق',
  forceEnd:'إنهاء الدور بقرار الحكم',expel:'طرد مرشح'
};
const publicActionText={
  end:'أنهى دوره',ownBurn:'حرق صوتًا من منطقته',move:'نقل صوتًا بين مناطقه',
  accept:'وافق على عرض البدل',decline:'رفض عرض البدل',pass:'مرّر الرد',
  redirect:'اختار شريكًا آخر للبدل',confidenceVote:'شارك في تصويت طرح الثقة',
  steal:'أخذ منطقة مفتوحة',burnCard:'حرق كرتًا من اليد المستهدفة',burnVotes:'حرق الأصوات المطلوبة',
  pay:'سلّم رسوم التسجيل',allocate:'وزّع أصوات رسوم التسجيل',reorder:'رتّب المقاعد',
  districts:'حدّث اختيارات المناطق',setDistrictMode:'حدد طريقة توزيع المناطق',setMoveDuration:'حدّد مهلة الحركة',
  pause:'أوقف اللعب للمراجعة',resume:'استأنف اللعب',penalty:'سجّل عقوبة',
  adjustPenalty:'عدّل العقوبة',clearPenalty:'رفع العقوبة',expel:'طرد مرشحًا حتى الدورة التالية',
  forceEnd:'أنهى الدور',void:'ألغى الإجراء المعلّق',resolve:'اعتمد الردود الحالية',
  acceptFirst:'اعتمد قبول البدل'
};
function publicContext(s,actor,a){
  const context={type:a.type,phase:s.phase,cycle:s.cycle,turn:s.turn,notice:s.notice,
    actor:{id:actor.id,name:actor.name}};
  if(['play','respond','intervene'].includes(a.type)){
    const card=player(s,actor.id)?.hand?.find(c=>c.id===a.card);
    if(card){
      context.target=player(s,a.target)?.name;
      const as=card.key==='joker'?a.as:undefined;
      context.card=amount(card)!==undefined||typeof as==='number'?'كرت أصوات':
        typeof as==='string'&&Object.hasOwn(definitions,as)?definitions[as][0]:nameOf(card);
    }
  }
  if(a.type==='undo')context.corrects=s.undo?.activityId;
  return context;
}
function appendActivity(s,context,now=Date.now()){
  let kind;
  let text;
  if(context.type==='rallyReveal'){
    kind='board';text=context.text;
  }else if(context.type==='start'||context.type==='next'){
    kind='cycle';text='بدأت الدورة '+s.cycle+'.';
  }else if(context.type==='undo'){
    kind='correction';text='أعاد الحكم آخر إجراء لعب للمراجعة.';
    const corrected=s.activity?.find(event=>event.id===context.corrects);
    if(corrected)corrected.corrected=true;
  }else if(context.type==='rematch'){
    kind='rematch';text='بدأ تجهيز مباراة جديدة بنفس الربع.';
  }else if(context.phase==='playing'&&['intermission','finished'].includes(s.phase)){
    kind='result';text=s.phase==='finished'?'انتهت المباراة وأُعلنت النتيجة النهائية.':'اكتمل فرز الدورة '+s.cycle+'.';
  }else if(context.cycle!==s.cycle&&s.phase==='playing'){
    kind='cycle';text='بدأت الدورة '+s.cycle+'.';
  }else if(s.notice!==context.notice&&/^تم تسجيل البدل · /.test(s.notice||'')){
    kind='swap';text=s.notice+'.';
  }else if(context.card){
    kind=context.type==='play'?'play':'respond';
    text=context.actor.name+' لعب «'+context.card+'»'+(context.target?' على '+context.target:'')+'.';
  }else if(context.type==='timeout'){
    kind='turn';
    text=s.turn!==context.turn&&player(s,s.turn)?'انتهى وقت الحركة. الدور على '+player(s,s.turn).name+'.':
      s.pending?'انتهت المهلة وانتقل الإجراء إلى الخطوة التالية.':'انتهت المهلة وحُسم الإجراء حسب القواعد.';
  }else if(Object.hasOwn(publicActionText,context.type)){
    kind=context.type==='confidenceVote'?'vote':['ownBurn','move','steal','burnCard','burnVotes','pay','allocate'].includes(context.type)?'board':
      context.type==='end'?'turn':['reorder','districts','setMoveDuration'].includes(context.type)?'setup':'judge';
    text=context.actor.name+' '+publicActionText[context.type]+'.';
  }else return;
  const id=(s.activitySequence??0)+1;
  s.activitySequence=id;
  s.activity??=[];
  s.activity.push({id,cycle:s.cycle??0,at:now,actor:context.actor,kind,text,...(context.card?{card:context.card}:{}),...(context.target?{target:context.target}:{}),
    ...(context.corrects?{corrects:context.corrects}:{})});
  s.activity=s.activity.slice(-20);
  return id;
}
function captureUndo(s,actor,a){
  if(isAuto(s)||s.phase!=='playing')return null;
  const eligible=actor.id===s.judge.id?judgeUndoActions.has(a.type):playerUndoActions.has(a.type);
  if(!eligible)return null;
  const at=Date.now();
  const saved=Object.fromEntries(undoFields.filter(key=>Object.hasOwn(s,key)).map(key=>[key,structuredClone(s[key])]));
  return {id:randomUUID(),cycle:s.cycle,actor:actor.name,label:undoLabels[a.type],at,
    clockAt:s.paused&&Number.isFinite(s.pausedAt)?s.pausedAt:at,state:saved};
}
function canUndo(s){
  return !isAuto(s)&&s.undo?.cycle===s.cycle&&s.undo.state?.phase==='playing'&&
    ['playing','intermission','finished'].includes(s.phase);
}
function undoChoice(s){
  const time=new Date(s.undo.at).toLocaleTimeString('en-GB',{timeZone:'Asia/Riyadh',hour12:false});
  return choice('تراجع عن آخر إجراء لعب','undo',[],{
    undoId:s.undo.id,description:'إرجاع «'+s.undo.label+'» الذي أجراه '+s.undo.actor+' الساعة '+time+
      '. تبقى المباراة متوقفة بعد التراجع. المعلومات التي ظهرت من اليد أو القيد تظل معروفة لمن شاهدها.'
  });
}
function reissuePendingIds(t){
  if(!t)return;
  t.id=randomUUID();
  if(t.swap)reissuePendingIds(t.swap);
}
function restoreUndo(s,a){
  assert(s.paused&&canUndo(s)&&a.undoId===s.undo.id,'أوقف المباراة واختر آخر إجراء متاح للتراجع.');
  const saved=s.undo;
  const now=Date.now();
  const administrative=new Map(s.players.map(p=>[p.id,{penalty:p.penalty,violations:p.violations,reactedAt:p.reactedAt}]));
  for(const key of undoFields){
    if(Object.hasOwn(saved.state,key))s[key]=structuredClone(saved.state[key]);
    else delete s[key];
  }
  for(const p of s.players)Object.assign(p,administrative.get(p.id));
  if(Number.isFinite(s.turnAt))s.turnAt+=now-saved.clockAt;
  reissuePendingIds(s.pending);
  s.paused=true;
  s.pausedAt=now;
  s.correctionEpoch=randomUUID();
  s.turnId=randomUUID();
  delete s.undo;
  delete s.aidReceipt;
  delete s.reaction;
  s.notice='أعاد الحكم آخر إجراء لعب. المباراة متوقفة للمراجعة.';
}
function normalize(s){
  let changed=false;
  if(s.phase==='lobby'&&!s.format){s.format='classic';changed=true;}
  if(s.phase==='lobby'&&!s.swapRule){s.swapRule='classic';changed=true;}
  if(!isAuto(s)&&!s.judgeEpoch){s.judgeEpoch=randomUUID();changed=true;}
  if(s.phase==='playing'&&!s.turnId){s.turnId=randomUUID();changed=true;}
  for(let pending=s.pending;pending;pending=pending.swap){
    if(!pending.id){pending.id=randomUUID();changed=true;}
  }
  return changed;
}
function shuffled(list){
  for(let i=list.length-1;i>0;i--){
    const j=randomInt(i+1);
    [list[i],list[j]]=[list[j],list[i]];
  }
  return list;
}
// One 79-vote set supports thirteen seats even in quick play. The first
// two cards total 120 or 140. The third goes into the first normal draw.
const starts=[
  [20,120,60],[40,80,80],[60,60,60],[60,80,40],[40,80,60],
  [20,120,60],[40,80,80],[60,60,60],[60,80,40],[40,80,60],
  [20,120,60],[40,80,80],[20,120,60]
];
// Complete each seven-card opening to exactly 200 votes without changing
// the vote/action split or exceeding the stock of any printed value.
function openingVotes(s){
  if(s.parallel&&s.rallyInterval)return [
    ...Array(4).fill([20,120,60]),...Array(4).fill([40,80,80]),
    ...Array(2).fill([60,60,80]),...Array(2).fill([60,80,60])
  ];
  return s.players.map((_,i)=>starts[i%starts.length]);
}
const earlyOrder=c=>c.key!=='vote'&&!responses.includes(c.key)&&
  !['joker','resign','recover','count','adjourn','confidence','double','fee'].includes(c.key);
function deck(s){
  const cards=[];
  const balanced=deckProfileOf(s)==='balanced';
  const faces=currentDeck(s)?balancedVotes:balanced?legacyBalancedVotes:votes;
  for(const [value,quantity] of faces) for(let i=0;i<quantity;i++) cards.push({key:'vote',value});
  for(const [key,[,quantity]] of Object.entries(definitions)) for(let i=0;i<(balanced?balancedCounts[key]??quantity:quantity);i++) cards.push({key});
  // Repeat complete sets, then sample only the remainder without replacement.
  // Every physical card, including repeated designs, gets its own identity.
  function takeCards(pool,count,required=[],category=c=>c.value){
    assert(pool.length>0);
    const drawn=[];
    while(count>=pool.length){drawn.push(...pool);count-=pool.length;}
    // Fill reservations from complete sets first. Only bias the partial
    // set if a required face or action would otherwise be missing.
    if(count){
      const needs=new Map();
      for(const k of required)needs.set(k,(needs.get(k)||0)+1);
      function reserve(c){
        const k=category(c);
        if(!needs.get(k))return false;
        needs.set(k,needs.get(k)-1);return true;
      }
      drawn.forEach(reserve);
      const rest=[];
      for(const c of shuffled(pool)){
        if(reserve(c)){drawn.push(c);count--;}
        else rest.push(c);
      }
      assert(count>=0&&[...needs.values()].every(v=>!v));
      drawn.push(...rest.slice(0,count));
    }
    return drawn.map(c=>({id:randomUUID(),...c}));
  }
  const quantity=bankSize(s);
  // Shorter formats keep the same deck families; inaccessible middle-only
  // cards are not dealt on first/last cycles.
  const full=formatOf(s)==='classic';
  if(full&&!structuredDeal(s))return shuffled(takeCards(cards,quantity));
  const eligible=cards.filter(c=>full||middle(s)||!['count','adjourn','confidence'].includes(c.key));
  const voteCards=eligible.filter(c=>c.key==='vote');
  const orderCards=eligible.filter(c=>c.key!=='vote');
  const number=Math.round(quantity*79/149);
  if(!balanced)return shuffled([...takeCards(voteCards,number),...takeCards(orderCards,quantity-number)]);
  // Sample response and non-response action groups proportionately; prevent a
  // short match from accidentally containing almost no counterplay.
  const reply=orderCards.filter(c=>responses.includes(c.key));
  const other=orderCards.filter(c=>!responses.includes(c.key));
  const actionTotal=quantity-number;
  const replyCount=Math.round(actionTotal*reply.length/orderCards.length);
  if(structuredDeal(s)){
    const n=s.players.length;
    return shuffled([...takeCards(voteCards,number,openingVotes(s).flat()),
      ...takeCards(reply,replyCount),...takeCards(other,actionTotal-replyCount,Array(3*n).fill(true),earlyOrder)]);
  }
  return shuffled([...takeCards(voteCards,number),...takeCards(reply,replyCount),...takeCards(other,actionTotal-replyCount)]);
}
function rows(s,value){
  return s.players.map(p=>({id:p.id,name:p.name,score:value(p)})).sort((a,b)=>b.score-a.score);
}
function record(s,p,kind,points){
  s.entries.push({cycle:s.cycle,id:p.id,name:p.name,kind,points});
  p.points+=points;
}
function finish(s,countBoard=true){
  for(const p of s.players){
    if(countBoard&&!p.out){
      record(s,p,'فرز المناطق',boardScore(p));
      const bonus=districtBonus(s,p);
      if(bonus)record(s,p,'مكافأة الدوائر',bonus);
    }
    if(p.penalty) record(s,p,'عقوبة',-p.penalty);
    p.total+=p.points;
  }
  s.results.push({cycle:s.cycle,rows:rows(s,p=>p.points)});
  s.phase=s.cycle===s.cycles?'finished':'intermission';
  if(s.phase==='finished')s.finishedAt=Date.now();
  s.pending=null;
  s.turn=null;
  s.moves=0;
  s.notice='تم فرز الدورة '+s.cycle;
}
function draw(s,p,count){ p.hand.push(...s.deck.splice(0,count)); }

// Spread high printed votes across the regular draws before play. This
// is a blind shuffle: it never uses scores, names, or decisions. The tail
// for extra draws stays random and the original deck size is unchanged.
function laterDraws(s,bank){
  const n=s.players.length,{laps}=roundPlan(s);
  const value=c=>c.value??(c.key==='joker'?250:c.key==='double'?180:0);
  const result=[];
  for(let lap=2;lap<=laps;lap+=2){
    const width=lap===laps?2:4;
    const batch=bank.slice(result.length,result.length+width*n).sort((a,b)=>value(b)-value(a));
    const packs=Array.from({length:n},()=>({cards:[],total:0}));
    for(let row=0;row<width;row++){
      shuffled(packs).sort((a,b)=>a.total-b.total);
      for(let i=0;i<n;i++){
        const card=batch[row*n+i];
        packs[i].cards.push(card);
        packs[i].total+=value(card);
      }
    }
    shuffled(packs);
    for(const p of packs){
      shuffled(p.cards);
      // Give each lap a useful placement when the four cards allow it.
      // Never substitute cards from another player's pack or the reserve.
      if(s.parallel&&width===4){
        const usable=c=>c.value>0||c.key==='protect'||c.key==='double';
        const [a,b,c,d]=p.cards.map(usable);
        if(a===b&&c===d&&a!==c)[p.cards[1],p.cards[2]]=[p.cards[2],p.cards[1]];
      }
      result.push(p.cards[0],p.cards[1]);
    }
    if(width===4)for(let i=0;i<n;i++){
      const index=s.parallel?s.orders[lap-1].indexOf(s.orders[lap][i]):(i+n-s.shifts[lap-1])%n;
      const pack=packs[index];
      result.push(pack.cards[2],pack.cards[3]);
    }
  }
  return result.concat(bank.slice(result.length));
}
function dealStructured(s){
  const n=s.players.length,faces=new Map(),counters=[],orders=[],rest=[];
  for(const card of s.deck){
    if(card.key==='vote'){
      if(!faces.has(card.value))faces.set(card.value,[]);
      faces.get(card.value).push(card);
    }else if(responses.includes(card.key))counters.push(card);
    else if(earlyOrder(card))orders.push(card);
    else rest.push(card);
  }
  assert(orders.length>=3*n&&counters.length>=n);
  const packs=shuffled(openingVotes(s)),firstDraws=[];
  for(const p of s.players){
    const [a,b,c]=packs.pop();
    p.hand=shuffled([faces.get(a).pop(),faces.get(b).pop(),counters.pop(),orders.pop(),orders.pop()]);
    firstDraws.push(shuffled([faces.get(c).pop(),orders.pop()]));
  }
  for(const list of faces.values())rest.push(...list);
  // Every remaining ID stays in the original bank, including the reserve.
  const pairs=s.parallel&&s.rallyInterval?s.orders[0].map(i=>firstDraws[i]):shuffled(firstDraws);
  s.deck=[...pairs.flat(),...laterDraws(s,shuffled([...rest,...counters,...orders]))];
}
function dealOpening(s){
  const n=s.players.length;
  if(structuredDeal(s))return dealStructured(s);
  if(dealRuleOf(s)!=='balanced'){for(const p of s.players)draw(s,p,5);return;}
  // Choose two positive, moderate vote cards per player; pair high and low so
  // no one starts with only dead cards or a 500-point advantage.
  const pool=shuffled(s.deck.filter(c=>c.key==='vote'&&c.value>=20&&c.value<=180));
  const selected=pool.slice(0,n*2);
  if(selected.length!==n*2){for(const p of s.players)draw(s,p,5);return;}
  selected.sort((a,b)=>a.value-b.value);
  const pairs=shuffled(Array.from({length:n},(_,i)=>[selected[i],selected[selected.length-1-i]]));
  const used=new Set(selected.map(c=>c.id));
  const utilityKeys=new Set(['extraDraw','extraMove','immunity','protect','double']);
  const utilities=shuffled(s.deck.filter(c=>utilityKeys.has(c.key)));
  const defenses=shuffled(s.deck.filter(c=>responses.includes(c.key)));
  // Reserve a playable support or attack card if there are enough utilities.
  const orders=utilities.length>=n?utilities:shuffled(s.deck.filter(c=>c.key!=='vote'&&!responses.includes(c.key)&&!['count','adjourn','confidence','recover','resign'].includes(c.key)));
  const support=orders.length>=n, defense=defenses.length>=n;
  for(let i=0;i<n;i++){
    const p=s.players[i];p.hand.push(...pairs[i]);
    if(support){p.hand.push(orders[i]);used.add(orders[i].id);}
    if(defense){p.hand.push(defenses[i]);used.add(defenses[i].id);}
  }
  s.deck=shuffled(s.deck.filter(c=>!used.has(c.id)));
  // Fill the remaining slots with an ordinary random draw, round-robin.
  for(const p of shuffled([...s.players])){draw(s,p,5-p.hand.length);p.hand=shuffled(p.hand);}
}
function discard(s,card){ s.discard.push(card); }
function take(list,id){
  const i=list.findIndex(c=>c.id===id);
  assert(i>=0,'الكرت غير موجود.');
  return list.splice(i,1)[0];
}
// A simultaneous play is limited to the player's own open districts.
// No card or public state changes until all eligible decisions arrive.
function rallyOptions(s,p){
  if(!p||p.out)return [];
  const plays=p.hand.flatMap(card=>['vote','double','protect'].includes(card.key)?
    forPlay(s,p,card,card.key).map(option=>({...option,type:'rally'})):[]);
  if(plays.length)return plays;
  const transfers=[];
  for(const src of open(p))for(const card of votesIn(src)){
    if(!amount(card))continue;
    for(const dest of open(p)){
      if(src===dest||votesIn(dest).length>=4)continue;
      transfers.push({...option(transfers.length,amount(card)+' من '+src.name+' إلى '+dest.name),
        from:src.id,to:dest.id,points:amount(card)});
    }
  }
  return transfers.length?[choice('انقل صوتًا','rallyMove',[field('transfer','نقل بين مناطقك',transfers)])]:[];
}
// The same one-minute presence window as the roster. A seat that was
// connected at the start keeps the whole deadline. Reconnecting seats
// can still join an open window, and committed moves always count.
function isOnline(s,p,at){
  return !!s.practice||p.seenAt===undefined||at-p.seenAt<60000;
}
function rallySize(s,t){
  if(!t.openedAt||s.practice)return t.eligible.length;
  return t.eligible.filter(id=>Object.hasOwn(t.submitted,id)||isOnline(s,player(s,id),t.openedAt)).length;
}
function revealRally(s,t,now){
  let placed=0;
  for(const p of s.players){
    const pick=t.submitted[p.id];
    if(!pick)continue;
    const from=pick.from==null?p.hand:region(p,pick.from).cards;
    region(p,pick.region).cards.push(take(from,pick.card));
    placed++;
  }
  s.pending=null;
  delete s.turnPausedAt;
  appendActivity(s,{type:'rallyReveal',actor:{id:s.judge.id,name:'الحكم الآلي'},
    text:'اللعب الجماعي · '+placed+' من '+rallySize(s,t)+' نفّذوا حركة.'},now);
  advanceParallel(s,now,true);
}
function openRally(s,stage,now){
  const eligible=s.players.filter(p=>rallyOptions(s,p).length).map(p=>p.id);
  if(!eligible.length)return false;
  const window={kind:'rally',id:randomUUID(),stage,eligible,submitted:{},deadline:now+moveDuration(s)*1000};
  if(s.rallyInterval)window.openedAt=now;
  if(!rallySize(s,window))return false;
  s.pending=window;
  s.turn=null;
  s.turnId=randomUUID();
  s.turnAt=now;
  s.baseMoves=s.moves=0;
  s.notice='اختاروا كروتكم مع بعض.';
  return true;
}
function advanceParallel(s,now,fromReveal=false){
  if(!fromReveal)s.cursor++;
  while(true){
    if(s.cursor===12){
      if(s.lap>=s.laps){finish(s,s.closing!=='adjourn');return;}
      s.cursor=0;
      s.lap++;
      s.lapStart=s.orders[s.lap-1][0];
      for(const index of s.orders[s.lap-1]){
        // Keep the draw pairs aligned after a resignation.
        const p=s.players[index];
        if(p.out)s.discard.push(...s.deck.splice(0,2));
        else draw(s,p,2);
      }
    }
    const interval=rallyInterval(s);
    if(!fromReveal&&s.cursor%interval===0&&openRally(s,1+s.cursor/interval,now))return;
    fromReveal=false;
    const p=s.players[s.orders[s.lap-1][s.cursor]];
    if(p.out){s.cursor++;continue;}
    s.turnId=randomUUID();
    s.turn=p.id;
    s.turnAt=now;
    p.immunity=Math.max(0,p.immunity-1);
    s.baseMoves=s.moves=p.rest?1:2;
    p.rest=0;
    s.notice='الدور على '+p.name;
    return;
  }
}
function advance(s,now=Date.now()){
  s.turnId=randomUUID();
  const previous=player(s,s.turn);
  if(previous){
    while(previous.hand.length>7) discard(s,previous.hand.splice(randomInt(previous.hand.length),1)[0]);
    previous.mute=Math.max(0,previous.mute-1);
  }
  if((!s.laps&&!s.deck.length)||s.players.every(p=>p.out)){finish(s,s.closing!=='adjourn');return;}
  if(s.parallel){advanceParallel(s,now);return;}
  for(const {index,lap,start} of upcomingSeats(s)){
    const p=s.players[index];
    if(s.laps)s.lap=lap;
    if(s.rotatingLaps)s.lapStart=start;
    p.immunity=Math.max(0,p.immunity-1);
    if(p.rest&&!balancedCards(s)){p.rest--;p.mute=Math.max(0,p.mute-1);continue;}
    s.turn=p.id;
    s.turnAt=now;
    s.moves=s.baseMoves=p.rest?1:3;
    p.rest=0;
    s.notice='الدور على '+p.name;
    draw(s,p,2);
    return;
  }
  finish(s,s.closing!=='adjourn');
}
function cycle(s,now=Date.now()){
  delete s.undo;
  if(s.correctionEpoch)s.correctionEpoch=randomUUID();
  s.cycle++;
  s.phase='playing';
  const plan=roundPlan(s);
  if(s.parallel){
    s.orders=drawOrders(s,plan.laps);
    s.cursor=11;
  }
  if(s.rotatingLaps)s.shifts=drawLapShifts(s.players.length,plan.laps);
  s.deck=deck(s);
  s.discard=[];
  s.pending=null;
  s.paused=false;
  for(const p of s.players){
    Object.assign(p,{regions:p.districts.map(id=>({id,name:districtName(id),cards:[],locked:false})),hand:[],
      points:0,penalty:0,violations:0,immunity:0,rest:0,mute:0,out:false,restricted:[],secretUntil:0,inspection:null});
  }
  dealOpening(s);
  delete s.closing;
  if(plan)Object.assign(s,plan,{lap:0});
  s.turn=s.parallel?null:s.players[(s.first+s.cycle-2+s.players.length)%s.players.length].id;
  delete s.nextAt;
  delete s.turnPausedAt;
  advance(s,now);
}
function start(s,actor,a={}){
  assert(actor&&(isAuto(s)?isHost(s,actor):actor.id===s.judge.id),
    isAuto(s)?'صاحب الغرفة يبدأ المباراة.':'الحكم يبدأ المباراة.');
  assert(s.phase==='lobby'&&districtLimit(s)>0,'يحتاج اللعب إلى 3 مرشحين على الأقل.');
  assert(isAuto(s)||!s.judgeEpoch||a.judgeEpoch===s.judgeEpoch,'حدّث لوحة الحكم قبل بدء المباراة.');
  assert(!s.correctionEpoch||a.correctionEpoch===s.correctionEpoch,'حدّث الطاولة قبل بدء المباراة.');
  assert(districtReady(s),'حدد طريقة توزيع المناطق وأكمل اختيار جميع المرشحين.');
  if(a.order?.length){
    assert(a.order.length===s.players.length&&new Set(a.order).size===s.players.length&&a.order.every(id=>player(s,id)));
    s.players=a.order.map(id=>player(s,id));
  }
  const first=a.first==='random'||(a.first==null&&parallelMode(s))?randomInt(s.players.length):a.first?s.players.findIndex(p=>p.id===a.first):0;
  assert(first>=0);
  if(s.districtMode==='random')for(const p of s.players)p.districts=[];
  fillDistricts(s);
  for(const p of s.players)p.total=0;
  const fairMatch=deckProfileOf(s)==='balanced';
  s.parallel=parallelMode(s);
  if(s.parallel)s.rallyInterval=rallyInterval(s);
  Object.assign(s,{first,fairMatch,rotatingLaps:fairMatch,cycle:0,cycles:cycleCount(s),results:[],entries:[]});
  cycle(s);
  if(!isAuto(s))s.judgeEpoch=randomUUID();
  appendActivity(s,{type:'start',actor:{id:actor.id,name:actor.name}});
}
function rematch(s){
  assert(s.phase==='finished','انتظروا نهاية المباراة.');
  s.previousMatch={rows:rows(s,p=>p.total),cycles:s.cycles,finishedAt:s.finishedAt??Date.now()};
  s.players=s.players.map(p=>({id:p.id,name:p.name,role:p.role??'player',districts:s.districtMode?[]:[...(p.districts??[])],seenAt:p.seenAt}));
  if(s.districtMode)s.districtMode='undecided';
  for(const key of ['first','turnId','turnAt','baseMoves','pausedAt','turnPausedAt','nextAt','undo',
    'aidReceipt','reaction','finishedAt','fairMatch','rotatingLaps','shifts','laps','lap','lapStart','closing','bonusCount','orders','cursor'])delete s[key];
  if(s.parallelPreference===undefined)delete s.parallel;
  else s.parallel=s.parallelPreference;
  Object.assign(s,{phase:'lobby',cycle:0,cycles:cycleCount(s),turn:null,moves:0,deck:[],
    discard:[],pending:null,results:[],entries:[],paused:false,correctionEpoch:randomUUID(),
    notice:'الغرفة جاهزة لتجهيز مباراة جديدة.'});
}

function field(name,label,items,multiple=false){return {name,label,options:items,multiple};}
const option=(value,label)=>({value,label});
const targets=(s,p,fn)=>s.players.filter((q,i)=>q.id!==p.id&&!q.out&&fn(q,i));
const feeTargets=(s,p)=>targets(s,p,q=>!immune(q)&&!p.restricted.includes(q.id)&&hasFeeVotes(q));
const playerField=(name,label,ps)=>field(name,label,ps.map(p=>option(p.id,p.name)));
const regionField=(name,label,rs)=>field(name,label,rs.map(r=>option(r.id,r.name)));
const choice=(label,type,fields=[],params={})=>({label,type,fields,...params});
const isFieldValue=(f,val)=> f.multiple ? Array.isArray(val)&&val.length>=(f.min??0)&&val.length<=(f.max??f.options.length)&&
  new Set(val).size===val.length&&val.every(v=>f.options.some(o=>o.value===v)) : f.options.some(o=>o.value===val);
function findChoice(choices,a){
  return choices.find(c=>c.type===a.type&&c.card===a.card&&c.as===a.as&&
    c.fields.every(f=>isFieldValue(f,a[f.name])));
}
function forPlay(s,p,card,key,as){
  if(key==='vote'&&card.key==='joker'&&(as>voteLimit(s)||!votes.some(([value])=>value===as)))return [];
  if(key!=='vote'&&(!Object.hasOwn(definitions,key)||key==='joker'))return [];
  const param={card:card.id,...(as===undefined?{}:{as})};
  const label=key==='vote'?(as??card.value)+' أصوات':definitions[key][0];
  const description=cardDescription(s,key);
  const make=(fields=[])=>fields.every(f=>f.options.length)?[choice(label,'play',fields,{...param,description})]:[];
  const rs=open(p);
  if(key==='vote')return make([regionField('region','المنطقة',rs.filter(r=>votesIn(r).length<4))]);
  if(key==='double'||key==='protect')return make([regionField('region','المنطقة',rs.filter(r=>!r.cards.some(c=>(c.as||c.key)===key)))]);
  if(key==='swap')return make([regionField('region','منطقتك',rs.filter(r=>votesIn(r).length)),playerField('target','شريك البدل',targets(s,p,q=>open(q).some(r=>votesIn(r).length)))]);
  if(key==='recover')return make([field('from','الكرت في الساحة',s.discard.map((c,i)=>option(c.id,amount(c)===undefined?nameOf(c):'كرت أصوات مخفي · '+(i+1))))]);
  if(key==='extraMove'&&!s.baseMoves)return [];
  if(key==='extraDraw'&&!canDrawExtra(s))return [];
  if(s.closing&&(key==='count'||key==='adjourn'))return [];
  if(key==='fee'){
    const eligible=feeTargets(s,p);
    if(!eligible.length)return [];
    if(balancedCards(s))return make([{...playerField('targets','اختر من خصم واحد إلى 3 خصوم',eligible),multiple:true,min:1,max:3}]);
  }
  if(['count','adjourn','confidence'].includes(key)&&!middle(s))return [];
  if(responses.includes(key))return [];
  if(attacks.includes(key)){
    // A last-lap rest has no effect on seats that have already played.
    const lastLap=key==='rest'&&s.laps&&s.lap===s.laps;
    const order=index=>s.parallel?s.orders[s.lap-1].indexOf(index):(index-firstSeat(s)+s.players.length)%s.players.length;
    const currentSeat=lastLap?order(s.players.indexOf(p)):0;
    const eligible=targets(s,p,(q,index)=>(!lastLap||order(index)>currentSeat)&&!p.restricted.includes(q.id)&&(key==='strip'?immune(q):!immune(q)) &&
      (key==='burnCard'?q.hand.length>0 : /^burn(100|200|300)$/.test(key)?hasBurnable(q) :
        key==='steal'?stealableRegions(s,q).length>0 : key==='rest'?!q.rest : true));
    return make([playerField('target','المستهدف',eligible)]);
  }
  return make();
}
function playChoices(s,p){
  if(s.turn!==p.id||!s.moves||p.out)return [];
  return p.hand.flatMap(c=>c.key==='joker'
    ? [...votes.map(([v])=>v),...Object.keys(definitions).filter(k=>k!=='joker')].flatMap(as=>forPlay(s,p,c,typeof as==='number'?'vote':as,as))
    : forPlay(s,p,c,c.key));
}
function bankActions(s,p){
  if(p.out||s.turn!==p.id) return [];
  const result=[choice('إنهاء الدور','end')];
  if(s.moves) for(const r of open(p)) for(const c of votesIn(r)){
    result.push(choice('حرق '+amount(c)+' من '+r.name,'ownBurn',[],{card:c.id,region:r.id}));
    const destinations=open(p).filter(q=>q!==r&&votesIn(q).length<4);
    if(destinations.length) result.push(choice('نقل '+amount(c)+' من '+r.name,'move',[regionField('to','المنطقة الجديدة',destinations)],{card:c.id,region:r.id}));
  }
  return result;
}
function spend(s,bonus=false){
  if(bonus){s.moves++;return;}
  s.moves--;
  s.baseMoves=Math.max(0,s.baseMoves-1);
}
function discardPlay(s,card){
  if(card.key==='joker') delete card.as;
  discard(s,card);
}
function response(s,key,source,target,params={}){
  s.pending={kind:'response',id:randomUUID(),key,source,target,direction:0,effective:true,
    lastTarget:target,sideNames:{[source]:player(s,source)?.name,[target]:player(s,target)?.name},played:[],passed:[],...params};
  s.notice='بانتظار الرد على '+definitions[key][0];
}
function actualCard(p,a){return p.hand.find(c=>c.id===a.card);}
function use(s,p,a){
  const original=actualCard(p,a);
  assert(original,'هذا الكرت ليس في يدك.');
  const match=findChoice(forPlay(s,p,original,original.key==='joker'?
    typeof a.as==='number'?'vote':a.as:original.key,original.key==='joker'?a.as:undefined),a);
  // A stale or illegal choice is never a committed move. Refresh and retry.
  assert(match,'الهدف أو توقيت الكرت لم يعد صالحًا. لم يُخصم الكرت أو الحركة.');
  const card=take(p.hand,a.card);
  if(card.key==='joker') card.as=a.as;
  const key=amount(card)!==undefined?'vote':card.as||card.key;
  spend(s,key==='extraMove');
  s.notice=p.name+' لعب '+(key==='vote'?'كرت أصوات':nameOf(card));
  if(['vote','double','protect'].includes(key)){
    region(p,a.region).cards.push(card);
    return;
  }
  discard(s,card);
  if(attacks.includes(key)){
    response(s,key,p.id,a.target);
    return;
  }
  if(key==='swap'){
    s.pending={kind:'swap',id:randomUUID(),source:p.id,target:a.target,region:a.region,excluded:[],passed:[],accepted:null};
    return;
  }
  if(key==='fee'){
    const due=feeTargets(s,p).filter(q=>!balancedCards(s)||a.targets.includes(q.id)).map(q=>q.id);
    nextFee(s,p.id,s.parallel&&s.rallyInterval?shuffled(due):due);
    return;
  }
  if(key==='immunity')p.immunity+=3;
  if(key==='secret')p.secretUntil=Date.now()+60000;
  if(key==='extraDraw')drawExtra(s,p);
  if(key==='recover'){
    const recovered=take(s.discard,a.from);
    if(recovered.key==='joker') delete recovered.as;
    p.hand.push(recovered);
  }
  if(key==='resign'){
    record(s,p,'استقالة',boardScore(p));
    exitCycle(s,p,'استقال');
    advance(s);
  }
  if(key==='count'||key==='adjourn'){
    if(!s.laps){finish(s,key==='count');return;}
    s.closing=key;
    s.laps=s.lap;
    s.notice=key==='count'?'الفرز بعد اكتمال هاللفة.':'رفع الجلسة بعد هاللفة. نحسب المسجّل فقط.';
  }
}
function exitCycle(s,p,reason){
  p.out=reason;
  for(const c of p.hand) discard(s,c);
  p.hand=[];
  for(const r of p.regions) if(!r.locked) r.cards.splice(0).forEach(c=>discard(s,c));
}
function eligibleVotes(p,protect){
  return open(p).filter(r=>!protect||!protectedRegion(r)).flatMap(r=>votesIn(r).map(c=>({r,c})));
}
function removeVotes(s,p,ids,minimum,protect){
  const eligible=eligibleVotes(p,protect);
  const available=eligible.reduce((sum,{c})=>sum+amount(c),0);
  const chosen=eligible.filter(({c})=>ids.includes(c.id));
  assert(available<minimum?chosen.length===eligible.length:chosen.reduce((sum,{c})=>sum+amount(c),0)>=minimum,
    available<minimum?'اختر كل الأصوات المتاحة.':'اختر أصواتًا بمجموع '+minimum+' أو أكثر.');
  return chosen.map(({r,c})=>take(r.cards,c.id));
}
function nextFee(s,source,due){
  due=due.filter(id=>{const p=player(s,id);return p&&!p.out&&hasFeeVotes(p);});
  if(!due.length){s.pending=null;return;}
  response(s,'fee',source,due[0],{due:due.slice(1)});
}
function canRespond(s,p,t){
  if(p.out||t.passed.includes(p.id))return false;
  if(p.id===t.lastTarget)return true;
  return (balancedCards(s)||!p.rest)&&p.id!==t.source&&p.id!==t.target;
}
function responseCards(p,key){
  return p.hand.filter(c=>c.key===key||c.key==='joker');
}
function responseChoices(s,p,t){
  if(!canRespond(s,p,t))return [];
  const side=t.lastTarget;
  const tag={response:t.id,side,step:t.played.length};
  const choices=[choice('مرّر الرد','pass',[],tag)];
  const allowed=p.id===t.lastTarget?['cancel']:['aid'];
  if(!t.swap&&!t.due&&p.id===t.target&&!t.played.length)allowed.push('reverse');
  for(const key of allowed){
    if(t.played.some(c=>c.side===side&&c.key===key))continue;
    const aidSide=key==='aid'?' · دفاع عن '+(t.sideNames?.[side]??'الطرف المعني'):'';
    for(const card of responseCards(p,key))
      choices.push(choice(definitions[key][0]+aidSide,'respond',[],{
        card:card.id,...tag,...(card.key==='joker'?{as:key}:{})
      }));
  }
  // No pass-only prompt or write for a bystander with no available response.
  return isAuto(s)&&balancedCards(s)&&choices.length===1?[]:choices;
}
function consumeResponse(s,p,a){
  const card=take(p.hand,a.card);
  if(card.key==='joker')card.as=a.as;
  discard(s,card);
  return card.as||card.key;
}
function eligibleSwapIntervention(s,p,t){
  return !p.out&&(balancedCards(s)||!p.rest)&&!immune(player(s,t.source))&&p.id!==t.source&&p.id!==t.target&&!t.passed.includes(p.id);
}
function completeSwap(s,t){
  const p=player(s,t.source),q=player(s,t.target);
  const own=region(p,t.region),other=region(q,t.accepted);
  const payout=swapPayout(s,regionScore(own),regionScore(other));
  own.locked=other.locked=true;
  record(s,p,'بدل',payout.source);
  record(s,q,'بدل',payout.target);
  s.notice='تم تسجيل البدل · حُفظت النتيجة للفرز';
  s.pending=null;
}
function maybeSwap(s,t){
  if(t.accepted===null)return;
  // The human judge keeps the original pass/resolve rule. Only the server
  // checks for live counters; no other player's hand is put in the view.
  if(!isAuto(s)){
    if(!s.players.some(p=>eligibleSwapIntervention(s,p,t)))completeSwap(s,t);
    return;
  }
  if(swapWindow(s,t)&&s.players.some(p=>eligibleSwapIntervention(s,p,t)&&
    p.hand.some(c=>['breakSwap','redirectSwap','joker'].includes(c.key)))){
    s.notice='قُبل البدل. مهلة التدخل 5 ثوانٍ.';
    return;
  }
  completeSwap(s,t);
}
function swapAcceptance(s,p,t){
  const source=player(s,t.source),own=region(source,t.region);
  const options=open(p).filter(r=>votesIn(r).length).map(r=>option(r.id,r.name+' · '+regionScore(r)+' صوت'));
  return choice('قبول البدل','accept',[field('region','اختر منطقتك',options)],{offer:t.id,
    description:source.name+' يعرض '+own.name+' · '+votesIn(own).length+' من 4 خانات. قيمة العرض مخفية. '+
      (swapRuleOf(s)==='classic'?'كل طرف يسجّل مجموع المنطقتين.':'تسجّل أصواتك مع مكافأة نصف المنطقة الأصغر حتى 200 صوت.')});
}
function swapChoices(s,p,t){
  const out=[];
  if(p.id===t.target&&t.accepted===null){
    out.push(swapAcceptance(s,p,t),choice('رفض البدل','decline'));
  }
  const eligible=eligibleSwapIntervention(s,p,t);
  if(eligible||p.id===t.target&&t.accepted===null){
    for(const key of ['breakSwap','redirectSwap']) for(const card of responseCards(p,key))
      out.push(choice(definitions[key][0],'intervene',[],{offer:t.id,card:card.id,...(card.key==='joker'?{as:key}:{})}));
  }
  if(eligible&&(!isAuto(s)||!balancedCards(s)||out.length))out.push(choice('لا أتدخل','pass'));
  return out;
}
function applySwap(s,p,t,a){
  if(a.type==='accept'){
    t.accepted=a.region;
    if(swapWindow(s,t))delete t.deadline;
    s.notice='قُبل العرض وبانتظار حسم التدخلات.';
    maybeSwap(s,t);
  }
  if(a.type==='decline'){s.pending=null;s.notice='رُفض البدل.';}
  if(a.type==='pass'){
    t.passed.push(p.id);
    maybeSwap(s,t);
  }
  if(a.type==='intervene'){
    const key=consumeResponse(s,p,a);
    if(p.id===t.target){
      s.pending=null;
      s.notice='احترق كرت الرد واحتُسب رفضًا للبدل.';
      return;
    }
    response(s,key,p.id,t.source,{swap:t});
  }
}
function resolveResponse(s,t,now=Date.now()){
  if(t.swap){
    if(!t.effective){
      s.pending=t.swap;
      s.pending.passed=[];
      maybeSwap(s,s.pending);
    }else if(t.key==='breakSwap'){
      s.pending=null;
      s.notice='انكسر البدل.';
    }else{
      const swap=t.swap;
      swap.excluded.push(swap.target);
      const p=player(s,swap.source);
      if(targets(s,p,q=>!swap.excluded.includes(q.id)&&open(q).some(r=>votesIn(r).length)).length){
        s.pending={kind:'redirect',id:randomUUID(),swap};
        s.notice='اختر شريكًا آخر للبدل.';
      }else{
        s.pending=null;
        s.notice='احترق البدل لعدم توفر شريك آخر.';
      }
    }
    return;
  }
  if(!t.effective){
    s.notice='أُلغي '+definitions[t.key][0]+'.';
    if(t.due)nextFee(s,t.source,t.due);else s.pending=null;
    return;
  }
  const source=player(s,t.direction?t.target:t.source);
  const target=player(s,t.direction?t.source:t.target);
  s.pending=null;
  const key=t.key;
  s.notice=source.name+' ← '+definitions[key][0]+' ← '+target.name;
  if(key==='rest'){
    if(t.direction&&!balancedCards(s))advance(s,now);else target.rest=Math.max(1,target.rest);
  }
  if(key==='exchange')[source.hand,target.hand]=[target.hand,source.hand];
  if(key==='inspect')source.inspection={name:target.name,hand:target.hand.map(c=>cardInfo(c,s)),until:Date.now()+60000};
  if(key==='mute')target.mute+=3;
  if(key==='strip')target.immunity=0;
  if(key==='restrict'&&!target.restricted.includes(source.id))target.restricted.push(source.id);
  if(key==='confidence')s.pending={kind:'vote',id:randomUUID(),target:target.id,votes:{}};
  if(key==='steal'){
    if(stealableRegions(s,target).length)s.pending={kind:'steal',id:randomUUID(),chooser:source.id,target:target.id};
    else s.notice='ما عند '+target.name+' منطقة متاحة للأخذ.';
  }
  if(key==='burnCard'&&target.hand.length)s.pending={kind:'burnCard',id:randomUUID(),chooser:source.id,target:target.id};
  if(key.startsWith('burn')&&key!=='burnCard'&&!hasBurnable(target))s.notice='انتهى الحرق: '+target.name+' لا يملك أصواتًا قابلة للحرق.';
  if(key.startsWith('burn')&&key!=='burnCard'&&hasBurnable(target))
    s.pending={kind:'burnVotes',id:randomUUID(),chooser:(t.direction?source:target).id,target:target.id,minimum:Number(key.slice(4))};
  if(key==='fee'){
    if(eligibleVotes(target,false).length)
      s.pending={kind:'pay',id:randomUUID(),chooser:target.id,target:target.id,source:source.id,due:t.due,minimum:100};
    else nextFee(s,t.source,t.due);
  }
}
function applyResponse(s,p,t,a){
  if(a.type==='accept'){
    t.swap.accepted=a.region;
    s.notice=isAuto(s)?'قُبل البدل وبانتظار حسم الردود.':'القبول والتدخل بانتظار قرار الحكم.';
    return;
  }
  if(a.type==='pass')t.passed.push(p.id);
  if(a.type==='respond'){
    const key=consumeResponse(s,p,a);
    const side=t.lastTarget;
    t.played.push({side,key,actor:p.id});
    if(key==='aid')s.aidReceipt={response:t.id,pendingId:t.id,side,step:t.played.length-1,actor:p.id};
    if(key==='reverse'){
      t.direction=1;
      t.lastTarget=t.source;
    }else{
      t.effective=!t.effective;
      t.lastTarget=side===t.source?t.target:t.source;
    }
    t.passed=[];
    s.notice=p.name+' لعب '+definitions[key][0];
  }
  if((isAuto(s)||!(t.swap&&t.swap.accepted!==null))&&!s.players.some(q=>responseChoices(s,q,t).some(c=>c.type==='respond')))resolveResponse(s,t);
}
function pendingChoices(s,p,t){
  if(!p||p.out)return [];
  if(t.kind==='rally'){
    if(!t.eligible.includes(p.id)||Object.hasOwn(t.submitted,p.id))return [];
    return [...rallyOptions(s,p),choice('أمرّر','rallyPass')];
  }
  if(t.kind==='swap')return swapChoices(s,p,t);
  if(t.kind==='response'){
    const result=responseChoices(s,p,t);
    if(t.swap&&t.swap.target===p.id&&t.swap.accepted===null)result.push(swapAcceptance(s,p,t.swap));
    return result;
  }
  if(t.kind==='redirect'){
    if(t.swap.source!==p.id)return [];
    return [choice('عرض البدل','redirect',[playerField('target','الشريك الجديد',targets(s,p,q=>!t.swap.excluded.includes(q.id)&&open(q).some(r=>votesIn(r).length)))]),choice('التنازل عن البدل','decline')];
  }
  if(t.kind==='vote')return Object.hasOwn(t.votes,p.id)?[]:[choice('صوّت على طرح الثقة','confidenceVote',[
    field('vote','تصويتك',[option(true,'مع الطرد'),option(false,'ضد الطرد')])])];
  if(p.id!==t.chooser)return [];
  const target=player(s,t.target);
  if(t.kind==='steal')return [choice('خذ منطقة','steal',[regionField('region','المنطقة',stealableRegions(s,target))])];
  if(t.kind==='burnCard')return [choice('احرق كرتًا مقلوبًا','burnCard',[field('index','موقع الكرت',target.hand.map((_,i)=>option(i,'كرت '+(i+1))))])];
  if(t.kind==='burnVotes'||t.kind==='pay'){
    const blind=p.id!==target.id;
    const items=eligibleVotes(target,t.kind==='burnVotes').map(({r,c},i)=>
      option(c.id,r.name+' · '+(blind?'كرت '+(i+1)+' مخفي':amount(c))));
    const cards=field('cards',blind?'اختر الكروت المخفية':'اختر الأصوات',items,true);
    if(blind)Object.assign(cards,{blind:true,min:1});
    return [choice((t.kind==='pay'?'سلّم':'احرق')+' '+t.minimum+' صوت أو المتاح',t.kind,[cards])];
  }
  if(t.kind==='allocate')return [choice('ضع '+amount(t.cards[0])+' صوت','allocate',[regionField('region','المنطقة',open(p).filter(r=>votesIn(r).length<4))])];
  return [];
}
function startAllocation(s,t,cards){
  const source=player(s,t.source);
  if(!cards.length||!open(source).some(r=>votesIn(r).length<4)){
    cards.forEach(c=>discard(s,c));
    nextFee(s,t.source,t.due);
    return;
  }
  s.pending={kind:'allocate',id:randomUUID(),source:t.source,chooser:t.source,target:t.target,due:t.due,cards};
}
function resolveConfidence(s,t,now=Date.now()){
  const electorate=s.players.filter(q=>!q.out);
  const passed=Object.values(t.votes).filter(Boolean).length>electorate.length/2;
  s.pending=null;
  s.notice=passed?'أُقرّ طرح الثقة في '+player(s,t.target).name+'.':'رُفض طرح الثقة في '+player(s,t.target).name+'.';
  if(passed){
    const target=player(s,t.target);
    exitCycle(s,target,'مطرود');
    if(s.turn===target.id)advance(s,now);
  }
}
function applyPending(s,p,t,a){
  if(t.kind==='rally'){
    if(a.type==='rallyMove'){
      const {from,to,points}=rallyOptions(s,p)[0].fields[0].options[a.transfer];
      const card=votesIn(region(p,from)).find(c=>amount(c)===points);
      t.submitted[p.id]={from,card:card.id,region:to};
    }else t.submitted[p.id]=a.type==='rally'?{card:a.card,region:a.region}:null;
    if(Object.keys(t.submitted).length===rallySize(s,t))revealRally(s,t,Date.now());
    return;
  }
  if(t.kind==='response'){applyResponse(s,p,t,a);return;}
  if(t.kind==='swap'){applySwap(s,p,t,a);return;}
  if(t.kind==='redirect'){
    if(a.type==='decline'){s.pending=null;return;}
    s.pending={...t.swap,id:randomUUID(),target:a.target,passed:[],accepted:null};
    return;
  }
  if(t.kind==='vote'){
    t.votes[p.id]=a.vote;
    const electorate=s.players.filter(q=>!q.out);
    if(electorate.every(q=>Object.hasOwn(t.votes,q.id)))resolveConfidence(s,t);
    return;
  }
  const target=player(s,t.target);
  if(t.kind==='steal'){
    const index=target.regions.findIndex(r=>r.id===a.region);
    p.regions.push(target.regions.splice(index,1)[0]);
    s.pending=null;
  }
  if(t.kind==='burnCard'){
    discard(s,target.hand.splice(a.index,1)[0]);
    s.pending=null;
  }
  if(t.kind==='burnVotes'){
    let ids=a.cards;
    if(t.chooser!==t.target){
      // A reflected burn prioritizes the blind picks. Never let retries
      // on insufficient subtotals reveal a hidden card's value.
      const cards=new Map(eligibleVotes(target,true).map(({c})=>[c.id,amount(c)]));
      ids=[];
      let sum=0;
      for(const id of new Set([...a.cards,...cards.keys()])){
        ids.push(id);
        sum+=cards.get(id);
        if(sum>=t.minimum)break;
      }
    }
    removeVotes(s,target,ids,t.minimum,true).forEach(c=>discard(s,c));
    s.pending=null;
  }
  if(t.kind==='pay')startAllocation(s,t,removeVotes(s,target,a.cards,t.minimum,false));
  if(t.kind==='allocate'){
    region(p,a.region).cards.push(t.cards.shift());
    startAllocation(s,t,t.cards);
  }
}
const pendingLabels={
  rally:'لعبة جماعية',
  response:'بانتظار الردود',swap:'بانتظار حسم البدل',redirect:'بانتظار اختيار شريك آخر',
  vote:'تصويت طرح الثقة',steal:'بانتظار اختيار المنطقة',burnCard:'بانتظار اختيار الكرت',
  burnVotes:'بانتظار اختيار الأصوات',pay:'بانتظار دفع رسوم التسجيل',allocate:'بانتظار توزيع الأصوات'
};
function judgeChoices(s){
  if(s.phase==='lobby'){
    const first=field('first',parallelMode(s)?'أول دور فردي':'أول مرشح',[option('random','قرعة عادلة'),...s.players.map(p=>option(p.id,p.name))]);
    const actions=districtLimit(s)&&districtReady(s)?[choice('بدء المباراة','start',[first])]:[];
    const modeOptions=[
      ...(s.districtMode!=='random'?[option('random',districtModes.random)]:[]),
      ...(districtLimit(s)&&s.districtMode!=='manual'?[option('manual',districtModes.manual)]:[]),
      ...(s.districtMode==='manual'||s.districtMode==='random'?[option('undecided','إعادة فتح الانتظار وإلغاء الاختيارات')]:[])
    ];
    if(modeOptions.length)actions.push(choice('طريقة توزيع المناطق','setDistrictMode',[field('districtMode','طريقة التوزيع',modeOptions)],{description:'القرعة توزع المناطق بالتساوي عند البداية. اختيار المرشحين يثبت العدد الحالي ويتيح لكل مرشح اختيار مناطقه؛ تغيير الطريقة يمسح الاختيارات.'}));
    if(s.players.length>1)actions.push(choice('رتّب المقاعد','reorder',[
      playerField('target','المرشح',s.players),field('seat','ترتيب المقعد',s.players.map((_,i)=>option(i,i+1)))
    ]));
    actions.push(choice('مدة المباراة','setFormat',[field('format','نمط المباراة',Object.entries(formats).map(([value,f])=>option(value,f.label)))]));
    if(offersParallel(s))actions.push(choice('إيقاع اللعب','setParallel',[field('pace','طريقة الأدوار',
      [option('parallel','جماعي كل 4 أدوار'),option('six','جماعي كل 6 أدوار'),option('sequential','الأدوار الفردية فقط')])],
      {description:'الكل يلعب في بداية اللفة ثم كل 4 أو 6 أدوار، ولكل مرشح دور فردي بحركتين. في الفردي فقط لكل مرشح 3 حركات متتالية.'}));
    actions.push(choice('توازن الرزمة','setDeckProfile',[field('profile','نوع الرزمة',Object.entries(deckProfiles).map(([value,label])=>option(value,label)))],{description:'المتوازنة فيها لفات كاملة، احتياطي للسحب الإضافي ومكافأة للدوائر، مع حدود للرسوم وأخذ المناطق. الأصلية تنتهي بنفاد البنك وتبقي تأثير الكروت القديم.'}));
    actions.push(choice('توزيع الكروت','setDealRule',[field('dealRule','توزيع أول 5 كروت',Object.entries(dealRules).map(([value,label])=>option(value,label)))],{description:parallelMode(s)?'بالبداية المتوازنة مجموع أصوات أول 7 كروت لكل واحد 200 صوت، ومعاها كرت رد و3 كروت حركة. السحب العشوائي يلغي هالضمان.':currentDeck(s)?'البداية المتوازنة تضمن 120 أو 140 صوتًا، وكرت رد وكرتين للحركة. أول سحبة فيها 40 إلى 80 صوتًا وكرت حركة. العشوائية تلغي هالضمان.':'البداية المتوازنة تقارب قيمة كرتَي أصوات وتوزع كروت الدعم والرد حسب المتاح.'}));
    actions.push(choice('قانون البدل','setSwapRule',[field('rule','طريقة حساب البدل',Object.entries(swapRules).map(([value,label])=>option(value,label)))],{description:'المتوازن: يسجّل كل طرف أصواته ومكافأة تصل إلى 200. الأصلي: يسجّل كل طرف مجموع المنطقتين.'}));
    const removable=s.players.filter(p=>!isAuto(s)||p.id!==s.host?.id);
    if(removable.length&&s.districtMode!=='manual')actions.push(choice('إزالة مقعد من الانتظار','removePlayer',[playerField('target','المرشح',removable)],{description:'يزال المقعد قبل بداية المباراة فقط. يستطيع صاحبه الانضمام من جديد.'}));
    if(isAuto(s))actions.push(choice('غيّر وقت الحركة','setMoveDuration',[
      field('seconds','الوقت لكل حركة',moveDurations.map(seconds=>option(seconds,seconds+' ثانية')))
    ]));
    return actions;
  }
  if(s.phase==='intermission'||s.phase==='finished'){
    const actions=s.phase==='intermission'&&!s.paused?[choice('ابدأ الدورة التالية','next')]:[];
    if(s.phase==='finished')actions.push(choice('مباراة جديدة بنفس الربع','rematch',[],{
      description:'ترجع الغرفة إلى التجهيز بنفس المرشحين والمقاعد. حدّدوا أول مرشح ووقت الحركة قبل البداية.'
    }));
    if(canUndo(s)){
      actions.push(choice(s.paused?'استئناف عرض النتيجة':'إيقاف للمراجعة',s.paused?'resume':'pause'));
      if(s.paused)actions.push(undoChoice(s));
    }
    return actions;
  }
  if(s.phase!=='playing')return [];
  const pause=choice(s.paused?'استئناف اللعب':'إيقاف اللعب مؤقتًا',s.paused?'resume':'pause');
  const penaltyTarget=playerField('target','المرشح',s.players);
  const adjustments=[
    choice('سجّل عقوبة','penalty',[penaltyTarget]),
    choice('عدّل مجموع العقوبة','adjustPenalty',[penaltyTarget,
      field('points','مجموع الخصم',Array.from({length:31},(_,i)=>option(i*100,i*100)))]),
    choice('ارفع العقوبة','clearPenalty',[penaltyTarget]),
    choice('طرد حتى الدورة التالية','expel',[penaltyTarget])
  ];
  if(s.paused)return [pause,...(canUndo(s)?[undoChoice(s)]:[]),...adjustments];
  const choices=[pause,...adjustments];
  if(s.pending){
    if(s.pending.kind==='response'||s.pending.kind==='swap'&&s.pending.accepted!==null)
      choices.push(choice('اعتمد الردود الحالية','resolve'));
    if(s.pending.kind==='response'&&s.pending.swap?.accepted!=null)
      choices.push(choice('اعتمد قبول البدل أولًا','acceptFirst'));
    choices.push(choice('إلغاء الإجراء المعلّق','void'));
  }else if(Date.now()-s.turnAt>=turnDuration)choices.push(choice('إنهاء الدور بعد 60 ثانية','forceEnd'));
  return choices;
}
function choices(s,actor){
  if(!isAuto(s)&&actor.id===s.judge.id)return judgeChoices(s);
  const p=player(s,actor.id);
  if(!p)return [];
  if(s.phase==='lobby'){
    const actions=isHost(s,actor)?judgeChoices(s):[];
    if(s.districtMode==='random'||s.districtMode==='undecided')return actions;
    const options=districtCatalog(s).filter(r=>r.owner===null||r.owner===p.id).map(r=>option(r.id,r.name));
    actions.push(choice('اختيار المناطق','districts',[field('districts','اختر '+(districtLimit(s)||8)+' مناطق',options,true)]));
    return actions;
  }
  if(['intermission','finished'].includes(s.phase)&&isHost(s,actor))return judgeChoices(s);
  if(s.phase!=='playing'||s.paused)return [];
  return s.pending?pendingChoices(s,p,s.pending):[...playChoices(s,p),...bankActions(s,p)];
}
function judgeAct(s,actor,a){
  if(a.type==='start'){start(s,actor,a);return;}
  if(s.pending&&['resolve','void','acceptFirst'].includes(a.type))
    assert(a.pendingId===s.pending.id,'تغيّر الإجراء المعلّق. حدّث لوحة الحكم.');
  assert(findChoice(judgeChoices(s),a),'هذا الإجراء غير متاح للحكم.');
  if(a.type==='forceEnd')assert(a.turnId===s.turnId,'تغيّر الدور. حدّث لوحة الحكم.');
  if(a.type==='rematch'){rematch(s);return;}
  if(a.type==='undo'){restoreUndo(s,a);return;}
  if(a.type==='setFormat'){s.format=a.format;return;}
  if(a.type==='setParallel'){
    s.parallel=s.parallelPreference=a.pace!=='sequential';
    s.rallyInterval=a.pace==='six'?6:4;
    return;
  }
  if(a.type==='setSwapRule'){s.swapRule=a.rule;return;}
  if(a.type==='setDealRule'){s.dealRule=a.dealRule;return;}
  if(a.type==='setDeckProfile'){s.deckProfile=a.profile;return;}
  if(a.type==='setDistrictMode'){
    s.districtMode=a.districtMode;
    if(a.districtMode==='manual')s.districtDraft=randomUUID();
    else delete s.districtDraft;
    for(const p of s.players)p.districts=[];
    s.notice=a.districtMode==='manual'?'بدأ اختيار المناطق؛ حدد مناطقك ثم أكد.':a.districtMode==='random'?'المناطق ستوزع بالقرعة بالتساوي عند بدء المباراة.':'أعيد فتح الانتظار.';
    return;
  }
  if(a.type==='removePlayer'){s.players=s.players.filter(p=>p.id!==a.target);return;}
  if(a.type==='setMoveDuration'){
    s.moveDuration=a.seconds;
    return;
  }
  if(a.type==='reorder'){
    const index=s.players.findIndex(p=>p.id===a.target);
    s.players.splice(a.seat,0,s.players.splice(index,1)[0]);
    return;
  }
  if(a.type==='next'){cycle(s);return;}
  if(a.type==='pause'||a.type==='resume'){
    s.paused=a.type==='pause';
    if(s.paused)s.pausedAt=Date.now();
    else{
      if(Number.isFinite(s.turnAt)&&Number.isFinite(s.pausedAt))s.turnAt+=Date.now()-s.pausedAt;
      delete s.pausedAt;
    }
    s.notice=s.paused?'اللعب متوقف بقرار الحكم.':'استأنف الحكم اللعب.';
    return;
  }
  const p=player(s,a.target);
  if(a.type==='penalty'){
    p.penalty+=(s.cycle+p.violations)*100;
    p.violations++;
    s.notice='سجّل الحكم عقوبة على '+p.name;
  }
  if(a.type==='adjustPenalty'||a.type==='clearPenalty')p.penalty=a.type==='clearPenalty'?0:a.points;
  if(a.type==='expel'){
    exitCycle(s,p,'مطرود');
    if(s.pending){
      const t=s.pending, involves=[t.source,t.target,t.chooser,t.swap?.source,t.swap?.target,s.turn].includes(p.id);
      if(involves){
        if(t.kind==='allocate')for(const card of t.cards)discard(s,card);
        s.pending=null;s.notice='أُلغي الإجراء المتأثر بالطرد.';
      }else{
        if(t.due)t.due=t.due.filter(id=>id!==p.id);
        if(t.kind==='vote'){delete t.votes[p.id];if(s.players.filter(q=>!q.out).every(q=>Object.hasOwn(t.votes,q.id)))resolveConfidence(s,t);}
      }
    }
    if(p.id===s.turn||s.players.every(q=>q.out))advance(s);
  }
  if(a.type==='forceEnd')advance(s);
  if(a.type==='void'){s.pending=null;s.notice='ألغى الحكم الإجراء المعلّق.';}
  if(a.type==='resolve'){
    if(s.pending.kind==='response')resolveResponse(s,s.pending);
    else completeSwap(s,s.pending);
  }
  if(a.type==='acceptFirst')completeSwap(s,s.pending.swap);
}
function applyAction(s,actor,a){
  assert(a&&typeof a.type==='string');
  if(!isAuto(s)&&actor.id===s.judge.id){judgeAct(s,actor,a);return;}
  if(isHost(s,actor)&&(s.phase==='lobby'&&['start','reorder','setMoveDuration','setFormat','setSwapRule','setDealRule','setDeckProfile','setDistrictMode','setParallel','removePlayer'].includes(a.type)||
    s.phase==='intermission'&&a.type==='next'||s.phase==='finished'&&a.type==='rematch')){
    judgeAct(s,actor,a);
    return;
  }
  const p=player(s,actor.id);
  assert(p,'أنت خارج الغرفة.');
  if(s.phase==='lobby'){
    assert(a.type==='districts'&&findChoice(choices(s,actor),a),'تغيّرت المناطق المتاحة. راجع اختيارك وأكّد مرة ثانية.');
    assert(s.districtMode==='manual'?a.districts.length===districtLimit(s):a.districts.length<=(districtLimit(s)||8),s.districtMode==='manual'?'اختر '+districtLimit(s)+' مناطق بالضبط.':'اختر عددًا أقل من المناطق.');
    p.districts=a.districts;
    return;
  }
  assert(s.phase==='playing'&&!s.paused,'اللعب متوقف حاليًا.');
  if(s.pending){
    const concurrentAcceptance=a.type==='accept'&&s.pending.kind==='response'&&s.pending.swap&&
      a.offer===s.pending.swap.id&&a.pendingId===s.pending.swap.id;
    assert(s.pending.id&&(a.pendingId===s.pending.id||concurrentAcceptance),
      'تغيّر الإجراء المعلّق. حدّث الطاولة واختر ردك مجددًا.');
    const match=findChoice(pendingChoices(s,p,s.pending),a);
    assert(match&&(!match.offer||a.offer===match.offer)&&
      (!match.response||a.response===match.response&&a.side===match.side&&a.step===match.step),'هذا الرد غير متاح.');
    applyPending(s,p,s.pending,a);
    return;
  }
  assert(s.turn===p.id&&!p.out,'انتظر دورك.');
  if(['end','play','move','ownBurn'].includes(a.type))
    assert(s.turnId&&a.turnId===s.turnId,'تغيّر دورك. حدّث الطاولة واختر الحركة مجددًا.');
  if(a.type==='end'){advance(s);return;}
  assert(s.moves>0,'خلصت حركاتك.');
  if(a.type==='play'){use(s,p,a);return;}
  const match=findChoice(bankActions(s,p),a);
  assert(match);
  const card=take(region(p,match.region).cards,a.card);
  spend(s);
  if(a.type==='move')region(p,a.to).cards.push(card);
  else discard(s,card);
}
function captureTimer(s){
  return {turn:s.turn,turnAt:s.turnAt,pending:s.pending};
}
function settleAuto(s,now){
  while(s.pending){
    const t=s.pending;
    if(t.kind==='response'&&!s.players.some(p=>responseChoices(s,p,t).some(c=>c.type==='respond'))){
      resolveResponse(s,t,now);
      continue;
    }
    if(t.kind==='burnVotes'||t.kind==='pay'){
      const cards=eligibleVotes(player(s,t.target),t.kind==='burnVotes').map(({c})=>c);
      if(cards.reduce((sum,c)=>sum+amount(c),0)<t.minimum){
        applyPending(s,player(s,t.chooser),t,{cards:cards.map(c=>c.id)});
        continue;
      }
    }
    if(['steal','burnCard','allocate'].includes(t.kind)){
      const p=player(s,t.chooser);
      const field=pendingChoices(s,p,t)[0]?.fields[0];
      if(field?.options.length===1){
        applyPending(s,p,t,{[field.name]:field.options[0].value});
        continue;
      }
    }
    return;
  }
}
function updateTimers(s,before,now,newReply=false){
  if(s.phase==='intermission'){
    s.nextAt??=now+intermissionDuration;
    delete s.turnPausedAt;
    return;
  }
  if(s.phase!=='playing'){
    delete s.turnPausedAt;
    return;
  }
  settleAuto(s,now);
  if(s.phase!=='playing'){
    updateTimers(s,before,now);
    return;
  }
  if(s.pending){
    s.turnPausedAt??=now;
    if(s.pending!==before.pending||newReply||!Number.isFinite(s.pending.deadline))s.pending.deadline=now+pendingDuration(s,s.pending);
    return;
  }
  if(deckProfileOf(s)==='balanced'&&s.moves===0&&s.phase==='playing'){
    delete s.turnPausedAt;
    advance(s,now);
    if(s.phase!=='playing')updateTimers(s,before,now);
    return;
  }
  if(s.turnPausedAt!==undefined){
    if(s.turn===before.turn&&s.turnAt===before.turnAt)s.turnAt+=now-s.turnPausedAt;
    delete s.turnPausedAt;
  }
}
function act(s,actor,a){
  if(a?.type==='emote'){
    const p=player(s,actor.id);
    const now=Date.now();
    assert(canReact(s,p),'الإشارات غير متاحة الآن.');
    assert(reactions.has(a.reaction),'اختر إشارة من القائمة.');
    assert(now-(p.reactedAt??-Infinity)>=reactionCooldown,'انتظر لحظة قبل إرسال إشارة ثانية.');
    p.reactedAt=now;
    s.reaction={by:p.id,name:p.name,reaction:a.reaction,at:now};
    return;
  }
  assert(!s.correctionEpoch||a?.correctionEpoch===s.correctionEpoch,'حدّث الطاولة بعد تصحيح الحكم.');
  const humanJudge=!isAuto(s)&&actor.id===s.judge.id;
  assert(!humanJudge||!s.judgeEpoch||a?.judgeEpoch===s.judgeEpoch,'تغيّرت لوحة الحكم. حدّثها واختر الإجراء مجددًا.');
  const publicAction=publicContext(s,actor,a);
  if(!isAuto(s)){
    const saved=captureUndo(s,actor,a);
    applyAction(s,actor,a);
    if(humanJudge&&a.type!=='start')s.judgeEpoch=randomUUID();
    if(saved)s.undo=saved;
    const activityId=a.type==='start'?undefined:appendActivity(s,publicAction);
    if(saved)saved.activityId=activityId;
    return;
  }
  const before=captureTimer(s);
  const replyCount=before.pending?.played?.length;
  applyAction(s,actor,a);
  const now=Date.now();
  const committedMove=!before.pending&&before.turn===actor.id&&['play','ownBurn','move'].includes(a.type);
  if(committedMove&&s.phase==='playing'&&s.turn===before.turn)s.turnAt=now;
  const newReply=before.pending?.played?.length!==replyCount;
  updateTimers(s,before,now,newReply);
  if(a.type!=='start')appendActivity(s,publicAction,now);
}
function fallbackVotes(p,t){
  const cards=eligibleVotes(p,t.kind==='burnVotes').map(({r,c})=>({id:c.id,value:amount(c),cost:amount(c)*(r.cards.some(x=>(x.as||x.key)==='double')?2:1)}));
  if(cards.reduce((sum,c)=>sum+c.value,0)<t.minimum)return cards.map(c=>c.id);
  const best=new Map([[0,{ids:[],cost:0}]]);
  for(const card of cards){
    if(!card.value)continue;
    for(const [sum,prev] of [...best]){
      if(sum>=t.minimum)continue;
      const value=sum+card.value, item={ids:[...prev.ids,card.id],cost:prev.cost+card.cost},old=best.get(value);
      if(!old||item.cost<old.cost||item.cost===old.cost&&item.ids.length<old.ids.length)best.set(value,item);
    }
  }
  const valid=[...best.keys()].filter(n=>n>=t.minimum).sort((a,b)=>a-b);
  return best.get(valid[0])?.ids??cards.map(c=>c.id);
}
function closePending(s,t,now){
  if(t.kind==='rally'){revealRally(s,t,now);return;}
  if(t.kind==='response'){resolveResponse(s,t,now);return;}
  if(swapWindow(s,t)){completeSwap(s,t);return;}
  if(t.kind==='swap'||t.kind==='redirect'){
    s.pending=null;
    s.notice='انتهت مهلة البدل.';
    return;
  }
  if(t.kind==='vote'){
    s.notice='انتهت مهلة التصويت.';
    resolveConfidence(s,t,now);
    return;
  }
  const p=player(s,t.chooser);
  const action=pendingChoices(s,p,t)[0];
  const fields=Object.fromEntries(action.fields.map(f=>[f.name,f.multiple?fallbackVotes(player(s,t.target),t):f.options[0].value]));
  applyPending(s,p,t,{...action,...fields});
}
// Called only after this request was accepted against the same pre-write state as the first aid.
function burnSimultaneousAid(s,actor,a){
  const receipt=s.aidReceipt;
  const p=player(s,actor.id);
  const card=p&&actualCard(p,a);
  if(s.phase!=='playing'||s.correctionEpoch&&s.correctionEpoch!==a.correctionEpoch||
    !receipt||receipt.response!==a.response||receipt.pendingId!==a.pendingId||receipt.side!==a.side||receipt.step!==a.step||
    receipt.actor===actor.id||!(card?.key==='aid'||card?.key==='joker'&&a.as==='aid'))return false;
  const saved=captureUndo(s,actor,{type:'respond'});
  consumeResponse(s,p,a);
  if(saved)s.undo=saved;
  s.notice='احترق ازهلها الثاني لنفس الجهة.';
  const id=appendActivity(s,{type:'respond',actor:{id:actor.id,name:actor.name},
    card:definitions.aid[0]});
  if(saved)saved.activityId=id;
  return true;
}
function tick(s,now=Date.now()){
  if(!isAuto(s))return false;
  const before=captureTimer(s);
  const publicAction=publicContext(s,s.judge,{type:'timeout'});
  if(s.phase==='intermission'&&now>=s.nextAt)cycle(s,now);
  else if(s.phase==='playing'&&s.pending&&now>=s.pending.deadline)closePending(s,s.pending,now);
  else if(s.phase==='playing'&&!s.pending&&now-s.turnAt>=moveDuration(s)*1000)advance(s,now);
  else return false;
  updateTimers(s,before,now);
  appendActivity(s,publicAction,now);
  return true;
}
function canReact(s,p){
  return !!(p&&s.phase==='playing'&&!s.paused&&!p.out&&!p.mute);
}
// Older rooms can still contain unredacted notices and activity.
function publicText(text){
  if(typeof text!=='string')return text;
  if(/^تم تسجيل البدل · /.test(text))return 'تم تسجيل البدل. تظهر الحصيلة عند الفرز.';
  return text.replace(/[0-9٠-٩]+ أصوات/g,'كرت أصوات');
}
function publicActivity(s){
  return (s.activity??[]).slice(-20).map(event=>({
    id:event.id,cycle:event.cycle,at:event.at,kind:event.kind,text:publicText(event.text),
    actor:{id:event.actor.id,name:event.actor.name},...(event.card?{card:publicText(event.card)}:{}),...(event.target?{target:event.target}:{}),
    ...(event.corrected?{corrected:true}:{}),...(event.corrects?{corrects:event.corrects}:{})
  }));
}
function view(s,actor){
  const now=Date.now();
  const p=player(s,actor.id);
  const isJudge=!isAuto(s)&&actor.id===s.judge.id;
  const pending=s.pending;
  const timedMove=isAuto(s)&&s.phase==='playing'&&!pending&&Number.isFinite(s.turnAt);
  const revealed=isJudge||s.phase==='finished'||s.phase==='lobby';
  const ledger=isJudge||s.phase==='finished'||p?.secretUntil>now;
  const available=choices(s,actor);
  const person=id=>player(s,id)?.name;
  const attack=pending?.swap??pending;
  const actionName=pending?.key?definitions[pending.key]?.[0]:pending?.kind==='swap'||pending?.kind==='redirect'?'بدل':pending?.kind==='vote'?'طرح الثقة':undefined;
  const hand=p?.hand?.map(c=>{
    const card=cardInfo(c,s);
    if(available.some(a=>a.card===c.id))return card;
    let why='لا يوجد هدف صالح لهذه البطاقة حاليًا.';
    if(s.phase!=='playing')why='البطاقات متاحة عند بداية الدورة.';
    else if(s.paused)why='اللعب متوقف للمراجعة.';
    else if(p.out)why='أنت خارج الدورة الحالية.';
    else if(pending)why='انتظر حسم الإجراء أو استخدم ردًا متاحًا.';
    else if(s.turn!==p.id)why=responses.includes(card.key)?'بطاقة رد تُستخدم عند إجراء مؤهل.':'انتظر دورك.';
    else if(!s.moves)why='انتهت حركاتك؛ أنهِ دورك.';
    else if(responses.includes(card.key))why='بطاقة رد تُستخدم عند إجراء مؤهل.';
    else if(['count','adjourn','confidence'].includes(card.key)&&!middle(s))why='متاحة في الدورات الوسطى فقط.';
    else if(card.key==='extraDraw'&&!canDrawExtra(s))why=s.laps?'ما بقى كرتين بالاحتياطي.':'البنك فارغ.';
    else if(s.closing&&['count','adjourn'].includes(card.key))why='هاللفة الأخيرة بالفعل.';
    else if(card.key==='rest'&&s.laps&&s.lap===s.laps)why='ما بقى خصم مؤهل عنده دور بهاللفة.';
    else if(card.key==='vote')why='لا توجد خانة أصوات مفتوحة.';
    else if(card.key==='extraMove'&&!s.baseMoves)why='تحتاج إلى حركة أصلية متبقية.';
    return {...card,unavailableReason:why};
  })??[];
  return {
    serverNow:now,parallel:parallelMode(s),rallyInterval:parallelMode(s)?rallyInterval(s):undefined,...turnQueue(s,actor.id),
    ...(s.phase==='lobby'?roundPlan(s):{lap:s.lap,laps:s.laps,bonusCount:s.bonusCount,closing:s.closing}),
    secretUntil:p?.secretUntil>now?p.secretUntil:undefined,
    me:actor.id,judge:{id:s.judge.id,name:s.judge.name,role:s.judge.role,auto:s.judge.auto},
    mode:isAuto(s)?'auto':'human',host:s.host?{id:s.host.id,name:s.host.name}:undefined,isHost:isHost(s,actor),
    phase:s.phase,cycle:s.cycle,cycles:s.cycles,deckProfile:deckProfileOf(s),deckProfileLabel:deckProfiles[deckProfileOf(s)],dealRule:dealRuleOf(s),dealRuleLabel:dealRules[dealRuleOf(s)],districtMode:s.districtMode??'legacy',districtModeLabel:districtModes[s.districtMode]??'اختيارات وتوزيع تلقائي',districtLimit:districtLimit(s),districtReady:districtReady(s),
    districtCatalog:s.phase==='lobby'?districtCatalog(s):undefined,plannedBank:bankSize(s),
    format:formatOf(s),formatLabel:formats[formatOf(s)].label,swapRule:swapRuleOf(s),swapRuleLabel:swapRules[swapRuleOf(s)],plannedCycles:cycleCount(s),turn:s.turn,nextAt:s.nextAt,
    turnAt:s.turnAt,moves:s.moves,deckCount:s.deck?Math.max(0,s.deck.length-(s.bonusCount??0)):undefined,notice:publicText(s.notice),paused:!!s.paused,
    moveDeadline:timedMove?s.turnAt+moveDuration(s)*1000:undefined,moveDuration:isAuto(s)?moveDuration(s):undefined,
    canReact:canReact(s,p),reaction:s.phase==='playing'&&s.reaction?.at>now-reactionDuration?s.reaction:undefined,
    activity:publicActivity(s),
    previousMatch:s.phase==='lobby'&&s.previousMatch?{
      cycles:s.previousMatch.cycles,finishedAt:s.previousMatch.finishedAt,
      rows:s.previousMatch.rows.map(row=>({id:row.id,name:row.name,score:row.score}))
    }:undefined,
    pending:pending?{kind:pending.kind,label:swapWindow(s,pending)?'مهلة التدخل في البدل':pendingLabels[pending.kind],deadline:pending.deadline,
      ...(pending.kind==='rally'?{stage:pending.stage,eligible:rallySize(s,pending),submitted:Object.keys(pending.submitted).length,
        ...(pending.submitted[actor.id]?.card&&pending.submitted[actor.id].from==null?{reservedCard:pending.submitted[actor.id].card}:{}),
        mine:!pending.eligible.includes(actor.id)||Object.hasOwn(pending.submitted,actor.id),submittedByMe:Object.hasOwn(pending.submitted,actor.id)}:{}),
      ...(pending.kind==='swap'||pending.kind==='response'&&pending.swap?{accepted:attack.accepted!=null}:{}),
      ...(attack?.kind==='swap'?{swapSource:attack.source,swapTarget:attack.target,swapRegion:attack.region,swapAcceptedRegion:attack.accepted}:{}),
      actionName,source:person(pending.source??attack?.source),target:person(pending.target??attack?.target),
      chooser:person(pending.chooser??(pending.kind==='redirect'?pending.swap?.source:undefined)),lastTarget:person(pending.lastTarget),
      chain:pending.played?.map(c=>({name:person(c.actor),card:definitions[c.key]?.[0],side:person(c.side)}))??[],
      ...(pending.kind==='response'?{effective:pending.effective,reflected:!!pending.direction}:{}),
      ...(pending.kind==='vote'?{voteProgress:{
        cast:s.players.filter(q=>!q.out&&Object.hasOwn(pending.votes,q.id)).length,
        eligible:s.players.filter(q=>!q.out).length
      }}:{}),
      duration:pending.deadline===undefined?undefined:pendingDuration(s,pending)/1000}:null,
    players:s.players.map(q=>{
      const hidden=!revealed&&q.id!==actor.id;
      return {
        id:q.id,name:q.name,handCount:q.hand?.length||0,out:q.out||false,muted:q.mute||0,
        immunity:q.immunity||0,rest:q.rest||0,online:isOnline(s,q,now),
        ...(hidden?{scoreHidden:true}:{districtBonus:districtBonus(s,q),boardScore:q.regions?boardScore(q)+districtBonus(s,q):0}),
        lockedCount:q.regions?.filter(r=>r.locked).length??0,
        regions:q.regions?.map(r=>{
          const cards=votesIn(r);
          return {
            id:r.id,name:r.name,group:s.laps?groupOf(r.id):undefined,voteCount:cards.length,locked:r.locked,
            double:r.cards.some(c=>(c.as||c.key)==='double'),protected:protectedRegion(r),
            ...(hidden?{}:{votes:cards.map(amount),score:regionScore(r)})
          };
        })??q.districts?.map(id=>({id,name:districtName(id),group:balancedCards(s)?groupOf(id):undefined,voteCount:0,votes:[]}))??[]
      };
    }),
    hand,discard:(s.discard??[]).map(c=>!revealed&&amount(c)!==undefined?{key:'vote',name:'كرت أصوات مخفي'}:cardInfo(c,s)),
    results:(s.results??[]).map(({cycle,rows})=>({cycle,rows:revealed?rows:rows.filter(row=>row.id===p?.id)})),
    choices:available.map(action=>({
      ...action,...(pending?{pendingId:pending.id}:{}),
      ...(s.phase==='playing'&&s.turnId?{turnId:s.turnId}:{}),
      ...(isJudge&&s.judgeEpoch?{judgeEpoch:s.judgeEpoch}:{}),
      ...(s.correctionEpoch?{correctionEpoch:s.correctionEpoch}:{})
    })),inspection:p?.inspection?.until>now?p.inspection:undefined,
    ledger:ledger?rows(s,q=>s.phase==='playing'?q.total+q.points-q.penalty:q.total||0):undefined,
    entries:ledger?s.entries:undefined
  };
}
const exported={start,act,view,tick,burnSimultaneousAid,normalize,formats,swapRules,fillDistricts,bankSize};
if(typeof module==='object'&&module.exports)module.exports=exported;
else root.ElectionEngine=exported;
})(typeof window==='object'?window:globalThis);
