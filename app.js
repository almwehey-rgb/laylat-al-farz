'use strict';

const byId = id => document.getElementById(id);
const compactViewport=window.matchMedia('(max-width: 739px)');
const number = new Intl.NumberFormat('ar-KW', { numberingSystem: 'latn' });
const digits = value => number.format(value);
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
let draftSelection=null, draftContext='', focusedBoard=null, handFilter='all', dockObserver=null;
const practiceMode = new URLSearchParams(location.search).get('practice')==='1';
const quickDemo=practiceMode&&new URLSearchParams(location.search).get('demo')==='12';
const key = practiceMode?'laylat-practice-session-v2':'laylat-room-v1';
const symbols = {
  double: '×2', shield: '◇', protect: '◇', immunity: '◈', block: '⊘', cancel: '⊘',
  reverse: '↶', swap: '⇄', exchange: '⇄', joker: '♛', extraDraw: '+2', extraMove: '+1',
  burn100: '✹', burn200: '✹', burn300: '✹',
};
const iconPaths = {
  privacy:'<rect x="10" y="20" width="28" height="22" rx="5"/><path d="M15 20v-5a9 9 0 0 1 18 0v5M24 29v5"/>',
  vote:'<path d="m16 7 14 7-6 12-14-7zM18 14l3 4 6-5M8 29h32v12H8zM13 29l4-6m18 6-4-6M20 34h8"/>',
  rest:'<path d="M15 10v14m18-14v14M12 24h24v9H12zm3 9v8m18-8v8M15 15h18"/>',
  swap:'<path d="M9 16h28l-7-7M39 32H11l7 7M37 16l-7 7M11 32l7-7"/>',
  exchange:'<rect x="10" y="12" width="18" height="25" rx="3"/><path d="M20 8h15a3 3 0 0 1 3 3v21M15 24h8m-4-4 4 4-4 4"/>',
  inspect:'<path d="M5 24s7-12 19-12 19 12 19 12-7 12-19 12S5 24 5 24Z"/><circle cx="24" cy="24" r="6"/>',
  mute:'<path d="M19 16V9a5 5 0 0 1 10 0v13M16 28a11 11 0 0 0 19-8v-3M24 32v8m-7 0h14M8 8l32 32"/>',
  steal:'<path d="M11 9h21v27H11zM16 15h11M16 21h7M25 40h15V25m-6 6 6-6 6 6"/>',
  burn:'<path d="M25 5c3 11 11 11 11 23a12 12 0 0 1-24 0c0-6 3-10 6-14 0 7 2 8 4 9 4-5 5-10 3-18Z"/><path d="M23 27c-7 7-5 12 1 12s8-6-1-12Z"/>',
  strip:'<path d="m24 5 15 6v12c0 10-15 19-15 19S9 33 9 23V11Z M16 24h16"/>',
  confidence:'<circle cx="17" cy="13" r="5"/><circle cx="34" cy="17" r="4"/><path d="M6 31v-4a11 11 0 0 1 20-6M32 25h9v16H23V25h9Zm-5 8 4 4 6-7"/>',
  restrict:'<rect x="11" y="20" width="26" height="21" rx="4"/><path d="M17 20v-7a7 7 0 0 1 14 0v7M24 28v5"/>',
  fee:'<circle cx="24" cy="24" r="16"/><path d="M24 13v22M30 17H21a4 4 0 0 0 0 8h6a4 4 0 0 1 0 8h-9"/>',
  breakSwap:'<path d="m17 8-7 7a8 8 0 0 0 11 11l4-4M31 40l7-7a8 8 0 0 0-11-11l-4 4M26 6l-3 7m17 9-7 1M8 26l7-1m7 17 3-7"/>',
  redirectSwap:'<path d="M8 39v-7a12 12 0 0 1 12-12h19M30 11l9 9-9 9M8 8v5a9 9 0 0 0 9 9"/>',
  cancel:'<path d="m24 5 15 6v12c0 10-15 19-15 19S9 33 9 23V11Z M18 18l12 12m0-12L18 30"/>',
  aid:'<path d="m9 15 15-8 15 8v18l-15 8-15-8ZM24 16v16m-8-8h16"/>',
  reverse:'<path d="M35 40V20a11 11 0 0 0-22 0v5M5 17l8 8 8-8"/>',
  immunity:'<path d="m24 5 15 6v12c0 10-15 19-15 19S9 33 9 23V11Z M17 23l5 5 10-11"/>',
  double:'<path d="m9 16 10 16M19 16 9 32M27 18c0-6 12-6 12 1 0 5-12 7-12 13h13"/>',
  protect:'<path d="m24 5 17 19-17 19L7 24Z"/><rect x="18" y="21" width="12" height="11" rx="2"/><path d="M20 21v-3a4 4 0 0 1 8 0v3"/>',
  secret:'<path d="M5 24s7-12 19-12 19 12 19 12-7 12-19 12S5 24 5 24Z"/><circle cx="24" cy="21" r="4"/><path d="m22 25-1 6h6l-1-6"/>',
  resign:'<path d="M26 6H10v36h16M18 24h23m-7-7 7 7-7 7"/>',
  extraDraw:'<rect x="8" y="12" width="22" height="30" rx="3"/><path d="M16 6h18a4 4 0 0 1 4 4v23M14 26h10m-5-5v10"/>',
  extraMove:'<circle cx="24" cy="26" r="15"/><path d="M24 18v8l6 4M19 5h10M24 5v6m12-1 4 4"/>',
  recover:'<rect x="14" y="17" width="24" height="26" rx="3"/><path d="M33 13a13 13 0 0 0-24 8M3 14l6 7 7-6M21 29h10m-5-5v10"/>',
  count:'<path d="m17 5 16 8-7 14-16-8ZM19 14l3 4 6-4M8 29h32v13H8zM18 34h12"/>',
  adjourn:'<path d="m16 6 17 17-8 8L8 14ZM25 31l14 14M8 40h18v5H8zM11 9l8-8m11 19 8-8"/>',
  joker:'<path d="M8 37c10-4 14-14 16-28 6 8 11 11 17 12l-8 18c-5-4-9-6-15-6M13 38c7-6 11-14 14-24M18 40c5-6 9-13 11-21M24 42c3-7 6-12 8-18"/>',
  clap:'<path d="M16 25V12m5 11V8m5 15V10m5 16V14M12 25l-3-6c-2-4-6-2-4 2l7 16c3 6 18 6 22-1l8-14c2-4-2-6-4-3l-7 10M33 7l3-4m3 9 5-2"/>',
  wow:'<path d="m24 4 5 13 14-1-10 10 4 14-13-7-13 7 4-14L5 16l14 1Z"/><path d="M24 17v8m0 5h.01"/>',
  gg:'<path d="m4 17 9-8 10 5 9-4 12 9-9 17-9 6-12-8ZM13 17l10 9c4 3 6 0 4-3l-5-5 5-2M14 34l5-6m3 12 4-5m5 3 3-6"/>',
  thinking:'<path d="M9 12h30v22H21l-9 8v-8H9ZM17 22h.01M24 22h.01M31 22h.01"/>',
  sound:'<path d="M9 19h8l12-9v28l-12-9H9ZM35 17a11 11 0 0 1 0 14m5-20a19 19 0 0 1 0 26"/>',
  soundOff:'<path d="M9 19h8l12-9v28l-12-9H9ZM35 19l10 10m0-10L35 29"/>',
};
function iconSvg(key, className = '') {
  const body = iconPaths[key] ?? iconPaths.vote;
  return '<svg class="line-icon ' + className + '" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
}
const cardFamily = key => ['cancel','aid','reverse','breakSwap','redirectSwap'].includes(key) ? 'reply' :
  ['immunity','double','protect','secret','resign','extraDraw','extraMove','recover'].includes(key) ? 'self' :
  ['count','adjourn'].includes(key) ? 'final' : key === 'joker' ? 'joker' : key === 'vote' ? 'vote' : 'attack';
const familyLabels = {vote:'أصوات',reply:'بطاقة رد',self:'بطاقة ذاتية',final:'بطاقة نهاية',joker:'البشت',attack:'بطاقة أمر'};
const emotes = {
  clap: { icon: '👏', label: 'تصفيق' },
  wow: { icon: '😮', label: 'مفاجأة' },
  gg: { icon: '🤝', label: 'لعب جميل' },
  thinking: { icon: '🤔', label: 'تفكير' },
};
const reactionLifetime = 5000;

let session = null;
let state = null;
let chosen = null;
let chosenRequestId = null;
let cardChoices = [];
let selectedCard = null;
let directChoice = null;
let directValues = {};
// A draft lives only in this tab. It never becomes a request on its own.
let turnPlan = null;
let stateSignature = '';
let choices = [];
let locked = false;
let needsReconcile = false;
let pollTimer;
let serverOffset = 0;
const serverTime = () => Date.now() + serverOffset;
let momentTimer;
let lastMoment = '';
const ambience = () => globalThis.ElectionAmbience;

function updateSoundControl() {
  const button = byId('sound-toggle');
  if (!button) return;
  const sound = ambience()?.status();
  const active = Boolean(sound?.enabled && sound?.ready);
  const label = active ? 'إيقاف مؤثرات الصوت' : 'تشغيل مؤثرات الصوت';
  button.innerHTML = iconSvg(active ? 'sound' : 'soundOff');
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(active));
  button.title = sound?.supported === false ? 'مؤثرات الصوت غير متوفرة في هذا المتصفح' : label;
  button.disabled = sound?.supported === false;
}
function decisionKey(view) {
  if (!view || view.phase !== 'playing' || view.paused || view.me === view.judge?.id) return '';
  if (!view.pending) {
    if (view.turn !== view.me) return '';
    return 'move:' + view.cycle + ':' + (view.choices?.find(c => c.turnId)?.turnId ?? view.lap);
  }
  const decision = view.choices?.find(c => !['emote','pass'].includes(c.type));
  if (!decision) return '';
  const p = view.pending;
  return ['reply',decision.pendingId,p.kind,p.chain?.length,p.accepted,p.deadline].join(':');
}
function showTableMoment(previous, next, prompt) {
  if (!previous || document.hidden) return;
  let title = '', detail = '', emblem = 'vote', key = '';
  const latest = next.activity?.at(-1);
  const fresh = latest && latest.id !== previous.activity?.at(-1)?.id;
  if (prompt) {
    title = isRally(next) ? 'الكل يلعب الحين' : !next.pending ? 'دورك الآن' : objectionWindow() ? 'فرصتك للتدخّل' :
      ['swap','response'].includes(next.pending.kind) ? 'تقدر ترد الحين' : 'القرار عندك';
    detail = isRally(next) ? (next.choices.some(c=>c.type==='rallyMove')?'تقدر تنقل صوتًا بين مناطقك.':'اختار كرت ومنطقتك') : next.pending?.actionName || next.pending?.label ||
      (directChoice ? 'راجع خطتك وأكّد أو غيّرها' : 'اختر كرتك');
    emblem = next.pending ? 'aid' : 'extraDraw';
    key = prompt;
  } else if (next.phase === 'finished' && previous.phase !== 'finished') {
    title = 'الصناديق قالت كلمتها'; detail = 'اكتمل الفرز. شوف النتيجة النهائية'; emblem = 'count'; key = 'final:' + next.cycle;
  } else if (next.phase === 'intermission' && previous.phase !== 'intermission') {
    title = 'حانت لحظة الفرز'; detail = 'اكتملت الدورة ' + digits(next.cycle); emblem = 'count'; key = 'count:' + next.cycle;
  } else if (next.pending && next.pending.kind==='response' && next.pending.actionName && next.pending.source && next.pending.target && (!previous.pending||previous.pending.source!==next.pending.source||previous.pending.actionName!==next.pending.actionName)) {
    title = next.pending.actionName; detail = next.pending.source+' يستهدف '+next.pending.target; emblem = 'burn'; key = 'attack:'+next.cycle+':'+latest?.id;
  } else if (fresh && latest.kind === 'swap') {
    title = 'تمّ البدل'; detail = latest.text; emblem = 'swap'; key = 'event:' + latest.id;
  } else if (fresh && ['respond', 'response'].includes(latest.kind)) {
    title = 'ردّ على الطاولة'; detail = latest.text; emblem = 'aid'; key = 'event:' + latest.id;
  }
  const panel = byId('table-moment');
  if (!panel) return;
  if (panel.classList.contains('decision-alert') && !prompt) {
    if (lastMoment === decisionKey(next)) return;
    panel.hidden = true;
  }
  if (!title || (!prompt && key === lastMoment)) return;
  lastMoment = key;
  clearTimeout(momentTimer);
  panel.classList.toggle('decision-alert', Boolean(prompt));
  panel.innerHTML = '<span class="moment-emblem">' + iconSvg(emblem) + '</span><div><strong>' + escape(title) + '</strong><p>' + escape(detail) + '</p></div>' +
    '<span class="moment-sparks" aria-hidden="true">' + Array.from({length:12},(_,i)=>'<i style="--spark:' + i + '"></i>').join('') + '</span>';
  panel.hidden = false;
  momentTimer = setTimeout(() => { panel.hidden = true; }, 2100);
}

