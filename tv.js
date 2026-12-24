'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatter=new Intl.NumberFormat('ar-KW',{numberingSystem:'latn'});
const number=n=>formatter.format(n??0);
let code=null, state=null, signature='', offset=0,timer=null,busy=false;
function draw(s){
  const active=s.players.find(p=>p.id===s.turn);
  const heading=s.phase==='lobby'?'بانتظار المرشحين':s.phase==='finished'?'النتيجة النهائية':s.phase==='intermission'?'نتيجة الدورة '+number(s.cycle):'الدورة '+number(s.cycle)+' من '+number(s.cycles);
  const pending=s.pending;
  const detail=pending?[pending.actionName,pending.source&&pending.target?pending.source+' ← '+pending.target:pending.target||pending.source,pending.lastTarget?'الرد عند '+pending.lastTarget:pending.chooser?'القرار عند '+pending.chooser:''].filter(Boolean).join(' · '):s.paused?'اللعب متوقف مؤقتًا':s.notice;
  const rows=s.phase==='finished'?s.ledger:s.phase==='intermission'?s.results?.at(-1)?.rows:null;
  const results=rows?.length?'<div class="results">'+rows.map(r=>'<div class="result'+(r.score===rows[0].score?' winner':'')+'"><strong>'+esc(r.name)+'</strong><span>'+number(r.score)+' صوت</span></div>').join('')+'</div>':'';
  const players=s.players.map(p=>'<article class="player'+(p.id===s.turn?' active':'')+(p.out?' out':'')+'"><div class="player-head"><div><h3>'+esc(p.name)+'</h3><p class="small">'+number(p.handCount)+' كروت'+(p.id===s.turn?' · يلعب الآن':'')+(p.online===false?' · غير متصل':'')+(p.out?' · خارج الدورة':'')+(p.immunity?' · حصانة '+number(p.immunity):'')+'</p></div><span class="player-score">'+number(p.boardScore)+'</span></div><div class="regions">'+p.regions.map(r=>'<div class="region'+(r.locked?' locked':'')+'">'+esc(r.name)+'<strong>'+number(r.score)+'</strong><em>'+(r.locked?'مسجّلة':number(r.votes?.length)+'/4')+(r.double?' · ×2':'')+(r.protected?' · محمية':'')+'</em></div>').join('')+'</div></article>').join('');
  $('display').innerHTML='<div class="headerline"><div><h2>'+esc(heading)+'</h2><p class="small">الغرفة '+esc(code)+' · '+esc(s.formatLabel)+' · بدل '+esc(s.swapRuleLabel)+' · عدد المرشحين '+number(s.players.length)+(s.phase==='lobby'?'':' · البنك '+number(s.deckCount))+'</p></div><span class="clock" id="clock"></span></div><div class="event"><h3>'+esc(s.paused?'متوقف':pending?.label??(active?'الدور على '+active.name:heading))+'</h3><p>'+esc(detail)+'</p>'+(pending?.chain?.length?'<p>'+pending.chain.map(r=>esc(r.name)+' · '+esc(r.card)).join(' ← ')+'</p>':'')+'</div>'+results+(s.phase!=='finished'?'<div class="player-grid">'+players+'</div>':'')+'<div class="history">'+(s.activity??[]).slice(-4).reverse().map(a=>'<p>'+esc(a.text)+'</p>').join('')+'</div>';
  updateClock();
}
function updateClock(){if(!state||!$('clock'))return;const deadline=state.pending?.deadline??(state.phase==='intermission'?state.nextAt:state.moveDeadline);$('clock').textContent=state.paused?'متوقف':Number.isFinite(deadline)?number(Math.max(0,Math.ceil((deadline-Date.now()-offset)/1000)))+' ث':'';}
async function poll(){
  if(busy||!code)return;
  busy=true;
  try{
    const response=await fetch('/api/room',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({op:'spectate',code})});
    const result=await response.json();if(!response.ok)throw new Error(result.error);
    const {serverNow,...rest}=result.state;offset=serverNow-Date.now();state=result.state;
    if(JSON.stringify(rest)!==signature){signature=JSON.stringify(rest);draw(state);}
    $('entry').hidden=true;$('display').hidden=false;$('status').textContent='';
  }catch(error){$('status').textContent=error.message||'تعذر الاتصال بالطاولة';if(!state){$('entry').hidden=false;code=null;}}
  finally{busy=false;if(code)timer=setTimeout(poll,1800);}
}
$('entry').onsubmit=e=>{e.preventDefault();clearTimeout(timer);code=$('code').value.trim().toUpperCase();history.replaceState(null,'','?room='+encodeURIComponent(code));state=null;signature='';$('status').textContent='جاري الاتصال…';poll();};
const initial=new URL(location.href).searchParams.get('room');if(initial){$('code').value=initial.toUpperCase().slice(0,6);$('entry').requestSubmit();}
setInterval(updateClock,500);
