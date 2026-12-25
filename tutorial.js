(function(){
'use strict';
const E=window.ElectionEngine,$=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lessons=[
 {title:'اجمع الأصوات',hint:'العب كرت 80 صوت على أي منطقة لك. كل كرت أصوات يستهلك حركة واحدة.',instruction:'اختر كرت الأصوات ثم المنطقة.',type:'play',key:'vote',success:'جمعت 80 صوتًا. كل منطقة تحمل حتى 4 كروت أصوات.'},
 {title:'ضاعف منطقتك',hint:'منطقتك الأولى فيها 120 صوتًا. العب دبل الصناديق عليها لتضاعف الحصيلة.',instruction:'اختر الدبل ثم المنطقة التي فيها 120 صوت.',type:'play',key:'double',success:'رائع! أصبحت 120 × 2 = 240 صوتًا.'},
 {title:'اعقد بدلًا',hint:'لديك 120 صوتًا. أصوات بدر مخفية. في البدل المتوازن يسجّل كل طرف أصواته مع مكافأة نصف المنطقة الأصغر.',instruction:'اختر البدل، منطقتك ذات الـ120 ثم بدر.',type:'play',key:'swap',success:'مثال بعد الفرز لو كان عند بدر 80 صوتًا، تسجّل 160 ويسجّل بدر 120. المنطقتان مقفلتان، فلا تُحتسبان مرة أخرى.'},
 {title:'دافع عن نفسك',hint:'بدر لعب «احرق 100» عليك. عندك كرت «صعبة عليك» لإلغاء الهجوم قبل أن ينفّذ.',instruction:'اختر كرت الرد، ثم أكد إلغاء الهجوم.',type:'respond',key:'cancel',success:'ألغيت هجوم بدر. أصواتك بقيت كما هي.'},
 {title:'احرق بأقل خسارة',hint:'عليك حرق 100 صوت أو أكثر. لديك 120 و250 في منطقتين. اختر أقل مجموع يغطي المطلوب.',instruction:'حدد كرت 120 واترك 250، ثم أكد.',type:'burnVotes',success:'حافظت على 250 صوت! في حال كان المتاح أقل من المطلوب، يلزم حرق كل المتاح.'},
 {title:'اكسب مكافأة الدوائر',hint:'عندك 80 صوت بالدائرة الأولى و60 بالثانية. حط 60 في دائرة ثالثة عشان تكسب مكافأة 60 صوت فوق مجموعك.',instruction:'اختر الـ60 وحطها في المنطقة اللي مكتوب عليها د3.',type:'play',key:'vote',success:'صار مجموعك 260 صوت. جمعت 200 على ثلاث دوائر وكسبت 60 زيادة. حافظ على مناطقك مفتوحة إلى الفرز.'}
];
let step=0,s,me,badr,selected=null,values={},feedback=null;
function action(c,fields={}){const {label,description,fields:fs,...a}=c;return {...a,...fields};}
function init(){
 feedback=null;selected=null;values={};
 const players=[{id:'me',name:'أنت',districts:[0,1,2,3,4,5,6,7]},{id:'badr',name:'بدر',districts:[8,9,10,11,12,13,14,15]},{id:'faisal',name:'فيصل',districts:[16,17,18,19,20,21,22,23]}];
 s={players,phase:'lobby',mode:'auto',host:players[0],judge:{id:'auto',name:'الحكم'},format:'quick',swapRule:'balanced',deckProfile:'balanced',dealRule:'random'};
 E.normalize(s);E.start(s,players[0],{first:'me'});
 [me,badr]=s.players;for(const p of s.players){p.hand=[];for(const r of p.regions)r.cards=[];}
 const card=(key,id,value)=>({id,key,...(value!==undefined?{value}:{})});
 if(step===0)me.hand=[card('vote','vote',80)];
 if(step===1){me.hand=[card('double','double')];me.regions[0].cards=[card('vote','v120',120)];}
 if(step===2){me.hand=[card('swap','swap')];me.regions[0].cards=[card('vote','v120',120)];badr.regions[0].cards=[card('vote','v80',80)];}
 if(step===5){
   me.hand=[card('vote','finish',60)];
   me.regions[0].cards=[card('vote','first',80)];
   me.regions[1].cards=[card('vote','second',60)];
 }
 if(step===3||step===4){
   me.regions[0].cards=[card('vote','v120',120)];if(step===4)me.regions[1].cards=[card('vote','v250',250)];
   if(step===3)me.hand=[card('cancel','cancel')];badr.hand=[card('burn100','attack')];
   s.turn=badr.id;const attack=E.view(s,badr).choices.find(c=>c.card==='attack');
   E.act(s,badr,action(attack,{target:me.id}));
 }
 render();
}
function render(){
 const v=E.view(s,me),lesson=lessons[step];
 $('step-count').textContent=(step+1)+' / '+lessons.length;$('progress').value=step+(feedback?.ok?1:0);
 const p=v.players.find(p=>p.id===me.id),other=v.players.find(p=>p.id===badr.id);
 const regionList=player=>'<div><h3>'+esc(player.name)+' · '+(player.scoreHidden?'أصوات مخفية':player.boardScore+' صوت')+'</h3><div class="regions">'+player.regions.slice(0,3).map(r=>'<div class="region"><span>'+(step===5?'د'+r.group+' · ':'')+esc(r.name)+'</span><strong>'+(player.scoreHidden?'؟':r.score)+'</strong><small>'+(r.locked?'مقفلة':r.double?'دبل ×2':(r.voteCount+'/4'))+'</small></div>').join('')+'</div></div>';
 let choices=v.choices.filter(c=>c.type===lesson.type&&(!lesson.key||v.hand.find(h=>h.id===c.card)?.key===lesson.key));
 // Limit the tutorial vote/double region options to the three visible practice tiles.
 let controls='';
 if(!feedback){
   if(!selected)controls='<div class="actions"><p>'+esc(lesson.instruction)+'</p>'+choices.map((c,i)=>'<button class="card-select" type="button" data-choice="'+i+'">'+esc(c.label)+'</button>').join('')+'</div>';
   else{
     const field=selected.fields.find(f=>!Object.hasOwn(values,f.name)||f.multiple);
     const options=field?.name==='region'?field.options.filter(o=>p.regions.slice(0,3).some(r=>r.id===o.value)):field?.options??[];
     const multiple=field?.multiple, chosen=multiple?(values[field.name]??[]):[];
     controls='<div class="actions">'+(field?'<p>'+esc(field.label)+'</p><div class="choice-grid">'+options.map((o,i)=>'<button type="button" '+(multiple&&chosen.includes(o.value)?'class="selected" aria-pressed="true"':'')+' data-option="'+i+'">'+(step===5?'د'+p.regions.find(r=>r.id===o.value).group+' · ':'')+esc(o.label)+'</button>').join('')+'</div>':'')+
       (!field||multiple?'<button class="primary" type="button" data-confirm '+(multiple&&!chosen.length?'disabled':'')+'>تأكيد الحركة</button>':'')+'</div>';
   }
 }else controls='<div class="feedback'+(feedback.ok?'':' retry')+'"><strong>'+(feedback.ok?'أحسنت!':'حاول مرة ثانية')+'</strong>'+esc(feedback.text)+'</div><div class="actions">'+(feedback.ok?(step===lessons.length-1?'<a class="btn primary" href="/?practice=1">ابدأ مباراة تدريبية كاملة</a>':'<button class="primary" data-next type="button">الدرس التالي</button>'):'<button class="primary" data-retry type="button">أعد المحاولة</button>')+'</div>';
 $('lesson').innerHTML='<article class="lesson-card"><h2>'+lesson.title+'</h2><p>'+lesson.hint+'</p><div class="board">'+regionList(p)+(step>=2&&step<=4?regionList(other):'')+'</div>'+controls+'</article>';
 $('lesson').onclick=e=>{
   const c=e.target.closest('[data-choice]'),o=e.target.closest('[data-option]');
   if(c){selected=choices[Number(c.dataset.choice)];values={};render();return;}
   if(o&&selected){const f=selected.fields.find(f=>!Object.hasOwn(values,f.name)||f.multiple);const opts=f.name==='region'?f.options.filter(o=>p.regions.slice(0,3).some(r=>r.id===o.value)):f.options;const val=opts[Number(o.dataset.option)].value;
     if(f.multiple){const arr=values[f.name]??[];values[f.name]=arr.includes(val)?arr.filter(x=>x!==val):[...arr,val];}else values[f.name]=val;render();return;}
   if(e.target.closest('[data-confirm]')){commit();return;}
   if(e.target.closest('[data-next]')){step++;init();return;}
   if(e.target.closest('[data-retry]'))init();
 };
}
function commit(){
 const lesson=lessons[step];let ok=false;
 try{
  E.act(s,me,action(selected,values));
  if(step===0)ok=me.regions.some(r=>r.cards.some(c=>c.id==='vote'));
  if(step===1)ok=me.regions[0].cards.some(c=>c.key==='double');
  if(step===2){
   const c=E.view(s,badr).choices.find(c=>c.type==='accept');
   if(c)E.act(s,badr,action(c,{region:badr.regions[0].id}));
   ok=me.points===160&&badr.points===120;
  }
  if(step===3)ok=!s.pending&&me.regions[0].cards.some(c=>c.id==='v120');
  if(step===4)ok=me.regions[1].cards.some(c=>c.id==='v250')&&!me.regions[0].cards.some(c=>c.id==='v120');
  if(step===5)ok=E.view(s,me).players[0].districtBonus===60;
  feedback={ok,text:ok?lesson.success:'الخطوة صحيحة جزئيًا، لكن جرّب الهدف أو مقدار الأصوات المطلوب في الشرح.'};
 }catch(e){feedback={ok:false,text:e.message};}
 render();
}
$('restart').onclick=init;init();
})();