function storageRead(store) {
  if(quickDemo)return null;
  try {
    const candidate = JSON.parse(store.getItem(key));
    return typeof candidate?.code === 'string' && typeof candidate?.token === 'string' ? candidate : null;
  } catch {
    return null;
  }
}
function persist(store, value) {
  if(quickDemo)return;
  try {
    if (value) store.setItem(key, JSON.stringify(value));
    else store.removeItem(key);
  } catch {
    // The in-memory seat remains usable when browser storage is disabled.
  }
}
let statusTimer;
function status(message = '', tone = '') {
  const connection = byId('connection');
  connection.textContent = message;
  connection.className = 'connection ' + tone;
  connection.hidden = !message;
  clearTimeout(statusTimer);
  connection.dataset.notice = ['تم الاتصال بالغرفة.','تمت استعادة مقعدك.'].includes(message) ? 'routine' : '';
  if(tone==='ok'&&document.body.classList.contains('compact-play')&&connection.dataset.notice!=='routine')statusTimer=setTimeout(()=>{if(connection.textContent===message)connection.hidden=true},3500);
}
function busy(value) {
  locked = value;
  document.body.setAttribute('aria-busy', String(value));
}
function actionRequestId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues !== 'function') {
    throw new Error('تعذّر تجهيز تأكيد آمن للحركة. جرّب متصفحًا حديثًا.');
  }
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
async function reconcileUnknownAction(credentials) {
  needsReconcile = true;
  if (byId('action-dialog').open) byId('action-dialog').close();
  status('تعذّر تأكيد وصول النتيجة. جاري تحديث الطاولة…');
  try {
    const payload = await request('get', credentials);
    if (session !== credentials) return;
    applyState(payload);
    needsReconcile = false;
    delete byId('connection').dataset.network;
    status('تم تحديث الطاولة. راجع الحالة قبل الحركة التالية.', 'ok');
  } catch {
    if (session !== credentials) return;
    byId('connection').dataset.network = '1';
    status('تعذّر تحديث الطاولة. جاري إعادة الاتصال قبل الحركة التالية.', 'error');
  }
}
async function request(op, input) {
  if(practiceMode)return window.ElectionPractice.request(op,input);
  const response = await fetch('/api/room', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ op, ...input }),
  });
  const payload = await response.json();
  if (!response.ok || payload.error) {
    const error = new Error(payload.error || 'تعذّر الاتصال بالغرفة.');
    error.status = response.status;
    throw error;
  }
  return payload;
}
function showEntry() {
  clearTimeout(momentTimer);
  turnPlan = null;
  lastMoment = '';
  const moment = byId('table-moment');
  if (moment) moment.hidden = true;
  if (byId('pocket-clock')) byId('pocket-clock').hidden = true;
  ambience()?.reset();
  document.body.setAttribute('data-phase', 'welcome');
  document.body.classList.remove('compact-play');
  if(byId('extras-dialog')?.open)byId('extras-dialog').close();
  if(byId('table-info')?.open)byId('table-info').close();
  byId('info-content').replaceChildren();
  byId('extras-content').replaceChildren();
  clearTimeout(pollTimer);
  session = null;
  state = null;
  stateSignature = '';
  chosen = null;
  chosenRequestId = null;
  needsReconcile = false;
  cardChoices = [];
  selectedCard = null;
  directChoice=null;directValues={};draftSelection=null;draftContext='';focusedBoard=null;handFilter='all';
  if (byId('action-dialog').open) byId('action-dialog').close();
  persist(sessionStorage, null);
  byId('room').hidden = true;
  byId('home').hidden = true;
  byId('welcome').hidden = false;
  byId('room').replaceChildren();
  const saved = storageRead(localStorage);
  const resume = byId('resume');
  resume.hidden = !saved;
  if (saved) {
    resume.innerHTML = '<button type="button" class="utility">ارجع لغرفتك <bdi>' + escape(saved.code) + '</bdi></button>';
    resume.firstElementChild.onclick = () => reconnect(saved);
  }
}
function enter(credentials, payload) {
  session = credentials;
  needsReconcile = false;
  persist(sessionStorage, credentials);
  persist(localStorage, credentials);
  byId('welcome').hidden = true;
  byId('home').hidden = false;
  byId('room').hidden = false;
  applyState(payload);
  const url = new URL(location.href);
  if (url.searchParams.has('room')) {
    url.searchParams.delete('room');
    history.replaceState(null, '', url);
  }
  schedulePoll();
}
async function reconnect(credentials) {
  if (locked) return;
  busy(true);
  status('جاري استعادة مقعدك…');
  try {
    const payload = await request('get', credentials);
    enter(credentials, payload);
    status('تمت استعادة مقعدك.', 'ok');
  } catch (error) {
    if (error.status === 401 || error.status === 403 || error.status === 404) {
      if (storageRead(localStorage)?.token === credentials.token) persist(localStorage, null);
      showEntry();
    }
    status(error.status ? error.message : 'تعذّر الاتصال. جرّب استعادة المقعد مرة ثانية.', 'error');
  } finally {
    busy(false);
  }
}
function schedulePoll() {
  clearTimeout(pollTimer);
  const urgent = state?.mode==='auto' && ['swap','response','rally'].includes(state.pending?.kind);
  if (session) pollTimer = setTimeout(poll, document.hidden ? 6000 : urgent ? 500 : practiceMode ? 650 : 1500);
}
async function poll() {
  const credentials = session;
  if (!credentials) return;
  if (locked) return schedulePoll();
  const signature = stateSignature;
  try {
    const payload = await request('get', credentials);
    if (session !== credentials || locked || signature !== stateSignature) return;
    const recovered = needsReconcile;
    applyState(payload);
    needsReconcile = false;
    if (recovered || (byId('connection').classList.contains('error') && byId('connection').dataset.network)) {
      status(recovered ? 'تم تحديث الطاولة. تقدر تكمل اللعب.' : 'تم الاتصال بالغرفة.', 'ok');
      delete byId('connection').dataset.network;
    }
  } catch (error) {
    if (session !== credentials) return;
    status(error.status ? error.message : 'انقطع الاتصال. جاري المحاولة…', 'error');
    byId('connection').dataset.network = '1';
  } finally {
    schedulePoll();
  }
}
function applyState(payload) {
  const { serverNow, ...renderState } = payload.state;
  if (Number.isFinite(serverNow)) serverOffset = serverNow - Date.now();
  const signature = JSON.stringify(renderState);
  if (signature === stateSignature) return;
  const previous = state;
  state = payload.state;
  stateSignature = signature;
  // During a shared play many hands come in at once. Updating only the
  // count keeps a finger-down target or a keyboard focus from disappearing.
  if(isRally(previous)&&isRally(state)&&previous.pending.submitted!==state.pending.submitted){
    const {serverNow:ignored, ...prior}=previous;
    const count=byId('room').querySelector('.rally-count bdi');
    if(count&&JSON.stringify({...prior,pending:{...prior.pending,submitted:state.pending.submitted}})===signature){
      count.textContent=rallyCount(state.pending);
      updateTurnTime();
      return;
    }
  }
  const decision = decisionKey(state);
  const prompt = previous && decision && decision !== decisionKey(previous) ? decision : '';
  if (prompt) {
    // Interrupt reading, not a decision form that is still valid.
    for (const dialog of [byId('table-info'),byId('extras-dialog'),document.querySelector('dialog.invite-qr[open]')]) {
      if (dialog?.open) dialog.close();
    }
    const modal = byId('action-dialog');
    if (modal.open && ((!chosen && !cardChoices.length) || objectionWindow())) {
      modal.close();
      selectedCard = null;
    }
  }
  restoreTurnPlan(previous);
  render(previous);
  ambience()?.onState(previous, state);
  showTableMoment(previous, state, prompt);
}
function cardText(card) {
  return card.value == null ? card.name : digits(card.value) + ' صوت';
}
function canPrepare(card) {
  if(!card||cardFamily(card.key)==='reply'||state.phase!=='playing'||state.paused||state.turn===state.me)return false;
  if(isRally(state)){
    // The selected card is still in the hand until everyone has committed.
    if(!state.pending.mine||state.pending.reservedCard===card.id||state.turnsAhead==null)return false;
  }else if(!(state.turnsAhead>0))return false;
  return !decisionKey(state)&&state.players.some(p=>p.id===state.me&&!p.out);
}
function planEditor(card) {
  if (!canPrepare(card)) return '';
  const current = turnPlan?.card === card.id;
  const mine = state.players.find(p => p.id === state.me);
  function picker(name, label, options) {
    if (!options.length) return '';
    return '<label>' + label + ' (اختياري)<select data-plan-field="' + name + '"><option value="">أختار وقت دوري</option>' +
      options.map(o => '<option value="' + escape(o.id) + '"' +
        (current && turnPlan[name] === String(o.id) ? ' selected' : '') + '>' +
        escape(o.name) + (name === 'region' && Number.isFinite(o.score) ? ' · ' + digits(o.score) + ' صوت' : '') + '</option>').join('') + '</select></label>';
  }
  const ownRegion = ['vote','protect','double','swap'].includes(card.key);
  const opponent = cardFamily(card.key) === 'attack' && card.key !== 'fee';
  return '<div class="plan-editor"><p>جهّز أول حركة لدورك. خطتك خاصة في هالصفحة والكرت يحتاج تأكيدك.</p>' +
    (ownRegion ? picker('region','منطقتك',mine.regions.filter(r => !r.locked &&
      (card.key === 'vote' ? r.votes.length < 4 : card.key === 'double' ? !r.double :
        card.key === 'protect' ? !r.protected : r.votes.length > 0))) : '') +
    (opponent ? picker('target',card.key === 'swap' ? 'شريك البدل' : 'المرشح',
      state.players.filter(p => p.id !== mine.id && !p.out)) : '') +
    '<button type="button" class="primary" data-save-plan="' + escape(card.id) + '">' +
    (current ? 'تحديث خطتي' : turnPlan ? 'بدّل الكرت المجهّز' : 'جهّز لدوري') + '</button>' +
    (current ? '<button type="button" class="utility" data-clear-plan>إلغاء خطتي</button>' : '') + '</div>';
}
function saveTurnPlan(button) {
  const id = button.dataset.savePlan;
  if (id && !canPrepare(state.hand.find(card => card.id === id))) return;
  turnPlan = id ? {card:id} : null;
  if (turnPlan) {
    for (const field of byId('action-fields').querySelectorAll('[data-plan-field]')) {
      if (field.value) turnPlan[field.dataset.planField] = field.value;
    }
  }
  byId('action-dialog').close();
  clearDirect();
  render(state);
}
function supportsDirect(choice) {
  return ['play','rally','steal','allocate','accept','redirect'].includes(choice.type) && choice.fields?.length &&
    choice.fields.every(f => !f.multiple && ['region','target'].includes(f.name));
}
function restoreTurnPlan(previous) {
  if (!turnPlan) return;
  if(state.pending?.reservedCard===turnPlan.card){turnPlan=null;return;}
  const mine = state.players.find(p => p.id === state.me);
  if (state.phase !== 'playing' || previous?.me !== state.me || previous.cycle !== state.cycle ||
      !mine || mine.out || state.turnsAhead == null || (turnPlan.ready && state.turn !== state.me) ||
      !state.hand.some(c => c.id === turnPlan.card)) {
    turnPlan = null;
    return;
  }
  if (state.turn !== state.me || state.pending || state.paused) return;
  if (turnPlan.ready) return;
  handFilter = 'all';
  focusedBoard = state.me;
  const available = state.choices.filter(c => c.type === 'play' && c.card === turnPlan.card);
  if (available.length !== 1 || !supportsDirect(available[0])) {
    // Complex cards still need the usual picker, never auto-open or auto-play them.
    if (!available.length) turnPlan = null;
    else turnPlan.ready = true;
    return;
  }
  directChoice = available[0];
  directValues = {};
  selectedCard = turnPlan.card;
  // Rebuild from live options so an expired target can never be submitted.
  for (const field of directChoice.fields) {
    const option = field.options.find(o => String(o.value) === turnPlan[field.name]);
    if (option) directValues[field.name] = option.value;
  }
  turnPlan = null;
}
function directField(){
  return directChoice?.fields.find(f=>!Object.hasOwn(directValues,f.name));
}
function directEligible(type,value){
  const f=directField();
  return f?.name===type&&f.options.some(o=>String(o.value)===String(value));
}
function balancedTable(){
  return Boolean(state?.laps && state.deckProfile==='balanced');
}
const isRally = view => view?.pending?.kind === 'rally';
// A running two-stage room may predate the interval field.
const rallyInterval = () => state.rallyInterval===4?4:6;
const rallyPace = () => rallyInterval()===4?
  'تلعبون مع بعض ثلاث مرات في كل لفة، بالبداية وبعد الدور الرابع وبعد الدور الثامن.':
  'تلعبون مع بعض مرتين في كل لفة، بالبداية وبعد الدور السادس.';
