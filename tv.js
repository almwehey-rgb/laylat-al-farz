'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatter=new Intl.NumberFormat('ar-KW',{numberingSystem:'latn'});
const number=n=>formatter.format(n??0);
const nameTag=name=>'<bdi>'+esc(name)+'</bdi>';
let code=null,state=null,signature='',offset=0,timer=null,busy=false;
let page=0,followKey='',perPage=12;
const small=matchMedia('(max-width: 599px)');
const medium=matchMedia('(max-width: 999px), (max-height: 570px)');

// Generate the join QR on-device. It never contains a player's token or the TV URL.
let qrCode='',qrImage;
async function showQr(room){
  const target=$('join-qr');
  if(!target)return;
  try{
    if(qrCode!==room){
      const {qrcodegen}=await import('./qr-code.js');
      const url=new URL('/',location.origin);
      url.searchParams.set('room',room);
      const qr=qrcodegen.QrCode.encodeText(url.href,qrcodegen.QrCode.Ecc.MEDIUM);
      const canvas=document.createElement('canvas'),scale=10;
      canvas.width=canvas.height=(qr.size+8)*scale;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle='#000';
      for(let y=0;y<qr.size;y++)for(let x=0;x<qr.size;x++){
        if(qr.getModule(x,y))ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale);
      }
      qrImage=canvas.toDataURL();
      qrCode=room;
    }
    target.innerHTML='<img width="300" height="300" alt="رمز الانضمام للغرفة" src="'+qrImage+'"><p>امسح الرمز بكاميرا جوالك</p>';
  }catch{
    target.textContent='استخدم كود الغرفة للانضمام';
  }
}

function lobby(s,seats){
  const locked=s.districtMode==='manual';
  const ready=s.players.filter(p=>p.regions.length===s.districtLimit).length;
  const invite=locked?'<h3>اختيار المناطق</h3><strong>'+number(ready)+' من '+number(s.players.length)+'</strong><p>الدخول مقفل وقت الاختيار</p>':
    '<h3>انضم للغرفة</h3><div id="join-qr">جاري تجهيز الرمز…</div><strong dir="ltr">'+esc(code)+'</strong>';
  const names=seats.map((p,i)=>{
    const status=p.online===false?'غير متصل':locked?(p.regions.length===s.districtLimit?'جاهز':'يختار مناطقه'):'';
    return '<li><span class="seat">'+number(i+page*perPage+1)+'</span>'+nameTag(p.name)+(status?'<small>'+status+'</small>':'')+'</li>';
  }).join('');
  return '<div class="lobby"><aside>'+invite+'</aside><section><h2>المرشحون · '+number(s.players.length)+'</h2>'+
    '<p class="small">'+esc(s.formatLabel)+' · بدل '+esc(s.swapRuleLabel)+(s.laps?' · '+number(s.laps)+' لفات بالدورة':'')+(s.districtLimit?' · لكل مرشح '+number(s.districtLimit)+' مناطق':' · نحتاج 3 مرشحين على الأقل')+'</p>'+
    (names?'<ol class="names">'+names+'</ol>':'<p>بانتظار أول مرشح</p>')+'</section></div>';
}

function eventBar(s,active,next){
  const p=s.pending;
  if(p?.kind==='rally'){
    return '<section class="event" aria-label="لعب جماعي"><div class="current"><small>اللفة '+number(s.lap)+' من '+number(s.laps)+'</small><h3>الكل يلعب</h3></div>'+
      '<div class="decision"><h2>جاهز '+number(p.submitted)+' من '+number(p.eligible)+'</h2><p>الاختيار '+number(p.stage)+' من '+number(s.rallyInterval===4?3:2)+' · اختاروا من الجوال</p></div>'+
      '<strong id="clock" class="clock"></strong><div class="upcoming"><small>أول دور بعدها</small><h3>'+nameTag(next?.name??'الفرز')+'</h3></div></section>';
  }
  const objection=p?.kind==='swap'&&p.accepted;
  const closing=s.closing==='adjourn'?'رفع الجلسة بعد هاللفة · المسجّل فقط':s.closing==='count'?'الفرز بعد هاللفة':'';
  const label=s.paused?'اللعب متوقّف':objection?'فرصة اعتراض على البدل':p?.label||closing||('الدورة '+number(s.cycle)+' من '+number(s.cycles)+(s.laps?' · اللفة '+number(s.lap)+' من '+number(s.laps):''));
  const detail=p?[p.actionName,p.source&&p.target?p.source+' ← '+p.target:p.target||p.source,
    p.lastTarget?'الرد عند '+p.lastTarget:p.chooser?'القرار عند '+p.chooser:'',
    p.voteProgress?'صوّت '+number(p.voteProgress.cast)+' من '+number(p.voteProgress.eligible):''].filter(Boolean).join(' · '):
    'الحركات '+number(s.moves)+(s.untilRally?' · لعب جماعي '+(s.untilRally===1?'بعد هالدور':s.untilRally===2?'بعد دورين':'بعد '+number(s.untilRally)+' أدوار'):' · البنك '+number(s.deckCount)+(s.bonusCount!=null?' · الإضافي '+number(s.bonusCount):''));
  return '<section class="event" aria-label="ترتيب الدور"><div class="current"><small>الدور على</small><h3>'+nameTag(active?.name)+'</h3></div>'+
    '<div class="decision"><h2>'+esc(label)+'</h2><p>'+esc(detail)+'</p></div>'+
    '<strong id="clock" class="clock"></strong><div class="upcoming"><small>'+(next?'بعده':'ختام الدورة')+'</small><h3>'+(s.untilRally===1?'الكل يلعب':next?nameTag(next.name):'الفرز')+'</h3></div></section>';
}

