const { randomBytes, randomInt, createHash } = require('node:crypto');
const engine = require('../lib/engine.cjs');
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const hash = token => createHash('sha256').update(token).digest('hex');
const problem = (status, message) => Object.assign(new Error(message), { status });
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;

async function storage(operation, code, revision = null, state = null) {
  const { ROOM_DB_URL, ROOM_DB_KEY, ROOM_DB_SECRET } = process.env;
  if (!ROOM_DB_URL || !ROOM_DB_KEY || !ROOM_DB_SECRET) throw Error('Database configuration missing');
  const response = await fetch(ROOM_DB_URL + '/rest/v1/rpc/laylat_room_storage', {
    method: 'POST',
    headers: { apikey: ROOM_DB_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ secret: ROOM_DB_SECRET, operation, room_code: code, revision, payload: state }),
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw Error('Storage returned ' + response.status);
  return response.json();
}

function createHandler(store = storage) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'استخدم طلب POST.' });
    try {
      let input;
      try {
        input = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      } catch {
        throw problem(400, 'الطلب غير صالح.');
      }
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw problem(400, 'الطلب غير صالح.');
      const { op, action } = input;
      if (!['create', 'join', 'get', 'act', 'spectate'].includes(op)) throw problem(400, 'الطلب غير صالح.');
      if (op === 'act' && (!action || typeof action !== 'object' || Array.isArray(action))) throw problem(400, 'الحركة غير صالحة.');
      if (op === 'act' && input.requestId !== undefined &&
          (typeof input.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId)))
        throw problem(400, 'معرّف تأكيد الحركة غير صالح.');
      const requestId = op === 'act' ? input.requestId?.toLowerCase() : undefined;
      const fingerprint = requestId ? hash(JSON.stringify(canonical(action))) : undefined;
      const name = typeof input.name === 'string' ? input.name.trim() : '';
      if ((op === 'create' || op === 'join') && (!name || name.length > 24)) throw problem(400, 'اكتب اسمًا من 1 إلى 24 حرفًا.');
      if(op==='spectate'){
        const code=typeof input.code==='string'?input.code.trim().toUpperCase():'';
        if(code.length!==6||[...code].some(c=>!alphabet.includes(c)))throw problem(400,'كود الغرفة غير صالح.');
        const record=await store('read',code);
        if(!record)throw problem(404,'الغرفة غير موجودة أو انتهت.');
        // Public board only: no participant token, choices, hand or secret ledger.
        const view=engine.view(record.state,{id:'spectator',name:'شاشة العرض'});
        return res.status(200).json({code,state:{phase:view.phase,mode:view.mode,cycle:view.cycle,cycles:view.cycles,
          plannedCycles:view.plannedCycles,formatLabel:view.formatLabel,swapRuleLabel:view.swapRuleLabel,turn:view.turn,
          districtMode:view.districtMode,districtLimit:view.districtLimit,deckProfile:view.deckProfile,
          lap:view.lap,laps:view.laps,closing:view.closing,bonusCount:view.bonusCount,nextTurn:view.nextTurn,
          parallel:view.parallel,rallyInterval:view.rallyInterval,untilRally:view.untilRally,
          deckCount:view.deckCount,moves:view.moves,players:view.players,notice:view.notice,pending:view.pending,
          results:view.results,ledger:view.phase==='finished'?view.ledger:undefined,activity:view.activity,serverNow:view.serverNow,
          turnAt:view.turnAt,moveDeadline:view.moveDeadline,nextAt:view.nextAt,paused:view.paused}});
      }
      const token = op === 'create' || op === 'join' ? randomBytes(32).toString('hex') : input.token;
      if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw problem(401, 'ارجع للغرفة باستخدام جلسة دخولك.');
      const id = hash(token);
      if (op === 'create') {
        const mode = input.mode ?? 'human';
        if (mode !== 'auto' && mode !== 'human') throw problem(400, 'اختر نوع الحكم.');
        const actor = { id, name, role: mode === 'auto' ? 'player' : 'judge', seenAt: Date.now() };
        const state = mode === 'auto'
          ? { phase: 'lobby', mode, judge: { id: 'auto', name: 'الحكم الآلي', role: 'judge', auto: true },
              host: { id, name }, players: [actor] }
          : { phase: 'lobby', mode, judge: actor, players: [] };
        state.format='standard'; state.swapRule='balanced'; state.districtMode='undecided'; state.dealRule='balanced'; state.deckProfile='balanced';
        engine.normalize(state);
        for (let attempt = 0; attempt < 5; attempt++) {
          const code = Array.from({length: 6}, () => alphabet[randomInt(alphabet.length)]).join('');
          if (await store('create', code, null, state)) return res.status(201).json({ code, token, state: engine.view(state, actor) });
        }
        throw problem(503, 'تعذّر إنشاء الغرفة. جرّب مرة ثانية.');
      }
      const code = typeof input.code === 'string' ? input.code.trim().toUpperCase() : '';
      if (code.length !== 6 || [...code].some(c => !alphabet.includes(c))) throw problem(400, 'تأكد من كود الغرفة.');
      const emote = op === 'act' && action?.type === 'emote';
      const sameOffer = op === 'act' && ['accept', 'intervene'].includes(action?.type) && typeof action.offer === 'string';
      const taggedResponse = op === 'act' && action?.type === 'respond' && typeof action.response === 'string' &&
        typeof action.side === 'string' && Number.isInteger(action.step);
      let retryGameRevision, initialDraft;
      // A group may scan the same QR or reserve districts at once. Stagger
      // conflicting writes and always recheck eligibility on the latest lobby.
      const reserving = op === 'act' && action.type === 'districts';
      // A rally accepts twelve independent private picks against the same
      // pending id. Retry a simultaneous write only inside that exact window.
      const rallyWrite=op==='act'&&['rally','rallyMove','rallyPass'].includes(action.type)&&typeof action.pendingId==='string';
      const burstWrite = op === 'join' || reserving || rallyWrite;
      const retryDeadline = Date.now() + 9000;
      for (let attempt = 0; burstWrite ? Date.now() < retryDeadline : attempt < 5; attempt++) {
        if (burstWrite && attempt) {
          const delay = randomInt(15, Math.min(600, 60 * attempt));
          await new Promise(resolve => setTimeout(resolve, delay));
        }
        const record = await store('read', code);
        if (!record) throw problem(404, 'الغرفة غير موجودة أو انتهت.');
        const state = record.state;
        const gameRevision = state.gameRevision ?? 0;
        const members = state.mode === 'auto' ? state.players : [state.judge, ...state.players];
        let actor;
        if (op === 'join') {
          if (state.phase !== 'lobby') throw problem(409, 'المباراة بدأت.');
          if (state.districtMode==='manual') throw problem(409, 'بدأ اختيار المناطق. اطلب من صاحب الغرفة إعادة فتح الانتظار.');
          if (members.some(player => player.name === name)) throw problem(409, 'الاسم مستخدم بالغرفة.');
          actor = { id, name, role: 'player', seenAt: Date.now() };
          state.players.push(actor);
        } else {
          actor = members.find(player => player.id === id);
          if (!actor) throw problem(401, 'جلسة دخولك غير صالحة.');
          let normalized = engine.normalize(state);
          // Share only coarse connectivity, and throttle writes so presence does
          // not compete with game moves on every poll.
          if(actor.role==='player' && Date.now()-(actor.seenAt??0)>=20000){
            actor.seenAt=Date.now();normalized=true;
          }
          const receipt = requestId && state.actionReceipts?.find(item => item.actor === id && item.id === requestId);
          if (receipt && receipt.fingerprint !== fingerprint) throw problem(409, 'هذا التأكيد مستخدم لحركة مختلفة. حدّث الطاولة.');
          // Only an initial reservation can cross an unrelated revision. Never
          // replace a newer pick, or replay a pick after the host reopened entry.
          if (reserving && attempt === 0 && !actor.districts?.length) initialDraft = state.districtDraft;
          const sameDraft = initialDraft && state.phase === 'lobby' && state.districtMode === 'manual' &&
            state.districtDraft === initialDraft && !actor.districts?.length;
          const concurrentAid = taggedResponse && retryGameRevision !== undefined && gameRevision === retryGameRevision + 1;
          const sameRally=rallyWrite&&state.pending?.kind==='rally'&&action.pendingId===state.pending.id;
          if (!receipt && retryGameRevision !== undefined && retryGameRevision !== gameRevision && !concurrentAid && !sameDraft && !sameRally)
            throw problem(409, 'تغيّرت حالة الغرفة. حدّث الطاولة وجرّب الحركة مرة ثانية.');
          if (engine.tick(state)) {
            state.gameRevision = gameRevision + 1;
            if (!await store('write', code, record.revision, state)) continue;
            normalized = false;
            if (receipt) return res.status(200).json({ code, state: engine.view(state, actor) });
            if (emote) continue;
            if (op === 'act') throw problem(409, 'انتهت المهلة. حدّث الطاولة وجرّب الحركة مرة ثانية.');
          }
          if (op === 'get' || receipt) {
            if (normalized && !await store('write', code, record.revision, state)) continue;
            return res.status(200).json({ code, state: engine.view(state, actor) });
          }
          if (!action || typeof action !== 'object' || Array.isArray(action)) throw problem(400, 'الحركة غير صالحة.');
          if (concurrentAid) {
            if (!engine.burnSimultaneousAid(state, actor, action))
              throw problem(409, 'تغيّرت حالة الردود. حدّث الطاولة.');
          } else {
            try {
              if (action.type === 'start') engine.start(state, actor, action);
              else engine.act(state, actor, action);
            } catch (error) {
              throw problem(422, error.message);
            }
          }
          if (requestId) state.actionReceipts = [...(state.actionReceipts ?? []),
            { id: requestId, actor: id, fingerprint, at: Date.now() }].slice(-64);
        }
        if (!emote) state.gameRevision = gameRevision + 1;
        if (await store('write', code, record.revision, state)) {
          return res.status(200).json({ code, ...(op === 'join' ? { token } : {}), state: engine.view(state, actor) });
        }
        // Preserve the original revision for an eligible aid submitted with another aid.
        if (op === 'act' && !sameOffer && !emote) retryGameRevision ??= gameRevision;
      }
      throw problem(409, 'الغرفة مشغولة. جرّب مرة ثانية.');
    } catch (error) {
      if (!error.status) console.error(error);
      return res.status(error.status || 503).json({ error: error.status ? error.message : 'تعذّر الاتصال بالغرفة. جرّب مرة ثانية.' });
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;