function rallyRules(){
  return '<h3>الكل يلعب مع بعض</h3>'+
    '<p>بداية كل لفة تسحبون كرتين. '+rallyPace()+' بكل مرة اختر كرت أصوات أو حماية أو دبل، حدّد منطقة من مناطقك وأكّد.</p>'+
    '<p>إذا ما عندك كرت مناسب، تقدر تنقل صوتًا بين مناطقك المفتوحة إذا فيه خانة فاضية. اختيارك سرّي لين الكل يخلص أو ينتهي الوقت. إذا مرّرت أو خلص الوقت قبل التأكيد، تحتفظ بكرتك.</p>'+
    '<p>لك دور فردي بحركتين في كل لفة، وحركة وحدة إذا عليك «استريح». في أول ثلاث لفات يجي دورك مرة ضمن أول أربعة، ومرة بالنص، ومرة ضمن آخر أربعة. مكانك على الطاولة ثابت.</p>';
}
function rallyDistance(n){
  if(n===1)return 'بعد هالدور';
  return n===2?'بعد دورين':'بعد '+digits(n)+' أدوار';
}
function lapLabel(){
  if(!state.laps)return '';
  return state.phase==='lobby' ? digits(state.laps)+' لفات لكل دورة' : 'اللفة '+digits(state.lap||1)+' من '+digits(state.laps);
}
function nextLapLabel(){
  const opener=state.players.find(p=>p.id===state.nextLapFirst);
  return opener?'بداية اللفة الجاية · '+escape(opener.name):'';
}
function nextOpportunity(){
  if(!state.parallel||state.phase!=='playing'||state.paused||isRally(state)||
     !state.players.some(p=>p.id===state.me&&!p.out))return null;
  const n=state.untilRally;
  // At a boundary, even the next individual player joins the group first.
  if(n>0&&(state.turnsAhead==null||state.turnsAhead>=n||n===1&&state.turn===state.me))
    return {group:true,remaining:n};
  return state.turnsAhead>0?{group:false,remaining:state.turnsAhead}:null;
}
function turnPosition(next=nextOpportunity()){
  if(state.phase!=='playing'||state.paused)return '';
  const upcoming=state.players.find(p=>p.id===state.nextTurn);
  if(isRally(state))return upcoming ? 'بعدها '+(upcoming.id===state.me?'أنت':upcoming.name) : 'لعب جماعي';
  if(next?.group)return 'جماعي '+rallyDistance(next.remaining);
  if(next)return next.remaining===1?'أنت التالي':'دورك '+rallyDistance(next.remaining);
  if(state.me===state.turn || state.me===state.judge?.id){
    return upcoming ? 'بعدها '+upcoming.name : state.laps ? 'آخر دور' : '';
  }
  if(state.turnsAhead===1||upcoming?.id===state.me)return 'أنت التالي';
  if(Number.isInteger(state.turnsAhead)&&state.turnsAhead>1)return 'قبلك '+digits(state.turnsAhead);
  return state.turnsAhead===null && state.laps ? 'انتهت أدوارك' : '';
}
function turnStatus(){
  const next=nextOpportunity(),label=escape(turnPosition(next));
  if(!label)return '';
  if(!next)return '<strong class="turn-position'+(!state.parallel&&state.turnsAhead===1?' next-up':'')+'">'+label+'</strong>';
  const steps=Array.from({length:rallyInterval()},(_,i)=>i<next.remaining?'<i class="left"></i>':'<i></i>').join('');
  return '<button type="button" class="turn-position queue-link'+(next.remaining===1?' next-up':'')+
    '" data-info="lap" aria-haspopup="dialog" aria-label="'+label+'، تفاصيل الأدوار">'+label+
    '<span class="queue-meter" aria-hidden="true">'+steps+'</span></button>';
}
function opportunityDetails(){
  if(!state.players.some(p=>p.id===state.me&&!p.out))return '';
  const n=state.turnsAhead;
  const individual=n==null?'خلصت أدوارك الفردية بهالدورة.':n===0?
    (isRally(state)?'أنت أول واحد بعد اللعب الجماعي.':'الحين دورك الفردي.'):
    'قبلك '+digits(n)+' في ترتيب الأدوار الفردية.';
  const group=state.untilRally>0?'اللعب الجماعي '+rallyDistance(state.untilRally)+'.':'';
  return '<p>'+individual+(group?' '+group:'')+'</p>';
}
function groupTag(group){
  return balancedTable()&&group ? '<span class="group-tag" aria-label="دائرة '+digits(group)+'">د'+digits(group)+'</span>' : '';
}
function bonusRules(){
  return '<h3>مكافأة الدوائر</h3><p>الرمز «د١» يعني الدائرة الأولى في اللعبة. الدوائر للتحدّي داخل اللعبة فقط.</p>'+
    '<ul><li><b>٤٠ صوتًا</b> لمنطقتين من نفس الدائرة، في كل منطقة ١٠٠ صوت أو أكثر.</li>'+
    '<li><b>٦٠ صوتًا</b> لثلاث مناطق من دوائر مختلفة، في كل منطقة ٦٠ صوتًا أو أكثر.</li></ul>'+
    '<p>تُحسب المكافأة الأعلى فقط عند الفرز من مناطقك المفتوحة. المجموع على الطاولة يشملها مؤقتًا.</p>';
}
function hasPrivateLedger(){
  return state?.phase==='playing' && state.me!==state.judge?.id && Array.isArray(state.ledger) &&
    Number.isFinite(state.secretUntil)&&state.secretUntil>serverTime();
}
function updateInfoClock(){
  if(!state||!Number.isFinite(state.secretUntil))return;
  const seconds=Math.max(0,Math.ceil((state.secretUntil-serverTime())/1000));
  for(const badge of document.querySelectorAll('[data-secret-time]'))badge.textContent=digits(seconds)+' ث';
  if(!seconds){
    for(const button of document.querySelectorAll('[data-info="secret"]'))button.hidden=true;
    const dialog=byId('table-info');
    if(dialog.dataset.info==='secret' && dialog.open){
      byId('info-content').replaceChildren();
      dialog.close();
    }
  }
}
function tableInfo(section){
  const dialog=byId('table-info');
  if(!state||section==='secret'&&!hasPrivateLedger()){if(dialog.open)dialog.close();return;}
  const titles={help:'كيف ألعب؟',bonus:'دوائر اللعبة',secret:'القيد الخاص',events:'آخر الحركات',cards:'يد المرشح',lap:'ترتيب اللفات'};
  if(!Object.hasOwn(titles,section))return;
  let content='';
  if(section==='secret'){
    content='<p class="secret-banner">لعيونك فقط <b data-secret-time></b></p>'+scoreSection('القيد التراكمي · الأصوات المسجّلة',state.ledger,true)+ledgerEntries(state.entries);
  }else if(section==='lap'){
    const first=state.players.find(p=>p.id===state.lapFirst);
    const active=state.players.find(p=>p.id===state.turn);
    content='<h3>'+lapLabel()+'</h3><p>بداية اللفة · '+escape(first?.name||'بالقرعة')+'</p>'+
      '<p>الحين · '+(isRally(state)?'لعب جماعي':escape(active?.name||''))+(state.parallel?'':' · '+escape(turnPosition()))+'</p>'+
      (state.parallel?opportunityDetails():'')+
      (nextLapLabel()||state.lap===state.laps?'<h3>'+(nextLapLabel()||'هذي آخر لفّة')+'</h3>':'')+
      (state.parallel?rallyRules():'<p>كل مرشح مستمر يلعب مرة في كل لفة. تتغيّر البداية بين اللفات، والمقاعد تظل ثابتة.</p>');
  }else if(section==='bonus'){
    content=bonusRules();
  }else if(section==='events'){
    content='<ol class="info-log">'+(state.activity??[]).slice().reverse().map(e=>'<li>'+escape(e.text)+(e.corrected?' · صحّحه الحكم':'')+'</li>').join('')+'</ol>';
  }else if(section==='cards'){
    if(!state.inspection){if(dialog.open)dialog.close();return;}
    content='<h3>'+escape(state.inspection.name)+'</h3><div class="discards">'+state.inspection.hand.map(card=>'<span>'+escape(cardText(card))+'</span>').join('')+'</div>';
  }else{
    content='<p>أعلى مجموع أصوات بعد آخر فرز يفوز.</p>'+(state.parallel?rallyRules():'')+'<ol>'+
      (state.parallel?'<li>تبدأ بخمسة كروت، وفي كل منطقة أربع خانات للأصوات.</li>':
      '<li>تبدأ بخمسة كروت وتسحب كرتين تلقائيًا في دورك.</li>'+
      '<li>عندك عادةً ثلاث حركات. اختر كرت أصوات، اضغط منطقة مضيئة ثم أكّد. في كل منطقة أربع خانات.</li>')+
      '<li>وأنت تنتظر، اضغط كرتًا من يدك وجهّزه لدورك. اختيارك خاص في هالصفحة وتقدر تغيّره. ما ينلعب الكرت إلا بتأكيدك لما يجي دورك.</li>'+
      '<li>للهجوم أو البدل، اختر الكرت ثم المرشح المضيء. إذا أحد هاجمك استخدم كرت رد متاح أو مرّر.</li></ol>'+
      '<p>أصواتك على اللوحة مخفية عن خصومك. اضغط اسم أي مرشح عشان تشوف عدد كروت الأصوات بمناطقه من غير قيمها. كرت «جلسة سرية» يكشف القيد المسجّل مؤقتًا.</p>'+
      '<p>اضغط كرتًا غير متاح لمعرفة السبب.</p>'+
      '<h3>متى يصير الفرز؟</h3><p>'+(state.laps?'بعد '+digits(state.laps)+' لفات في كل دورة. كل لفة تمرّ على المرشحين مرة، والسحب الإضافي له رزمة مستقلة.':'بعد نفاد البنك وإكمال الدور.')+
      ' بعض الكروت قد تنهي دورة وسطى مبكرًا.</p>'+
      (state.nextLapFirst?'<p>يتغيّر أول لاعب بين اللفات. '+nextLapLabel()+'. '+(state.parallel?'اضغط العدّاد تحت الأسماء عشان تعرف متى دورك واللعب الجماعي.':'تابع عدّاد «قبلك».')+'</p>':'')+
      (balancedTable()?bonusRules():'')+
      '<a href="/tutorial.html" target="_blank" rel="noopener">جرّب درسًا تفاعليًا</a> · <a href="/guide.html" target="_blank" rel="noopener">دليل الكروت</a>';
  }
  const same=dialog.open&&dialog.dataset.info===section;
  const position=same?dialog.scrollTop:0;
  const ledgerOpen=same&&dialog.querySelector('details[open]');
  dialog.dataset.info=section;
  byId('info-title').textContent=titles[section];
  byId('info-content').innerHTML=content;
  if(ledgerOpen&&dialog.querySelector('details'))dialog.querySelector('details').open=true;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=position;
  updateInfoClock();
}
function refreshInfo(previous){
  const dialog=byId('table-info');
  const showing=dialog.dataset.info;
  if(dialog.open&&(!state||state.phase!==previous?.phase||showing==='secret'&&!hasPrivateLedger()||showing==='cards'&&!state.inspection)){
    byId('info-content').replaceChildren();
    dialog.close();
  }
  if(hasPrivateLedger()&&(!previous?.ledger||state.secretUntil!==previous?.secretUntil))tableInfo('secret');
  else if(state.inspection&&previous?.inspection?.until!==state.inspection.until)tableInfo('cards');
  else if(dialog.open)tableInfo(showing);
}
function seatDetails(p){
  const count=p.handCount??0;
  const hand=count===1?'كرت واحد':count===2?'كرتين':digits(count)+(count>10?' كرت':' كروت');
  const flags=[p.out?'خارج الدورة':'',p.online===false?'غير متصل':'',p.immunity?'حصانة '+digits(p.immunity):'',
    p.rest?(balancedTable()?'حركة واحدة':'موقوف'):'',p.muted?'صامت':''].filter(Boolean);
  const mine=p.id===state.me&&p.name!=='أنت';
  const full=[hand,...flags,mine?'أنت':''].filter(Boolean).join(' · ');
  return {full,short:flags[0]||(mine?hand+' · أنت':hand),special:flags.length>0};
}
function hiddenScore(player){
  return player.scoreHidden || (state.phase==='playing' && player.id!==state.me && state.me!==state.judge?.id);
}
function seat(player, turnChanged, targets) {
  const active=player.id===state.turn, eligible=targets?.has(player.id);
  const picked=directValues.target===player.id, viewing=focusedBoard===player.id;
  const lobby=state.phase==='lobby';
  const details=seatDetails(player);
  const compact=state.parallel&&compactViewport.matches&&!lobby;
  const lobbyInfo=(state.districtMode==='manual'?digits(player.regions?.length??0)+' / '+digits(state.districtLimit)+' مناطق':
    player.online===false?'بانتظار الرجوع':'متصل بالغرفة')+(player.id===state.me&&player.name!=='أنت'?' · أنت':'');
  const caption=lobby?lobbyInfo:compact?details.short:details.full;
  const hidden=hiddenScore(player);
  const label=(eligible?'استهداف ':'عرض مناطق ')+player.name+(lobby?'':'، '+details.full+'، '+(hidden?'أصوات مخفية':digits(player.boardScore)+' صوت'));
  const score=hidden?'<b>'+iconSvg('privacy','score-lock')+'</b><small>مخفية</small>':'<b>'+digits(player.boardScore)+'</b><small>مفتوحة</small>';
  return '<button type="button" class="seat'+(compact?' condensed':'')+(active?' active':'')+(active&&turnChanged?' turn-arrival':'')+(eligible?' target':'')+(picked?' chosen':'')+(viewing?' viewing':'')+'" data-seat="'+escape(player.id)+'" '+(eligible?'':'aria-pressed="'+viewing+'" ')+'aria-label="'+escape(label)+'">'+
    '<span class="seat-avatar" aria-hidden="true">'+escape(player.name.trim().slice(0,1))+'<i class="'+(player.online===false?'offline':'')+'"></i></span>'+
    '<span class="seat-info"><strong>'+escape(player.name)+'</strong><small>'+escape(caption)+'</small></span>'+
    (lobby?'':'<span class="seat-score">'+score+'</span>')+
    (active?'<span class="turn">'+(player.id===state.me?'دورك':'يلعب')+'</span>':'')+'</button>';
}
function districtPreview(region,score,owner){
  if(!state.parallel||owner!==state.me||!['play','rally'].includes(directChoice?.type))return '';
  const card=state.hand?.find(c=>c.id===directChoice.card);
  if(!card)return '';
  const key=directChoice.as??card.key;
  const value=typeof key==='number'?key:key==='vote'?card.value:null;
  const predicted=key==='double'?score*2:value!=null?score+value*(region.double?2:1):null;
  return predicted==null?'':'<span class="region-preview">تصير <bdi>'+digits(predicted)+'</bdi></span>';
}
function regionMarkup(region,changed,owner,hidden) {
  const votes=hidden?[]:region.votes??[];
  const count=region.voteCount??region.votes?.length??0;
  const score=hidden?null:region.score??votes.reduce((sum,vote)=>sum+vote,0)*(region.double?2:1);
  const extras=[region.double?'×2':'',region.protected?'محمية':''].filter(Boolean).join(' · ');
  const eligible=directEligible('region',region.id);
  const picked=directValues.region===region.id;
  const tag=eligible||picked?'button':'article';
  const preview=!hidden&&(eligible||picked)?districtPreview(region,score,owner):'';
  const display=hidden?'<span role="img" aria-label="أصوات مخفية">'+iconSvg('privacy','score-lock')+'</span>':digits(score)+preview;
  return '<'+tag+(tag==='button'?' type="button" data-region-target="'+escape(region.id)+'"':'')+' class="region'+(region.locked?' locked':'')+(changed?' region-arrival':'')+(eligible?' target':'')+(picked?' chosen':'')+'"><span class="region-name">'+groupTag(region.group)+escape(region.name)+'</span><b class="region-score">'+display+'</b>'+
    (votes.length?'<small class="vote-values" dir="ltr">'+votes.map(digits).join(' · ')+'</small>':'')+
    '<span class="region-slots" aria-hidden="true">'+Array.from({length:4},(_,i)=>'<i class="'+(i<count?'filled':'')+'"></i>').join('')+'</span><small>'+(region.locked?'مسجّلة / مقفلة':'<bdi>'+count+'/4</bdi>')+(extras?' · '+extras:'')+'</small></'+tag+'>';
}
function regionGroup(player,changedRegions) {
  const details=seatDetails(player);
  const status=state.parallel&&compactViewport.matches&&details.special?'<div class="district-status">'+escape(details.full)+'</div>':'';
  const hidden=hiddenScore(player);
  const bonus=!hidden&&balancedTable()?'<button class="bonus-help" type="button" data-info="bonus" aria-haspopup="dialog">مكافأة الدوائر '+(player.districtBonus?'<bdi>+'+digits(player.districtBonus)+'</bdi>':'؟')+'</button>':'';
  const total=hidden?'أصوات مخفية':digits(player.boardScore??0)+' صوت';
  return '<section id="player-board-'+escape(player.id)+'" class="region-section"><div class="region-heading"><h3>'+(player.id===state.me?'مناطقك':'مناطق '+escape(player.name))+'</h3>'+bonus+'<strong>'+total+'</strong></div>'+status+'<div class="regions">'+((player.regions??[]).map(region=>regionMarkup(region,changedRegions.has(region.id),player.id,hidden)).join('')||'<p class="muted-copy">لا توجد مناطق</p>')+'</div></section>';
}
function choiceButton(choice) {
  return '<button type="button" class="primary" data-choice="' + choices.indexOf(choice) + '">' + escape(choice.label) + '</button>';
}
function unavailableReason(card) {
  if(isRally(state)){
    if(state.pending.submittedByMe)return 'تم تسجيل اختيارك. نكشف الكروت مع بعض.';
    if(!['vote','protect','double'].includes(card.key))return 'اللعب الجماعي للأصوات والحماية والدبل فقط.';
    return 'ما عندك منطقة متاحة لهالكرت.';
  }
  return card.unavailableReason??'ما تقدر تلعب هالكرت الحين.';
}
function cardMarkup(card, dealt, index) {
  const vote = card.value != null;
  const playable = choices.some(choice => choice.card === card.id);
  const planned = turnPlan?.card===card.id&&(!isRally(state)||canPrepare(card));
  const availableText = planned ? 'خطتك' : playable ? 'العب الكرت' : canPrepare(card) ? 'تجهيز لدوري' : 'عرض التأثير';
  const family = cardFamily(card.key);
  const kind = familyLabels[family];
  const symbol = vote ? digits(card.value) : iconSvg(card.key.startsWith('burn') && card.key !== 'burnCard' ? 'burn' : card.key === 'burnCard' ? 'burn' : card.key, 'card-emblem');
  const corner = vote ? digits(card.value) : card.key === 'double' ? '×2' : card.key === 'extraDraw' ? '+2' : card.key === 'extraMove' ? '+1' : '◆';
  return '<button type="button" class="card card--' + family + (vote ? ' vote' : '') + (playable ? '' : ' unavailable') + (dealt ? ' card-arrival' : '') +
    (planned ? ' planned' : '') +
    (selectedCard === String(card.id) ? ' selected' : '') + '" data-hand="' + escape(card.id) +
    '"' + (dealt ? ' style="--deal-delay:' + Math.min(index, 5) * 38 + 'ms"' : '') +
    ' aria-pressed="'+String(selectedCard===String(card.id))+'" aria-label="' + escape(cardText(card) + ' · ' + kind + ' · ' + availableText + (playable?'': ' · '+unavailableReason(card))) + '"><span class="card-corner card-corner--top" aria-hidden="true">' + corner + '</span><small class="card-type">' + kind + '</small><b>' + symbol +
    '</b><strong class="card-name">' + escape(vote ? 'أصوات' : card.key==='extraDraw' && compactViewport.matches ? 'اسحب كرتين' : card.name) + '</strong><span class="card-state">'+availableText+'</span>'+(planned?'<span class="plan-star" aria-hidden="true">★</span>':'')+'</button>';
}
function decisionPreview(card) {
  if (!card) return '';
  const family = cardFamily(card.key);
  const key = card.key.startsWith('burn') ? 'burn' : card.key;
  return '<div class="decision-card-preview"><span class="decision-icon decision-icon--' + family + '">' + iconSvg(key) + '</span><div class="decision-copy"><small>' + familyLabels[family] + '</small><strong>' + escape(cardText(card)) + '</strong></div></div>';
}
function objectionWindow(){
  return state?.mode==='auto' && state.pending?.kind==='swap' && state.pending.accepted && state.pending.duration===5;
}
function updateTurnTime() {
  const timer = byId('action-clock');
  const pocket = byId('pocket-clock');
  if (!timer || !state) { if (pocket) pocket.hidden = true; return; }
  const autoJudge = state.mode === 'auto' || state.judge?.auto;
  const betweenCycles = state.phase === 'intermission';
  const moveTimer = autoJudge && state.phase === 'playing' && !state.pending;
  const humanTurn = !autoJudge && state.phase === 'playing' && !state.pending && Number.isFinite(state.turnAt);
  const deadline = state.pending ? state.pending.deadline :
    betweenCycles ? state.nextAt : moveTimer ? state.moveDeadline : humanTurn ? state.turnAt + 60000 : null;
  timer.hidden = Boolean(state.paused || !Number.isFinite(deadline));
  const decisionIsMine = Boolean(decisionKey(state));
  if (pocket) pocket.hidden = timer.hidden || !decisionIsMine;
  const seconds = Math.max(0, Math.ceil((deadline - serverTime()) / 1000));
  const label = isRally(state) ? 'وقت الاختيار' : objectionWindow() ? 'مهلة التدخل' : state.pending ? 'وقت الرد' : betweenCycles ? 'الدورة التالية' : moveTimer ? 'وقت الحركة' : 'وقت الدور';
  for (const clock of document.querySelectorAll('[data-decision-clock]')) {
    clock.hidden = timer.hidden || !decisionIsMine;
    if (!clock.hidden) {
      clock.textContent = label + ' · ' + digits(seconds) + ' ث';
      clock.classList.toggle('expiring', seconds <= 5);
    }
  }
  if (timer.hidden) return;
  byId('turn-time-label').textContent = label;
  byId('turn-time').textContent = seconds === 0 ?
    (humanTurn ? 'الحكم يقدر ينهي الدور' : 'جاري الحسم…') : digits(seconds) + ' ثانية';
  if (pocket && !pocket.hidden) {
    byId('pocket-clock-label').textContent = label;
    byId('pocket-time').textContent = seconds ? digits(seconds) + ' ثانية' : humanTurn ? 'انتهت المهلة' : 'جاري الحسم…';
    pocket.classList.toggle('expiring', seconds > 0 && seconds <= 5);
  }
  const progress = byId('turn-time-progress');
  const duration = state.pending?.duration ?? (betweenCycles ? 15 : moveTimer ? state.moveDuration ?? 60 : 60);
  progress.max = Math.max(duration, seconds, 1);
  progress.value = seconds;
  progress.setAttribute('aria-label', label);
  timer.classList.toggle('expiring', seconds > 0 && seconds <= 5);
  ambience()?.onClock(seconds, {deadline, ownTurn: decisionIsMine, pending: Boolean(state.pending)});
}
function activityMarkup(activity) {
  if (!activity?.length) return '';
  return '<section class="hand-panel activity-panel"><details id="table-activity"><summary>حكاية الطاولة <span>' + digits(activity.length) + ' أحداث أخيرة</span></summary><ol class="activity-list">' +
    activity.slice().reverse().map(event=>'<li' + (event.corrected ? ' class="activity-corrected"' : '') + '><span class="activity-stamp">' + (event.cycle ? 'الدورة ' + digits(event.cycle) : 'التجهيز') + '</span><p>' + escape(event.text) +
      (event.corrected ? ' <small>صحّحه الحكم</small>' : '') + '</p></li>').join('') + '</ol></details></section>';
}
function updateReaction() {
  const notice = byId('reaction-notice');
  if (notice && state?.reaction && serverTime() - state.reaction.at >= reactionLifetime) notice.textContent = '';
}
function reactionMarkup(changed) {
  const reaction = state.reaction;
  const value = reaction && Object.hasOwn(emotes, reaction.reaction) ? emotes[reaction.reaction] : null;
  const visible = value && serverTime() - reaction.at < reactionLifetime;
  const buttons = state.canReact ? '<div class="reaction-buttons" role="group" aria-label="تفاعل مع الطاولة">' +
    Object.entries(emotes).map(([name, emote]) =>
      '<button type="button" class="utility" data-emote="' + name + '"><span aria-hidden="true">' + iconSvg(name) +
      '</span> ' + emote.label + '</button>').join('') + '</div>' : '';
  if (!buttons && !visible) return '';
  return '<div class="reaction-strip">' + buttons +
    '<p id="reaction-notice" class="reaction-notice' + (changed && visible ? ' reaction-arrival' : '') + '" role="status">' +
    (visible ? iconSvg(reaction.reaction) + ' ' + escape(reaction.name) + ' · ' + value.label : '') + '</p></div>';
}
const blindBurn = choice => choice.type==='burnVotes' && choice.fields?.some(field=>field.multiple&&field.blind);
const blindBurnHint = 'اختر كرت واحد على الأقل. القيم مخفية، وإذا ما كفى اختيارك، اللعبة تكمّل الحرق تلقائيًا من الكروت المتاحة.';
function pendingHint(isJudge, canReply) {
  if (!state.pending) return '';
  if(objectionWindow())return choices.some(c=>c.type==='intervene')?'اضغط كرت التدخل لاستخدامه فورًا.':'يتسجّل البدل تلقائيًا إذا ما صار تدخل.';
  if (isJudge) return 'تابع الخيارات والردود. تقدر توقف اللعب قبل تصحيح آخر إجراء.';
  const instructions = {
    response: 'الأمر معلّق حتى حسم سلسلة الردود. مرّر إذا ما تبي ترد، أو اختر كرت رد صالح.',
    swap: 'الشريك يختار منطقة ويقبل البدل أو يرفضه. التدخل متاح قبل اعتماد القبول.',
    redirect: 'اختر شريكًا جديدًا للبدل من الخيارات، أو تنازل عن العرض.',
    vote: 'صوّت مع الطرد أو ضده. يلزم أكثر من نصف المرشحين الموجودين؛ التعادل يبقي المرشح.',
    steal: 'اختر المنطقة المفتوحة التي تبي تأخذها مع الكروت الموجودة عليها.',
    burnCard: 'اختر موقع كرت مقلوب من يد المستهدف. ما تظهر لك هوية الكرت.',
    burnVotes: choices.some(blindBurn)?blindBurnHint:'حدد أصواتًا تبلغ المطلوب أو أكثر. إذا المتاح أقل، حدد المتاح كله. الدبل ما يغيّر قيمة الكرت المطلوب حرقه.',
    pay: 'سلّم أصواتًا تبلغ 100 أو أكثر، أو المتاح كله إذا أقل. المناطق المحمية تدخل في الدفع، والقيمة قبل الدبل.',
    allocate: 'اختر منطقة مفتوحة فيها خانة فاضية لوضع الصوت المستلم.',
  };
  const fallbacks = {
    response: 'عند انتهاء الوقت يعتمد الحكم الآلي آخر وضع للسلسلة.',
    swap: 'إذا انتهى الوقت بدون قبول، ينتهي العرض.',
    redirect: 'إذا انتهى الوقت بدون اختيار، ينتهي العرض.',
    vote: 'إذا انتهى الوقت، يُحسب التصويت المسجّل؛ عدم الرد امتناع.',
    steal: 'إذا انتهى الوقت، يختار التطبيق أول منطقة متاحة.',
    burnCard: 'إذا انتهى الوقت، يختار التطبيق أول موقع متاح.',
    burnVotes: 'إذا انتهى الوقت، يختار التطبيق أقل مجموع يفي بالمطلوب، أو المتاح كله إذا أقل.',
    pay: 'إذا انتهى الوقت، يختار التطبيق أقل مجموع يفي بالمطلوب، أو المتاح كله إذا أقل.',
    allocate: 'إذا انتهى الوقت، يضع التطبيق الصوت في أول خانة متاحة.',
  };
  const instruction = canReply ? instructions[state.pending.kind] : 'بانتظار قرار المرشح المعني. تابع العدّاد والنتيجة على الطاولة.';
  return [instruction, state.mode === 'auto' ? fallbacks[state.pending.kind] : 'الحكم البشري يدير حسم الإجراء.'].filter(Boolean).join(' ');
}
function pendingSummary(){
  const p=state.pending;
  if(!p)return '';
  const names=[p.source,p.target].filter(Boolean);
  const chain=p.chain??[];
  return '<div class="resolution-live">'+(p.actionName?'<strong>'+escape(p.actionName)+'</strong>':'')+
    (names.length?'<div class="resolution-players">'+escape(names[0])+(names.length===2?' <span>←</span> '+escape(names[1]):'')+'</div>':'')+
    (p.lastTarget?'<p>الرد الآن: '+escape(p.lastTarget)+(p.reflected?' · عكس الهجوم':'')+'</p>':p.chooser?'<p>القرار عند '+escape(p.chooser)+'</p>':'')+
    (chain.length?'<ol class="response-chain">'+chain.map(r=>'<li><b>'+escape(r.name??'مرشح')+'</b> · '+escape(r.card??'رد')+(r.side?' ← '+escape(r.side):'')+'</li>').join('')+'</ol>':'')+'</div>';
}
function directPanel(){
  if(!directChoice)return '';
  const f=directField();
  const names=directChoice.fields.filter(f=>Object.hasOwn(directValues,f.name)).map(f=>f.options.find(o=>o.value===directValues[f.name])?.label).filter(Boolean);
  const description=directChoice.description&&directChoice.description!=='أضف الأصوات إلى منطقة مفتوحة.'?'<small>'+escape(directChoice.description)+'</small>':'';
  return '<div class="target-panel"><strong>'+escape(directChoice.label)+'</strong>'+description+'<p>'+escape(f?(f.name==='region'?'اضغط إحدى المناطق المضيئة':'اضغط المرشح المضيء أعلى الطاولة'):names.join(' · ')+' · جاهز للتأكيد')+'</p><div class="controls">'+(!f?'<button class="primary" type="button" data-direct-confirm>تأكيد الحركة</button>':'')+'<button class="utility" type="button" data-direct-cancel>إلغاء الاختيار</button></div></div>';
}
function districtPanel(me){
  if(state.phase!=='lobby'||state.districtMode==='legacy')return '';
  const modeChoice=choices.find(c=>c.type==='setDistrictMode'), selectChoice=choices.find(c=>c.type==='districts');
  const mode=state.districtMode, limit=state.districtLimit, players=state.players;
  const context=session.code+':'+mode+':'+players.length;
  if(context!==draftContext){draftContext=context;draftSelection=null;}
  let content='';
  if(limit&&balancedTable())content+='<button class="bonus-help draft-help" type="button" data-info="bonus" aria-haspopup="dialog">مكافأة الدوائر · كيف أكسب ٤٠ أو ٦٠ صوتًا؟</button>';
  if(modeChoice){
    const options=modeChoice.fields[0].options;
    if(mode==='undecided'){
      content+='<div class="distribution-actions">'+options.map(o=>'<button type="button" data-district-mode="'+escape(o.value)+'" class="distribution-option"><strong>'+escape(o.label)+'</strong><small>'+ (o.value==='random'?'التطبيق يوزع المناطق بالتساوي عند البداية.':'كل مرشح يختار مناطقه. يتوقف الانضمام مؤقتًا.')+'</small></button>').join('')+'</div>';
      if(!limit)content+='<p class="draft-note">انتظر انضمام 3 مرشحين على الأقل لتفعيل الاختيار اليدوي.</p>';
    }else if(options.some(o=>o.value==='undecided'))content+='<button class="utility compact-reset" type="button" data-district-mode="undecided">تغيير طريقة التوزيع / فتح الانضمام</button>';
  }
  if(mode==='undecided'&&!modeChoice)content+='<p class="draft-note">المضيف يحدد القرعة أو الاختيار اليدوي بعد اكتمال المرشحين.</p>';
  if(mode==='random')content+='<p class="draft-note">تتوزع المناطق عشوائيًا بالتساوي عند بداية المباراة. '+(limit?'لكل مرشح '+limit+' مناطق.':'')+'</p>';
  if(mode==='manual'){
    const ready=players.filter(p=>p.regions?.length===limit).length;
    content+='<div class="draft-progress"><strong>'+ready+' / '+players.length+' جاهزين</strong><progress max="'+players.length+'" value="'+ready+'"></progress><span>'+limit+' مناطق لكل مرشح</span></div>';
    if(selectChoice&&me){
      const owners=new Map(players.map(p=>[p.id,p.name]));
      const allowed=new Set(selectChoice.fields[0].options.map(o=>o.value));
      const saved=(me.regions??[]).map(r=>r.id);
      if(draftSelection===null)draftSelection=saved;
      draftSelection=draftSelection.filter(id=>allowed.has(id));
      const selected=new Set(draftSelection);
      const complete=selected.size===limit;
      const confirmed=complete&&saved.length===limit&&saved.every(id=>selected.has(id));
      content+='<div class="draft-heading"><strong>مناطقك</strong><span>'+selected.size+' / '+limit+' محددة</span></div><div class="draft-grid">'+state.districtCatalog.map(r=>{
        const taken=r.owner!=null&&r.owner!==me.id,checked=selected.has(r.id);
        return '<button type="button" class="draft-tile'+(checked?' selected':'')+(taken?' taken':'')+'" data-district-id="'+r.id+'" aria-pressed="'+checked+'" '+(taken?'disabled':'')+'><strong>'+groupTag(r.group)+escape(r.name)+'</strong><small>'+(taken?escape(owners.get(r.owner)):checked?'محددة':'متاحة')+'</small></button>';
      }).join('')+'</div><button type="button" class="primary draft-submit" data-district-confirm '+(!complete||confirmed?'disabled':'')+'>'+(confirmed?'تم تأكيد مناطقك ✓':'تأكيد المناطق ('+selected.size+'/'+limit+')')+'</button>';
    }else content+='<p class="draft-note">كل مرشح يختار مناطقه على جهازه.</p>';
  }
  return '<section class="district-panel" aria-label="توزيع المناطق"><div class="section-title"><h2>توزيع المناطق</h2><span>'+escape(state.districtModeLabel)+'</span></div>'+content+'</section>';
}
function rallyCount(t){
  return digits(t.submitted)+' / '+digits(t.eligible);
}
function rallyPanel(){
  const t=state.pending;
  const stage=['الأولى','الثانية','الثالثة'][t.stage-1];
  const pass=choices.findIndex(c=>c.type==='rallyPass');
  const move=choices.findIndex(c=>c.type==='rallyMove');
  const canAct=pass>=0||move>=0||choices.some(c=>c.type==='rally');
  const heading=t.submittedByMe?'سجّلنا اختيارك':canAct?'الكل يلعب':'ننتظر الباقين';
  const hint=t.submittedByMe?'نكشف الاختيارات مع بعض.':move>=0?'تقدر تنقل صوتًا بين مناطقك.':canAct?'اختر كرتًا مضيئًا ومنطقتك. نكشف مع بعض.':
    state.players.find(p=>p.id===state.me)?.out?'تابع اختيارات المرشحين.':'ما عندك حركة هالمرّة. نكمّل تلقائيًا.';
  return '<section class="action-hub rally-hub'+(canAct?' action-sticky':' rally-done')+'" aria-labelledby="action-hub-title">'+
    '<div class="section-title"><h2 id="action-hub-title">'+heading+'</h2>'+
    '<button type="button" class="rally-stage" data-info="lap" aria-haspopup="dialog" aria-label="شرح اللعب الجماعي، المرحلة '+digits(t.stage)+' من '+digits(12/rallyInterval())+'">'+stage+' ‹</button></div>'+
    '<div id="action-clock" class="action-clock" hidden><div><span id="turn-time-label"></span><strong id="turn-time"></strong></div>'+
    '<progress id="turn-time-progress" max="15" value="0"></progress></div>'+
    '<span class="rally-count" role="status" aria-atomic="true">جاهز <bdi dir="ltr">'+rallyCount(t)+'</bdi></span>'+
    (directChoice?directPanel():'<div class="rally-prompt"><p>'+hint+'</p>'+
      (move>=0?'<button type="button" class="rally-move" data-choice="'+move+'">'+escape(choices[move].label)+'</button>':'')+
      (pass>=0?'<button type="button" class="rally-pass" data-choice="'+pass+'">أمرّر</button>':'')+'</div>')+
    '</section>';
}
function actionHub({ event, turnChanged, pending, active, otherChoices, isJudge, isHost, lobby, boardChanged }) {
  if(isRally(state))return rallyPanel();
  if (!event && !otherChoices.length && !active) return '';
  const onTurn = active?.id === state.me && !pending && !state.paused && state.phase === 'playing';
  const playChoices = choices.some(choice => choice.type === 'play');
  const canReply = pending && Boolean(decisionKey(state));
  const priority=objectionWindow();
  const interventions=priority?choices.filter(c=>c.type==='intervene'):[];
  const skip=interventions.length?otherChoices.find(c=>c.type==='pass'):null;
  const essential = otherChoices.filter(choice => choice!==skip&&!['move', 'ownBurn'].includes(choice.type)&&!(lobby&&['districts','setDistrictMode'].includes(choice.type)&&state.districtMode!=='legacy'));
  const areaActions = otherChoices.filter(choice => ['move', 'ownBurn'].includes(choice.type));
  const directInterventions=interventions.map(c=>{
    const card=state.hand.find(h=>h.id===c.card);
    return '<button type="button" class="primary" data-choice="'+choices.indexOf(c)+'">'+escape(c.label)+(card?.key==='joker'?' بالبشت':'')+'</button>';
  }).join('');
  const heading = isJudge ? 'لوحة الحكم' : priority ? 'قُبل البدل · مهلة التدخل' :
    isHost && (lobby || state.phase === 'intermission') ? 'إدارة الغرفة' :
    pending ? (canReply ? 'القرار عندك' : 'حسم الحركة') : lobby ? 'تجهيز مقعدك' :
    onTurn ? 'دورك الآن' : active && state.phase === 'playing' ? 'دور ' + active.name : 'إجراءات المباراة';
  let hint = '';
  if (lobby && (isJudge || isHost)) hint = state.districtMode==='manual'?'تبدأ المباراة بعد أن يؤكد الجميع مناطقهم.':state.districtMode==='undecided'?'بعد اكتمال اللاعبين، حدد طريقة التوزيع ثم ابدأ المباراة.':'تأكد من إعدادات المباراة ثم ابدأ.';
  else if (lobby) hint = state.districtMode==='manual'?'حدد مناطقك ثم أكد الاختيار.':'انتظر صاحب الغرفة يجهز المباراة.';
  else if (state.paused) hint = isJudge ? 'اللعب متوقف. راجع وصف آخر إجراء قبل التراجع، ثم استأنف اللعب.' : 'انتظر الحكم يستأنف اللعب. الخيارات القديمة تتحدث تلقائيًا بعد التصحيح.';
  else if (pending) hint = pendingHint(isJudge, canReply);
  else if (onTurn && turnPlan?.ready) hint = 'كرتك المجهّز عليه نجمة. اضغطه أو اختر كرت ثاني.';
  else if (onTurn && playChoices) hint = 'اختر كرتًا ثم اضغط الهدف المضيء وأكّد.';
  else if (onTurn) hint = 'تقدر تنهي دورك أو تستخدم أحد الخيارات المتاحة.';
  else if (state.phase === 'intermission') hint = isJudge?'راجع ترتيب الدورة.':'الترتيب يطلع آخر المباراة.';
  const showNotice=event && !pending && state.phase!=='intermission' && event!==heading && event!=='الدور على '+active?.name && event!=='دورك الآن.' && state.phase!=='finished';
  const moves=state.moves===1?'حركة واحدة':state.moves===2?'حركتان':digits(state.moves??0)+' حركات';
  return '<section class="action-hub'+(priority?' objection':'') + (onTurn ? ' your-turn' : '') + (pending ? ' awaiting-response' : '') +
    (!isJudge && (onTurn || canReply) ? ' action-sticky' : '') +
    (turnChanged ? ' hub-arrival' : '') + '" aria-labelledby="action-hub-title">' +
    '<div class="section-title"><h2 id="action-hub-title">' + escape(heading) + '</h2>' +
    (onTurn ? '<span class="turn">' + moves + '</span>' : '') + '</div>' +
    '<div id="action-clock" class="action-clock" hidden><div><span id="turn-time-label"></span><strong id="turn-time"></strong></div>' +
    '<progress id="turn-time-progress" max="60" value="0"></progress></div>' +
    (showNotice ? '<p class="action-notice' + (boardChanged ? ' board-arrival' : '') +
      '" role="status">' + escape(event) + '</p>' : '') +
    (pending ? pendingSummary() : '') + directPanel() +
    (hint && !directChoice ? pending && !priority && document.body.classList.contains('compact-play') ?
      (canReply ? '<details class="reply-help" id="reply-'+escape(choices[0]?.pendingId)+'"><summary>شلون أرد؟</summary><p>'+escape(hint)+'</p></details>' : '') :
      '<p class="action-hint">' + escape(hint) + '</p>' : '') +
    (state.pending?.voteProgress ? '<p class="decision-progress" role="status">صوّت <bdi>' + digits(state.pending.voteProgress.cast) + ' / ' + digits(state.pending.voteProgress.eligible) + '</bdi> مرشحين</p>' : '') +
    (interventions.length?'<div class="objection-buttons">'+directInterventions+(skip?'<button type="button" class="utility decline-intervention" data-choice="'+choices.indexOf(skip)+'">'+escape(skip.label)+'</button>':'')+'</div>':'')+
    (essential.length ? (lobby?'<div class="controls choice-list">'+essential.filter(c=>c.type==='start').map(choiceButton).join('')+'</div>'+ (essential.some(c=>c.type!=='start')?'<details id="lobby-settings" class="lobby-settings"><summary>إعدادات المباراة</summary><div class="controls choice-list">'+essential.filter(c=>c.type!=='start').map(choiceButton).join('')+'</div></details>':''):'<div class="controls choice-list">' + essential.map(choice => choiceButton(choice)).join('') + '</div>') : '') +
    (areaActions.length && !document.body.classList.contains('compact-play') ? '<details id="area-actions"><summary>نقل أو حرق أصوات مناطقك</summary><div class="controls">' +
      areaActions.map(choice => choiceButton(choice)).join('') + '</div></details>' : '') +
    '</section>';
}
function ledgerEntries(entries) {
  if (!entries?.length) return '';
  return '<details id="ledger-entries"><summary>تفاصيل القيد</summary><ol class="results">' +
    entries.slice().reverse().map(entry => '<li><span>' + escape(entry.name) + ' · ' + escape(entry.kind) +
      '<small>الدورة ' + digits(entry.cycle) + '</small></span><strong>' + digits(entry.points) + '</strong></li>').join('') +
    '</ol></details>';
}
function scoreSection(title, rows, highlight) {
  if (!Array.isArray(rows) || !rows.length) return '';
  const best = highlight ? rows.reduce((best,row)=>Math.max(best,row.score),-Infinity) : null;
  return '<section class="results-section"><h3>' + escape(title) + '</h3><ol class="results">' +
    rows.map(row => {
      const first = highlight && row.score === best;
      return '<li' + (first ? ' class="first"' : '') + '><span>' + escape(row.name) +
        (first ? ' <span class="turn">المركز الأول</span>' : '') + '</span><strong>' + digits(row.score) + '</strong></li>';
    }).join('') + '</ol></section>';
}
function render(previous) {
  document.body.setAttribute('data-phase', state.phase);
  const room = byId('room');
  const expanded = new Set([...room.querySelectorAll('details[open]'),...byId('extras-content').querySelectorAll('details[open]')].map(item => item.id));
  const seatScroll=room.querySelector('.seats')?.scrollTop??0;
  const wasTargeting=!!room.querySelector('.seat.target');
  const draftScroll=room.querySelector('.draft-grid')?.scrollTop??0;
  const boardScroll=room.querySelector('.game-board')?.scrollTop??0;
  const handPosition=room.querySelector('.hand')?.scrollLeft??0;
  choices = state.choices ?? [];
  if(directChoice&&!choices.some(c=>JSON.stringify(c)===JSON.stringify(directChoice))){
    directChoice=null;directValues={};selectedCard=null;
  }
  const players = state.players ?? [];
  const isJudge = state.judge?.id === state.me;
  const autoJudge = state.mode === 'auto' || state.judge?.auto;
  const isHost = state.isHost || state.host?.id === state.me;
  const me = players.find(player => player.id === state.me);
  const hand = state.hand ?? [];
  const knownCards = new Set((previous?.hand ?? []).map(card => card.id));
  const previousRegions = new Map((previous?.players ?? []).flatMap(player =>
    (player.regions ?? []).map(region => [region.id, JSON.stringify(region)])));
  const changedRegions = new Set(previous && state.phase === 'playing' && previous.cycle === state.cycle ?
    players.flatMap(player => (player.regions ?? []).filter(region =>
      previousRegions.has(region.id) && previousRegions.get(region.id) !== JSON.stringify(region)).map(region => region.id)) : []);
  const turnChanged = Boolean(previous && state.phase === 'playing' &&
    (previous.phase !== 'playing' || state.turn !== previous.turn || state.cycle !== previous.cycle));
  if(turnChanged&&!directChoice&&(state.me===state.turn||isRally(state)))focusedBoard=state.me;
  const newReaction = Boolean(previous && state.reaction &&
    (state.reaction.at !== previous.reaction?.at || state.reaction.by !== previous.reaction?.by));
  const active = players.find(player => player.id === state.turn);
  const otherChoices = choices.filter(choice => !hand.some(card => card.id === choice.card));
  const phaseLabels = {
    lobby: 'بانتظار المرشحين',
    playing: 'الدورة ' + digits(state.cycle ?? 1) + ' من ' + digits(state.cycles ?? 1),
    intermission: 'تم فرز الدورة',
    finished: 'انتهت المباراة',
  };
  const pending = state.pending?.label;
  const event = state.paused ? 'أوقف الحكم اللعب مؤقتًا.' :
    state.notice || pending || (active ? (active.id === state.me ? 'دورك الآن.' : 'دور ' + active.name) : '');
  if(!players.some(p=>p.id===focusedBoard))focusedBoard=me?.id??players[0]?.id??null;
  const df=directField();
  if(df?.name==='region'){
    const valid=players.find(p=>p.regions?.some(r=>df.options.some(o=>o.value===r.id)));
    if(valid)focusedBoard=valid.id;
  }
  const viewingPlayer=players.find(p=>p.id===focusedBoard)??me;
  const targets=df?.name==='target'?new Set(df.options.map(o=>o.value)):null;
  const seating = ['lobby','playing'].includes(state.phase)?players.map(player => seat(player, turnChanged,targets)).join(''):'';
  const lobby = state.phase === 'lobby';
  const finished = state.phase === 'finished';
  const personalResults = !isJudge && !finished;
  const resultRows = result => personalResults ? result.rows.filter(row => row.id===state.me) : result.rows;
  const resultSections = (state.results ?? []).slice().reverse()
    .map(result => scoreSection('الدورة ' + digits(result.cycle), resultRows(result), false)).join('');
  const ledger = finished||isJudge ? scoreSection(finished ? 'النتيجة النهائية' : 'القيد التراكمي', state.ledger, finished) : '';
  const history = finished && state.results?.length===1 ? '' : finished && resultSections ? '<details id="cycle-results"><summary>نتائج الدورات · ' + digits(state.results.length) + '</summary>' + resultSections + '</details>' : resultSections;
  const scorePanel = ledger || history ? '<section class="hand-panel results-overview">' + ledger + history + (finished||isJudge?ledgerEntries(state.entries):'') + '</section>' : '';
  const reveal = state.inspection;
  const discard = (state.discard ?? []).map(card => personalResults && card.key==='vote' ? {key:'vote',name:'كرت أصوات مخفي'} : card);
  const lastCard = discard.at(-1);
  const lobbyTimer = lobby && autoJudge && Number.isFinite(state.moveDuration) ?
    '<span class="moves">مهلة كل حركة ' + digits(state.moveDuration) + ' ثانية</span>' : '';
  const bestScore=finished?state.ledger?.reduce((best,row)=>Math.max(best,row.score),-Infinity):null;
  const winners=finished&&state.ledger?state.ledger.filter(row=>row.score===bestScore):[];
  const finale = state.phase === 'finished' ? '<section class="finale-hero" aria-label="إعلان نتيجة الانتخابات"><div class="finale-emblem">' + iconSvg('count') + '</div><span class="finale-eyebrow">الكلمة الأخيرة للصناديق</span><h2>' + (winners.length > 1 ? 'تعادل في الصدارة' : 'حُسمت الانتخابات') + '</h2><p>' + (winners.length ? winners.map(row=>escape(row.name)).join(' · ') + '</p><strong class="finale-score">' + digits(winners[0].score) + ' <small>صوت</small></strong>' : 'اكتمل الفرز وأُعلنت النتيجة.</p>') + '</section>' : '';
  const previousMatch = lobby && state.previousMatch?.rows?.length ? '<section class="hand-panel previous-match"><details id="previous-match"><summary>نتيجة المباراة السابقة</summary>' + scoreSection('آخر فرز نهائي',state.previousMatch.rows,true) + '</details></section>' : '';
  const isPlaying=state.phase==='playing';
  const compact=Boolean(isPlaying&&me&&compactViewport.matches);
  document.body.classList.toggle('compact-play',compact);
  if(!compact&&byId('extras-dialog').open)byId('extras-dialog').close();
  const latest=state.results?.at(-1);
  const intermission=state.phase==='intermission'&&latest?'<section class="round-reveal"><div class="section-title"><h2>نتيجة الدورة '+digits(latest.cycle)+'</h2><span>تم الفرز</span></div>'+scoreSection(personalResults?'حصيلتك':'الترتيب',resultRows(latest),!personalResults)+'</section>':'';
  const invitation=practiceMode?'':'<button type="button" class="utility" data-invite>نسخ الدعوة</button><button type="button" class="utility" data-invite-qr>QR</button><a class="utility tv-link" href="/tv.html?room='+encodeURIComponent(session.code)+'" target="_blank" rel="noopener">شاشة العرض</a>';
  const lobbyCount='<span class="bank">عدد المرشحين '+digits(players.length)+'</span>'+
    (state.parallel?'<button type="button" class="moves rally-link" data-info="help" aria-haspopup="dialog">لعب جماعي ‹</button>':'')+
    (state.districtLimit?'<span class="moves">'+digits(state.districtLimit)+' مناطق لكل مرشح</span>'+
      (state.plannedBank?'<span class="moves">الرزمة '+digits(state.plannedBank)+' كرت</span>':''):'<span class="moves">الحد الأدنى 3 مرشحين</span>');
  const progress=lapLabel();
  const nextLap=nextLapLabel();
  const lapChip=state.lapFirst?'<button type="button" class="lap-chip" data-info="lap" aria-haspopup="dialog">'+progress+' ‹</button>':
    progress?'<span class="lap-chip">'+progress+'</span>':'';
  const bank='<span class="bank">البنك '+digits(state.deckCount??0)+'</span>'+
    (state.laps&&Number.isFinite(state.bonusCount)?'<span class="bank">الإضافي '+digits(state.bonusCount)+'</span>':'');
  const timeline=state.activity?.slice().reverse().find(e=>e.cycle===state.cycle && !e.corrected && !['turn','cycle','pass','end'].includes(e.kind));
  const latestEvent=timeline?.text??(lastCard?'آخر كرت · '+cardText(lastCard):me?'أصواتك على اللوحة مخفية عن خصومك':'اضغط اسم المرشح لعرض مناطقه');
  const privateButtons=(hasPrivateLedger()?'<button type="button" data-info="secret" class="private-button">القيد الخاص <b data-secret-time></b></button>':'')+
    (reveal?'<button type="button" data-info="cards" class="private-button">يد '+escape(reveal.name)+'</button>':'');
  const closing=state.closing==='count'?'الفرز بعد هاللفة':state.closing==='adjourn'?'رفع الجلسة بعد هاللفة · تُحسب الأصوات المسجّلة فقط':'';
  const tableStatus=isPlaying?'<div class="table-status">'+turnStatus()+
    (state.activity?.length?'<button type="button" data-info="events" class="last-event" aria-haspopup="dialog"><span>'+escape(latestEvent)+'</span> ‹</button>':'<span class="last-event">'+escape(latestEvent)+'</span>')+
    privateButtons+'</div>'+(closing?'<div class="closing" role="status">'+closing+'</div>':''):'';
  const table=finished||state.phase==='intermission'?'':'<section class="table room-top" aria-label="طاولة الانتخابات"><div class="room-meta"><div class="room-identity"><strong>'+escape(phaseLabels[state.phase])+'</strong><small>'+(practiceMode?'تدريب فردي':(autoJudge?'حكم تلقائي':'حكم بشري')+' · '+escape(session.code))+'</small></div>'+
    '<div class="room-actions">'+invitation+'</div>'+(compact?'<div class="compact-table-actions">'+lapChip+'<span class="bank">البنك '+digits(state.deckCount??0)+'</span><button type="button" class="utility more-button" data-more>المزيد <span aria-hidden="true">⋯</span></button></div>':'')+'</div><div class="room-meta compact-meta">'+
    (lobby?lobbyCount+lobbyTimer+(progress?'<span class="moves">'+progress+'</span>':'')+'<span class="moves">'+escape(state.formatLabel??'')+'</span><span class="moves">بدل '+escape(state.swapRuleLabel??'')+'</span><span class="moves">'+escape(state.dealRuleLabel??'')+'</span><span class="moves">'+escape(state.deckProfileLabel??'')+'</span>':bank+(progress?'<span class="moves">'+progress+'</span>':'')+(isJudge?'<span class="moves">الحركات '+digits(state.moves??0)+'</span>':''))+
    (nextLap?'<span class="moves next-lap">'+nextLap+'</span>':'')+'</div>'+(seating?'<div class="seats'+(players.length>6?' large-roster':'')+'" role="group" aria-label="المرشحون">'+seating+'</div>':'<p class="muted-copy">شارك الدعوة مع المرشحين.</p>')+tableStatus+'</section>';
  const playableCount=hand.filter(c=>choices.some(a=>a.card===c.id)).length;
  const preparing=!playableCount && hand.some(canPrepare);
  const shownHand=!preparing && handFilter==='playable'&&(!isRally(state)||playableCount)?hand.filter(c=>choices.some(a=>a.card===c.id)):hand;
  const planHint=turnPlan?'اضغط ★ لتعديل خطتك':'اضغط كرتًا لتجهيزه لدورك';
  const handTools=isRally(state)&&!playableCount&&!preparing?'<span class="plan-hint">كروتك خاصة فيك</span>':preparing?'<span class="plan-hint" role="status">'+planHint+'</span>':
    '<div class="hand-filter" aria-label="عرض الكروت"><button type="button" data-hand-filter="all" aria-pressed="'+(handFilter==='all')+'">الكل</button><button type="button" data-hand-filter="playable" aria-pressed="'+(handFilter==='playable')+'">المتاح</button></div>';
  const handPanel=me&&isPlaying?'<section class="hand-panel hand-dock"><div class="section-title"><div class="hand-title"><h2>يدك <span class="hand-count">'+digits(hand.length)+'</span></h2>'+(preparing?'':'<span class="playable-count">'+digits(playableCount)+' متاح</span>')+'</div>'+handTools+'</div>'+
    (shownHand.length?'<div class="hand">'+shownHand.map((card,index)=>cardMarkup(card,Boolean(previous&&!knownCards.has(card.id)),index)).join('')+'</div>':'<p class="muted-copy empty-hand">'+(hand.length?'لا توجد كروت متاحة الآن. اضغط الكل لعرض يدك.':'ما عندك كروت في اليد.')+'</p>')+'</section>':'';
  const board=(isPlaying||lobby&&state.districtMode==='legacy'&&me?.regions?.length)?'<section class="hand-panel board-panel" aria-label="المناطق">'+
    (viewingPlayer?'<div class="board-navigation"><span>'+(viewingPlayer.id===me?.id?'لوحتك الشخصية':'لوحة المرشح')+'</span>'+(me&&viewingPlayer.id!==me.id?'<button type="button" class="utility" data-own-board>مناطقي</button>':'')+'<small>اختر مرشحًا أعلاه لعرض مناطقه</small></div>'+regionGroup(viewingPlayer,changedRegions):'')+
    (players.length?'<div class="board-legend"><span>● أصوات</span><span>◇ حماية</span><span>×2 دبل</span><span>◌ مسجّلة</span></div>':'')+'</section>':'';
  const hub=(!finished||otherChoices.length)?actionHub({event,turnChanged,pending,active,otherChoices,isJudge,isHost,lobby,boardChanged:changedRegions.size>0}):'';
  const historyPanel=!isPlaying?'':scorePanel?'<details class="history-section" id="history-panel"><summary>'+(isJudge?'القيد والنتائج':'نتائجك في الدورات السابقة')+'</summary>'+scorePanel+'</details>':'';
  const secondary=(isPlaying?activityMarkup(state.activity):'')+reactionMarkup(newReaction)+historyPanel+
    (discard.length&&isPlaying?'<section class="hand-panel"><details id="discard"><summary>ساحة الكروت · '+digits(discard.length)+'</summary><div class="discards">'+discard.slice().reverse().map(card=>'<span>'+escape(cardText(card))+'</span>').join('')+'</div></details></section>':'');
  const areaChoices=otherChoices.filter(c=>['move','ownBurn'].includes(c.type));
  const extras=compact?'<div class="room-meta compact-banks">'+bank+(nextLap?'<span class="moves next-lap">'+nextLap+'</span>':'')+'</div><div class="extra-header-actions">'+invitation+'<a class="utility" href="/guide.html" target="_blank" rel="noopener">دليل اللعب</a><a class="utility" href="/tutorial.html" target="_blank" rel="noopener">تعلّم اللعب</a></div>'+
    (areaChoices.length?'<section class="hand-panel"><details id="extra-area"><summary>نقل أو حرق أصوات مناطقي</summary><div class="controls">'+areaChoices.map(choiceButton).join('')+'</div></details></section>':'')+
    secondary:'';
  byId('extras-content').innerHTML=extras;
  room.innerHTML=finale+(finished?scorePanel:'')+previousMatch+table+districtPanel(me)+intermission+
    '<div class="game-grid"><div class="game-board">'+board+'</div><div class="game-side'+(me&&isPlaying?' with-hand':'')+'"><div class="game-controls">'+hub+'</div>'+handPanel+'</div></div>'+
    (compact?'':'<div class="secondary-panels">'+secondary+'</div>');
  const seats=room.querySelector('.large-roster');
  if(seats){
    seats.scrollTop=seatScroll;
    // Keep the active seat or the first available target in the visible rows.
    const focus=targets&&!wasTargeting?seats.querySelector('.target'):
      turnChanged||!previous?seats.querySelector('.active'):null;
    if(focus){
      const bounds=seats.getBoundingClientRect(), box=focus.getBoundingClientRect();
      if(box.top<bounds.top+6)seats.scrollTop+=box.top-bounds.top-6;
      else if(box.bottom>bounds.bottom-4)seats.scrollTop+=box.bottom-bounds.bottom+4;
    }
  }
  const grid=room.querySelector('.draft-grid');
  if(grid)grid.scrollTop=draftScroll;
  if(compact&&room.querySelector('.game-board'))room.querySelector('.game-board').scrollTop=boardScroll;
  if(room.querySelector('.hand'))room.querySelector('.hand').scrollLeft=handPosition;
  dockObserver?.disconnect();
  const dock=room.querySelector('.game-side.with-hand');
  if(dock){
    const size=()=>document.documentElement.style.setProperty('--dock-size',Math.ceil(dock.getBoundingClientRect().height)+'px');
    size();
    if(typeof ResizeObserver==='function'){dockObserver=new ResizeObserver(size);dockObserver.observe(dock);}
  }else document.documentElement.style.removeProperty('--dock-size');
  for (const id of expanded) {
    const detail = byId(id);
    if (detail) detail.open = true;
  }
  updateTurnTime();
  refreshInfo(previous);
  const stillAvailable = previous => choices.some(choice => JSON.stringify(choice) === JSON.stringify(previous));
  if ((chosen && !stillAvailable(chosen)) || cardChoices.some(choice => !stillAvailable(choice))) byId('action-dialog').close();
}
function openChoice(choice) {
  if (needsReconcile) return;
  try {
    chosenRequestId = actionRequestId();
  } catch (error) {
    status(error.message, 'error');
    return;
  }
  const modal = byId('action-dialog');
  chosen = choice;
  byId('action-title').textContent = choice.label;
  byId('action-error').hidden = true;
  const limited=choice.fields?.find(f=>f.multiple&&Number.isInteger(f.max));
  const fields = (choice.fields ?? []).map((field, fieldIndex) => {
    if (field.multiple) {
      return '<fieldset class="field-options'+(field===limited?' limited-targets':'')+'"><legend>' + escape(field.label) + '</legend>' +
        field.options.map((option, index) => '<label><input type="checkbox" name="' + fieldIndex + '" value="' + index + '">' +
          escape(option.label) + '</label>').join('') + '</fieldset>';
    }
    return '<label>' + escape(field.label) + '<select name="' + fieldIndex + '" required>' +
      (field.options.length === 1 ? '' : '<option value="">اختر</option>') +
      field.options.map((option, index) => '<option value="' + index + '">' + escape(option.label) + '</option>').join('') +
      '</select></label>';
  }).join('');
  const totals = limited||['pay','burnVotes'].includes(choice.type)?'<p id="selection-total" class="muted-copy" role="status"></p>':'';
  const setup=choice.type==='start'?'<div class="match-plan"><strong>'+escape(state.formatLabel)+'</strong><span>'+escape([digits(state.players.length)+' مرشحين',lapLabel(),state.moveDuration?digits(state.moveDuration)+' ث لكل حركة':'حكم بشري'].filter(Boolean).join(' · '))+'</span>'+
    (state.parallel?'<small>'+rallyPace()+' لكل مرشح دور فردي بحركتين. ترتيب الأدوار الفردية بالقرعة.</small>':'')+
    (state.parallel&&state.dealRule==='balanced'?'<small>مجموع أصوات أول 7 كروت لكل مرشح 200 صوت، وتختار متى تلعبها.</small>':'')+
    (state.laps?'<small>'+(state.parallel?'':'لكل مرشح دور في كل لفة. ')+'من أصل '+digits(state.plannedBank)+' كرت، '+digits(state.bonusCount)+' للسحب الإضافي.</small>':'')+'</div>':'';
  const guidance=blindBurn(choice)?'<p class="muted-copy">'+blindBurnHint+'</p>':'';
  byId('action-fields').innerHTML = setup + decisionPreview(state.hand?.find(card=>card.id===choice.card)) + (choice.description ? '<p class="muted-copy">' + escape(choice.description) + '</p>' : '') + guidance + fields + totals;
  for(const [i,field] of (choice.fields??[]).entries()){
    const value=({format:state.format,rule:state.swapRule,dealRule:state.dealRule,profile:state.deckProfile,first:'random',seconds:state.moveDuration,pace:state.parallel?(state.rallyInterval===6?'six':'parallel'):'sequential'})[field.name];
    if(value===undefined)continue;
    const index=field.options.findIndex(o=>o.value===value);
    if(index>=0){const el=byId('action-fields').querySelector('select[name="'+i+'"]');if(el)el.value=String(index);}
  }
  byId('apply-action').hidden = false;
  byId('cancel-action').textContent = 'إلغاء';
  if (!modal.open) modal.showModal();
  if(totals)updateSelectionTotal();
  else byId('apply-action').disabled=false;
}
function updateSelectionTotal() {
  const total = byId('selection-total');
  if (!total || !chosen) return;
  if(blindBurn(chosen)){
    const count=byId('action-fields').querySelectorAll('input:checked').length;
    total.textContent='عدد الكروت المختارة '+digits(count)+(count?' ✓':'');
    total.classList.toggle('selection-ready',count>0);
    byId('apply-action').disabled=!count;
    return;
  }
  const limited=chosen.fields.find(f=>f.multiple&&Number.isInteger(f.max));
  if(limited){
    const inputs=Array.from(byId('action-fields').querySelectorAll('.limited-targets input'));
    const n=inputs.filter(c=>c.checked).length;
    const max=Math.min(limited.max,limited.options.length);
    const valid=n>=(limited.min??1)&&n<=max;
    for(const input of inputs)input.disabled=!input.checked&&n>=max;
    total.textContent='المحدد '+digits(n)+' من '+digits(max)+(valid?' ✓':' · اختر خصمًا على الأقل');
    total.classList.toggle('selection-ready',valid);
    byId('apply-action').disabled=!valid;
    return;
  }
  let sum = 0;
  let count = 0;
  for (const input of byId('action-fields').querySelectorAll('input:checked')) {
    const option = chosen.fields?.[Number(input.name)]?.options?.[Number(input.value)];
    const value = option?.label?.match(/ · (\d+)$/);
    if (value) { sum += Number(value[1]); count++; }
  }
  const minimum=Number(chosen.label.match(/\d+/)?.[0]??100);
  const available=chosen.fields[0].options.reduce((n,o)=>n+Number(o.label.match(/ · (\d+)$/)?.[1]??0),0);
  const valid=available<minimum?count===chosen.fields[0].options.length:sum>=minimum;
  total.textContent='المحدد '+digits(sum)+' / '+digits(Math.min(minimum,available))+' صوت · '+count+' كروت'+(valid?' ✓':'');
  total.classList.toggle('selection-ready',valid);
  byId('apply-action').disabled=!valid;
}
function clearDirect(){
  directChoice=null;directValues={};selectedCard=null;
}
function beginDirect(choice){
  if(!supportsDirect(choice))return false;
  directChoice=choice;directValues={};selectedCard=choice.card?String(choice.card):null;
  render(state);
  if(document.body.classList.contains('compact-play')&&directField()?.name==='region'){const panel=byId('room').querySelector('.game-board');if(panel)panel.scrollTop=0;}
  return true;
}
function chooseDirect(type,value){
  if(!directEligible(type,value))return false;
  const field=directField(),option=field.options.find(o=>String(o.value)===String(value));
  directValues[type]=option.value;render(state);return true;
}
function showCard(cardId) {
  const card = state.hand.find(card => String(card.id) === cardId);
  if (!card) return;
  const refresh=directChoice||turnPlan?.ready && !state.pending;
  if(turnPlan?.ready && !state.pending)turnPlan=null;
  clearDirect();
  selectedCard = cardId;
  if(refresh)render(state);
  for (const button of byId('room').querySelectorAll('[data-hand]')) button.classList.toggle('selected', button.dataset.hand === selectedCard);
  const available = choices.filter(choice => String(choice.card) === cardId);
  if (available.length === 1 && objectionWindow() && available[0].type==='intervene'){
    const {fields,label,description,...action}=available[0];
    clearDirect();quickAction(action);return;
  }
  if (available.length === 1) {if(beginDirect(available[0]))return;return openChoice(available[0]);}
  chosen = null;
  chosenRequestId = null;
  byId('action-title').textContent = card.name;
  byId('action-error').hidden = true;
  byId('apply-action').hidden = true;
  cardChoices = available;
  byId('action-fields').innerHTML = decisionPreview(card) + (card.description ? '<p class="muted-copy">' + escape(card.description) + '</p>' : '') +
    (available.length ? '<div class="controls">' + available.map((choice, index) =>
      '<button type="button" class="primary" data-card-choice="' + index + '">' + escape(choice.label) + '</button>').join('') +
      '</div>' : planEditor(card) || '<p class="muted-copy unavailable-note">'+escape(unavailableReason(card))+'</p>');
  byId('cancel-action').textContent = 'رجوع';
  byId('action-dialog').showModal();
}
function invitationUrl() {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('room', session.code);
  return url.href;
}
async function invite() {
  try {
    await navigator.clipboard.writeText(invitationUrl());
    status('تم نسخ رابط الدعوة.', 'ok');
  } catch {
    status('كود الغرفة ' + session.code + ' · أرسله للمرشحين.');
  }
}
async function showInvitationQr() {
  const url = invitationUrl();
  const dialog = document.createElement('dialog');
  dialog.className = 'invite-qr';
  dialog.setAttribute('aria-labelledby', 'invite-qr-title');
  dialog.innerHTML = '<h2 id="invite-qr-title">دعوة الغرفة</h2>' +
    '<div style="display:grid;justify-items:center;gap:10px;padding:14px 16px">' +
    '<p id="invite-qr-message" class="muted-copy" role="status">جاري تجهيز الرمز…</p>' +
    '<canvas role="img" aria-label="رمز QR للانضمام إلى الغرفة" style="width:min(100%,240px);height:auto;image-rendering:pixelated" hidden></canvas>' +
    '<strong class="code-chip" dir="ltr"></strong>' +
    '<div class="controls"><button type="button" class="primary" data-copy-link>نسخ رابط الدعوة</button>' +
    '<button type="button" class="utility" data-close-qr>إغلاق</button></div></div>';
  const message = dialog.querySelector('#invite-qr-message');
  const canvas = dialog.querySelector('canvas');
  const copy = dialog.querySelector('[data-copy-link]');
  dialog.querySelector('strong').textContent = session.code;
  dialog.querySelector('[data-close-qr]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = 'تم نسخ الرابط';
    } catch {
      const link = document.createElement('a');
      link.href = url;
      link.textContent = 'رابط الدعوة';
      copy.replaceWith(link);
    }
  };
  document.body.append(dialog);
  dialog.showModal();
  try {
    const { qrcodegen } = await import('./qr-code.js');
    const qr = qrcodegen.QrCode.encodeText(url, qrcodegen.QrCode.Ecc.MEDIUM);
    const quietZone = 4;
    const moduleSize = 6;
    canvas.width = canvas.height = (qr.size + 2 * quietZone) * moduleSize;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000';
    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) {
        if (qr.getModule(x, y)) context.fillRect((x + quietZone) * moduleSize, (y + quietZone) * moduleSize, moduleSize, moduleSize);
      }
    }
    canvas.hidden = false;
    message.textContent = 'امسح الرمز بكاميرا الجوال للانضمام كمرشح.';
  } catch {
    message.textContent = 'تعذّر عرض الرمز. تقدر تنسخ رابط الدعوة أو تشارك كود الغرفة.';
  }
}
async function quickAction(action) {
  status();
  if (locked || needsReconcile || !session) return;
  let requestId;
  try {
    requestId = actionRequestId();
  } catch (error) {
    status(error.message, 'error');
    return;
  }
  const credentials = session;
  busy(true);
  try {
    const payload = await request('act', { ...credentials, action, requestId });
    applyState(payload);
  } catch (error) {
    if (!error.status || error.status >= 500) {
      await reconcileUnknownAction(credentials);
    } else {
      status(error.message, 'error');
    }
    if ([409, 422].includes(error.status) && session === credentials) {
      try { applyState(await request('get', session)); } catch { /* Keep the last confirmed table until reconnect. */ }
    }
  } finally {
    busy(false);
    schedulePoll();
  }
}
function roomClick(event) {
  const infoButton=event.target.closest('[data-info]');
  if(infoButton){tableInfo(infoButton.dataset.info);return;}
  if(event.target.closest('[data-more]')){if(!byId('extras-dialog').open)byId('extras-dialog').showModal();return;}
  if(event.target.closest('[data-extra-close]')){byId('extras-dialog').close();return;}
  if (locked) return;
  const planButton=event.target.closest('[data-save-plan],[data-clear-plan]');
  if(planButton){saveTurnPlan(planButton);return;}
  const modeButton=event.target.closest('[data-district-mode]');
  if(modeButton){
    const c=choices.find(c=>c.type==='setDistrictMode'), value=modeButton.dataset.districtMode;
    if(!c||!c.fields[0].options.some(o=>o.value===value))return;
    if(value==='undecided'&&state.districtMode==='manual'&&!confirm('إلغاء جميع اختيارات المناطق وفتح الانضمام من جديد؟'))return;
    const {label,description,fields,...a}=c;draftSelection=null;
    quickAction({...a,districtMode:value});return;
  }
  const districtButton=event.target.closest('[data-district-id]');
  if(districtButton&&!districtButton.disabled&&draftSelection){
    const id=Number(districtButton.dataset.districtId);
    if(draftSelection.includes(id))draftSelection=draftSelection.filter(x=>x!==id);
    else if(draftSelection.length<state.districtLimit)draftSelection.push(id);
    else {status('وصلت للعدد المطلوب؛ ألغِ منطقة أولاً.','error');return;}
    render(state);return;
  }
  if(event.target.closest('[data-district-confirm]')){
    const c=choices.find(c=>c.type==='districts');
    if(!c||draftSelection?.length!==state.districtLimit)return;
    const {label,description,fields,...a}=c;const picked=[...draftSelection];
    quickAction({...a,districts:picked});return;
  }
  const handOption=event.target.closest('[data-hand-filter]');
  if(handOption){handFilter=handOption.dataset.handFilter;render(state);return;}
  if(event.target.closest('[data-own-board]')){focusedBoard=state.me;render(state);return;}
  const seatTarget=event.target.closest('[data-seat]');
  const regionTarget=event.target.closest('[data-region-target]');
  if(event.target.closest('[data-direct-cancel]')){clearDirect();render(state);return;}
  if(event.target.closest('[data-direct-confirm]')&&directChoice&&!directField()){
    const {label,description,fields,...action}=directChoice;
    Object.assign(action,directValues);clearDirect();render(state);quickAction(action);return;
  }
  if(regionTarget&&chooseDirect('region',regionTarget.dataset.regionTarget))return;
  if(seatTarget){
    if(chooseDirect('target',seatTarget.dataset.seat))return;
    focusedBoard=seatTarget.dataset.seat;render(state);
    if(document.body.classList.contains('compact-play')){const panel=byId('room').querySelector('.game-board');if(panel)panel.scrollTop=0;}return;
  }
  const choice = event.target.closest('[data-choice]');
  const cardChoice = event.target.closest('[data-card-choice]');
  const card = event.target.closest('[data-hand]');
  const emote = event.target.closest('[data-emote]');
  if (needsReconcile && (choice || cardChoice || card || emote)) return;
  if (choice && choices[Number(choice.dataset.choice)]) {
    const selected = choices[Number(choice.dataset.choice)];
    if(byId('extras-dialog').open)byId('extras-dialog').close();
    if ((selected.type === 'rallyPass'||selected.type === 'pass'||selected.type==='end'&&state.moves===0||objectionWindow()&&selected.type==='intervene') && !selected.fields?.length) {
      const { label, description, fields, ...action } = selected;
      quickAction(action);
    } else if(!beginDirect(selected))openChoice(selected);
  }
  else if (cardChoice && cardChoices[Number(cardChoice.dataset.cardChoice)]) {
    const selection = cardChoices[Number(cardChoice.dataset.cardChoice)];
    cardChoices = [];
    openChoice(selection);
  }
  else if (card && !card.disabled) showCard(card.dataset.hand);
  else if (event.target.closest('[data-invite]')) {if(byId('extras-dialog').open)byId('extras-dialog').close();invite();}
  else if (event.target.closest('[data-invite-qr]')) {if(byId('extras-dialog').open)byId('extras-dialog').close();showInvitationQr();}
  else if (emote && state.canReact && Object.hasOwn(emotes, emote.dataset.emote)) {
    if(byId('extras-dialog').open)byId('extras-dialog').close();
    quickAction({ type: 'emote', reaction: emote.dataset.emote });
  }
}