function occupiedSlots(r){
  const count=r.voteCount??r.votes?.length;
  if(!Number.isInteger(count)||count<0||count>4)return '';
  const label=number(count)+' من 4 خانات مشغولة';
  return '<span class="slots" role="img" aria-label="'+label+'" title="'+label+'">'+
    '<i class="filled"></i>'.repeat(count)+'<i></i>'.repeat(4-count)+'</span>';
}

function playerCard(s,p,index){
  const active=p.id===s.turn, next=p.id===s.nextTurn&&s.untilRally!==1;
  const info=[active?'يلعب الآن':next?'التالي':'',p.online===false?'غير متصل':'',p.out?'خارج الدورة':'',
    p.immunity?'حصانة '+number(p.immunity):'',p.rest?(s.laps?'حركة وحدة':'استريح'):''].filter(Boolean).join(' · ');
  const regions=p.regions.map(r=>{
    const meta=[r.group?'د'+number(r.group):'',r.locked?'مسجّلة':'',r.double?'×2':'',r.protected?'محمية':''].filter(Boolean);
    return '<div class="region'+(r.locked?' locked':'')+'"><div title="'+esc(r.name)+'">'+esc(r.name)+'</div>'+
      occupiedSlots(r)+'<small>'+meta.join(' · ')+'</small></div>';
  }).join('');
  return '<article class="player'+(active?' active':'')+(next?' next':'')+(p.out?' out':'')+'"><div class="player-head">'+
    '<span class="seat">'+number(index+1)+'</span><h3>'+nameTag(p.name)+'</h3><span class="hand-count">'+number(p.handCount)+' كروت</span></div>'+
    '<p class="small">'+info+'</p><div class="regions">'+regions+'</div></article>';
}

// A TV may still be connected to a room with older activity messages.
function publicEvent(a){
  if(a.kind==='swap'||/^تم تسجيل البدل/.test(a.text))return 'تم تسجيل البدل.';
  if(/[0-9٠-٩]+\s*(?:أصوات|صوت)/.test(a.text))return (a.actor?.name||'مرشح')+' لعب كرت أصوات.';
  return a.text;
}

function pageControls(pages,activePage){
  if(pages<2)return '';
  return '<nav aria-label="صفحات الطاولة"><button data-page="prev" aria-label="الصفحة السابقة">→</button><span>'+number(page+1)+' / '+number(pages)+'</span>'+
    '<button data-page="next" aria-label="الصفحة التالية">←</button>'+(activePage>=0&&activePage!==page?'<button data-page="active">صاحب الدور</button>':'')+'</nav>';
}