byId('entry').addEventListener('submit', async event => {
  event.preventDefault();
  if (locked) return;
  if(practiceMode&&storageRead(localStorage)&&!window.confirm('بدء تدريب جديد يستبدل التدريب المحفوظ. متابعة؟'))return;
  const fields = new FormData(event.target);
  const name = String(fields.get('name') ?? '').trim();
  const code = String(fields.get('code') ?? '').trim().toUpperCase();
  const mode = fields.get('mode') === 'human' ? 'human' : 'auto';
  const op = practiceMode?'create':event.submitter?.value??(byId('create-fields')?.hidden?'join':'create');
  if (!name || (op === 'join' && !code)) {
    status('اكتب اسمك وكود الغرفة.', 'error');
    return;
  }
  busy(true);
  status('جاري الاتصال…');
  try {
    const payload = await request(op, { name, ...(op === 'join' ? { code } : { mode,participants:fields.get('participants'),difficulty:fields.get('difficulty') }) });
    enter({ code: payload.code, token: payload.token }, payload);
    status('تم الاتصال بالغرفة.', 'ok');
  } catch (error) {
    status(error.status ? error.message : 'تعذّر الاتصال. جرّب مرة ثانية.', 'error');
  } finally {
    busy(false);
  }
});
byId('action-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (locked || needsReconcile || !chosen || !chosenRequestId || !session) return;
  const modal = byId('action-dialog');
  const credentials = session;
  const requestId = chosenRequestId;
  updateSelectionTotal();
  if(byId('apply-action').disabled)return;
  const formData = new FormData(event.target);
  const { label, description, fields = [], ...action } = chosen;
  fields.forEach((field, index) => {
    const formKey = String(index);
    action[field.name] = field.multiple ?
      formData.getAll(formKey).map(value => field.options[Number(value)].value) :
      field.options[Number(formData.get(formKey))].value;
  });
  busy(true);
  byId('apply-action').disabled = true;
  try {
    const payload = await request('act', { ...credentials, action, requestId });
    modal.close();
    status();
    applyState(payload);
  } catch (error) {
    if (!error.status || error.status >= 500) {
      await reconcileUnknownAction(credentials);
      return;
    }
    if ([409, 422].includes(error.status)) {
      try { applyState(await request('get', session)); } catch { /* Polling will recover the current table. */ }
    }
    const feedback = byId('action-error');
    feedback.hidden = false;
    feedback.textContent = error.status ? error.message : 'تعذّر تأكيد الحركة. جرّب مرة ثانية.';
    if (!modal.open) status(feedback.textContent, 'error');
  } finally {
    busy(false);
    byId('apply-action').disabled = false;
    schedulePoll();
  }
});
byId('action-dialog').addEventListener('close', () => {
  if(byId('action-dialog').open)return;
  chosen = null;
  chosenRequestId = null;
  cardChoices = [];
  if(!directChoice){
    selectedCard = null;
    for (const button of byId('room').querySelectorAll('.card.selected')) {
      button.classList.remove('selected');
      button.setAttribute('aria-pressed','false');
    }
  }
});
byId('cancel-action').onclick = () => byId('action-dialog').close();
byId('room').onclick = roomClick;
byId('game-help').onclick=()=>tableInfo('help');
byId('close-info').onclick=()=>byId('table-info').close();
byId('table-info').addEventListener('close',()=>{if(!byId('table-info').open)byId('info-content').replaceChildren();});
byId('extras-dialog').onclick = roomClick;
compactViewport.addEventListener?.('change',()=>{if(state)render(state)});
byId('action-fields').onclick = roomClick;
byId('action-fields').addEventListener('change', updateSelectionTotal);
if (byId('sound-toggle')) byId('sound-toggle').onclick = async () => {
  const sound = await ambience()?.toggle();
  updateSoundControl();
  if (sound?.error) status(sound.error, 'error');
};
byId('home').onclick = () => {
  if(locked)return;
  if(quickDemo){location.assign('/');return;}
  status();showEntry();
};

const invitation = new URL(location.href).searchParams.get('room');
if(practiceMode){
  document.title='تدريب فردي · ليلة الفرز';
  document.body.classList.add('practice-mode');
  const brand=document.querySelector('.brand small');if(brand)brand.textContent=quickDemo?'تجربة مؤقتة':'تدريب فردي';
  const form=byId('entry');
  form.innerHTML='<label>اسمك<input name="name" id="player-name" maxlength="24" value="أنت" required></label><label>عدد المرشحين (أنت والخصوم)<input name="participants" type="number" inputmode="numeric" min="3" step="1" value="3" required></label><label>مستوى الخصوم<select name="difficulty"><option value="easy">مبتدئ</option><option value="normal" selected>متوسط</option><option value="hard">متقدم</option></select></label><button class="primary" type="submit" value="create">ابدأ التدريب</button>';
  document.querySelector('.entry-tabs').innerHTML='<a href="/">العودة للعب الجماعي</a><button type="button" aria-pressed="true">تدريب فردي</button>';
  document.querySelector('.welcome-title h2').textContent='التدريب الفردي';
  document.querySelector('.welcome-title p').textContent='نفس الكروت والقوانين، مع خصوم آليين.';
}
setInterval(() => {
  updateTurnTime();
  updateReaction();
  updateInfoClock();
}, 500);
if(!practiceMode){
  const setEntryMode=mode=>{
    for(const b of document.querySelectorAll('[data-entry-mode]'))b.setAttribute('aria-pressed',String(b.dataset.entryMode===mode));
    for(const [id,show] of [['join-fields',mode==='join'],['create-fields',mode==='create']]){
      const el=byId(id);el.hidden=!show;el.querySelectorAll('input,button').forEach(input=>input.disabled=!show);
    }
  };
  document.querySelectorAll('[data-entry-mode]').forEach(b=>b.onclick=()=>setEntryMode(b.dataset.entryMode));
  setEntryMode('join');
}
if (invitation&&byId('room-code')) byId('room-code').value = invitation.toUpperCase().slice(0,6);
const activeSeat = storageRead(sessionStorage) || storageRead(localStorage);
if(quickDemo){
  try{
    const payload=window.ElectionPractice.demo();
    enter({code:payload.code,token:payload.token},payload);
  }catch(error){
    showEntry();
    status('تعذر بدء التجربة. تقدر ترجع للتدريب الفردي من شاشة الدخول.','error');
  }
}
else if (activeSeat && (!invitation || activeSeat.code === invitation.toUpperCase())) reconnect(activeSeat);
else showEntry();
updateSoundControl();
globalThis.addEventListener?.('electionambiencechange', updateSoundControl);

globalThis.addEventListener?.('online', () => { if (session && !locked) poll(); });
document.addEventListener?.('visibilitychange', () => { if (!document.hidden && session && !locked) poll(); });