function draw(s,requested){
  const playing=s.phase==='playing',waiting=s.phase==='lobby',finished=s.phase==='finished';
  const rows=finished?s.ledger??[]:null;
  const all=s.phase==='intermission'?[]:rows||s.players;
  const activeIndex=playing?s.players.findIndex(p=>p.id===s.turn):-1;
  // Keep seat order fixed. For very large groups only switch pages when the turn changes.
  perPage=small.matches?(playing?3:8):medium.matches?(playing?6:12):12;
  const pages=Math.max(1,Math.ceil(all.length/perPage));
  const activePage=Math.floor(activeIndex/perPage);
  const key=[s.phase,s.cycle,s.turn,perPage].join('|');
  if(requested!=null)page=requested==='active'?activePage:(page+(requested==='next'?1:-1)+pages)%pages;
  else if(key!==followKey)page=Math.max(0,activePage);
  else if(waiting&&all.length>Number($('display').dataset.count||0))page=pages-1;
  page=Math.max(0,Math.min(page,pages-1));
  followKey=key;
  const start=page*perPage, shown=all.slice(start,start+perPage);
  const controls=pageControls(pages,activePage);
  const oldControl=document.activeElement?.dataset?.page;
  let html='';
  if(waiting)html=lobby(s,shown);
  else if(s.phase==='intermission'){
    const next=s.paused?'اللعب متوقّف':s.mode==='human'?'بانتظار الحكم لبدء الدورة التالية':'الدورة التالية';
    html='<section class="break"><small>الدورة '+number(s.cycle)+' من '+number(s.cycles)+'</small>'+
      '<h2>اكتمل الفرز</h2><p>كل مرشّح يشوف نتيجته على جواله. نعلن الترتيب بعد آخر دورة.</p>'+
      '<div>'+next+' <strong id="clock" class="clock"></strong></div></section>';
  }else if(finished){
    html='<div class="summary"><h2>النتيجة النهائية</h2></div><div class="results">'+
      shown.map(r=>'<div class="result'+(r.score===rows[0].score?' winner':'')+'">'+nameTag(r.name)+'<strong>'+number(r.score)+' صوت</strong></div>').join('')+'</div>';
  }else if(playing){
    const next=s.players.find(p=>p.id===s.nextTurn);
    const chain=s.pending?.chain?.map(r=>r.name+' · '+r.card).join(' ← ');
    const events=s.activity?.slice(-4).reverse().map(publicEvent)??[];
    const history=chain||events[0];
    const recent=events.map(text=>'<li>'+esc(text)+'</li>').join('');
    const wasOpen=$('recent')?.open;
    html=eventBar(s,s.players[activeIndex],next)+'<div class="player-grid">'+shown.map((p,i)=>playerCard(s,p,start+i)).join('')+'</div>'+
      '<footer><span>الأصوات سرّية · الشرطات الملوّنة خانات مشغولة'+(s.laps?' · د = الدائرة':'')+'</span><bdi>'+esc(history)+'</bdi></footer>'+
      (recent?'<details id="recent"'+(wasOpen?' open':'')+'><summary>آخر الحركات</summary><ol>'+recent+'</ol></details>':'');
  }
  $('display').dataset.count=all.length;
  $('display').innerHTML=html;
  $('pages').innerHTML=controls;
  if(oldControl)$('pages').querySelector('[data-page="'+oldControl+'"]')?.focus({preventScroll:true});
  $('room-tag').textContent=waiting?'':code+' · '+number(s.players.length)+' مرشح';
  if(waiting&&s.districtMode!=='manual')showQr(code);
  updateClock();
}

function updateClock(){
  const clock=$('clock');
  if(!state||!clock)return;
  const deadline=state.pending?.deadline??(state.phase==='intermission'?state.nextAt:state.moveDeadline);
  const remaining=Math.max(0,Math.ceil((deadline-Date.now()-offset)/1000));
  const timed=Number.isFinite(deadline)&&!state.paused;
  clock.textContent=timed?number(remaining)+' ث':'';
  clock.classList.toggle('urgent',timed&&remaining<=5);
}

async function poll(){
  if(busy||!code)return;
  busy=true;
  try{
    const response=await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({op:'spectate',code})});
    const result=await response.json();if(!response.ok)throw new Error(result.error);
    const {serverNow,...rest}=result.state;offset=serverNow-Date.now();state=result.state;
    const data=JSON.stringify(rest);
    if(data!==signature){draw(state);signature=data;}
    $('entry').hidden=true;$('display').hidden=false;$('status').textContent='';
  }catch(error){$('status').textContent=error.message||'تعذر الاتصال بالطاولة';if(!state){$('entry').hidden=false;code=null;}}
  finally{busy=false;if(code)timer=setTimeout(poll,state?.pending?.accepted?750:1800);}
}
$('pages').onclick=e=>{if(state&&e.target.dataset.page)draw(state,e.target.dataset.page);};
for(const query of [small,medium])query.addEventListener('change',()=>{if(state)draw(state);});
$('entry').onsubmit=e=>{e.preventDefault();if(busy)return;clearTimeout(timer);code=$('code').value.trim().toUpperCase();history.replaceState(null,'','?room='+encodeURIComponent(code));state=null;signature='';followKey='';$('status').textContent='جاري الاتصال…';poll();};
const initial=new URL(location.href).searchParams.get('room');if(initial){$('code').value=initial.toUpperCase().slice(0,6);$('entry').requestSubmit();}
setInterval(updateClock,500);
