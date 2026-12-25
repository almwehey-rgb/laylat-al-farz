'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../lib/engine.cjs');
const tv = {id:'spectator', name:'شاشة العرض'};
const vote = (id, value) => ({id, key:'vote', value});
function table(mode = 'auto', swapRule = 'balanced') {
  const players = ['سعد','بدر','أحمد'].map((name, i) => ({id:'p'+i, name, role:'player'}));
  const judge = {id:'judge', name:'حكم', role:'judge'};
  const s = {phase:'lobby', mode, players, host:players[0], judge, swapRule,
    format:'standard', districtMode:'random', deckProfile:'balanced', dealRule:'balanced'};
  E.normalize(s);
  E.start(s, mode === 'auto' ? players[0] : judge, {first:'p0', judgeEpoch:s.judgeEpoch});
  for (const player of players) player.hand = [];
  return s;
}
function send(s, actor, type, params = {}) {
  const opt = E.view(s,actor).choices.find(c => c.type === type &&
    (!params.card || c.card === params.card) && c.as === params.as);
  assert(opt, type+' unavailable');
  const {fields, label, description, ...action} = opt;
  E.act(s, actor, {...action, ...params});
}
function hidden(p) {
  assert.equal(p.scoreHidden, true);
  assert(!('boardScore' in p || 'districtBonus' in p));
  for (const r of p.regions) {
    assert(!('score' in r || 'votes' in r));
    assert(Number.isInteger(r.voteCount));
  }
}
test('live board, notices, activity, and host identity do not give away votes or joker values', () => {
  const s = table(), [a,b] = s.players;
  a.hand = [vote('privateCard',137),{key:'joker',id:'j'},{key:'cancel',id:'unplayed'}];
  send(s,a,'play',{card:'privateCard',region:a.regions[0].id});
  send(s,a,'play',{card:'j',as:250,region:a.regions[0].id});
  const mine = E.view(s,a);
  assert.equal(mine.players[0].boardScore,387);
  assert.deepEqual(mine.players[0].regions[0].votes,[137,250]);
  hidden(mine.players[1]);
  for (const actor of [b,tv]) {
    const v = E.view(s,actor);
    assert.deepEqual(v.host,{id:a.id,name:a.name});
    hidden(v.players[0]);
    assert.equal(v.players[0].regions[0].voteCount,2);
    assert(!JSON.stringify(v).includes('unplayed'));
    assert.doesNotMatch(JSON.stringify([v.notice,v.activity]),/137|250|387/);
    assert.equal(v.activity.at(-1).card,'كرت أصوات');
    assert.equal(v.ledger,undefined);
  }
});
test('old saved games sanitize the public feeds on read without altering the source', () => {
  const s = table(), [a,b] = s.players;
  s.notice = 'سعد لعب 137 أصوات';
  s.activity = [
    {id:'a',actor:a,kind:'play',text:'سعد لعب «137 أصوات».',card:'137 أصوات'},
    {id:'b',actor:a,kind:'swap',text:'تم تسجيل البدل · سعد 329، بدر 177 (مكافأة 59 لكل طرف)'},
  ];
  const v = E.view(s,b);
  assert.doesNotMatch(JSON.stringify([v.notice,v.activity]),/137|329|177|59/);
  assert.equal(s.activity[0].card,'137 أصوات');
  s.notice = 'تم تسجيل البدل · 598 لكل طرف';
  assert(!E.view(s,tv).notice.includes('598'));
});
test('judge sees the board, candidates see only their own cycle rows until the final tally', () => {
  const s = table('human'), [a,b,c] = s.players;
  a.regions[0].cards = [vote('v',137),{id:'d',key:'double'},{id:'p',key:'protect'}];
  const rows = [a,b,c].map((p,i) => ({name:p.name,id:p.id,score:274-i}));
  s.results = [{cycle:1,rows}];
  for (const phase of ['playing','intermission']) {
    s.phase = phase;
    const view = E.view(s,b);
    hidden(view.players[0]);
    const r = view.players[0].regions[0];
    assert(r.double && r.protected && r.voteCount === 1);
    assert.deepEqual(view.results[0].rows,[rows[1]]);
    assert.deepEqual(E.view(s,tv).results[0].rows,[]);
    assert.equal(E.view(s,s.judge).players[0].boardScore,274);
    assert.deepEqual(E.view(s,s.judge).results[0].rows,rows);
  }
  s.phase = 'finished';
  for(const actor of [a,b,tv]) {
    const v = E.view(s,actor);
    assert.deepEqual(v.results[0].rows,rows);
    assert.equal(v.ledger.length,3);
    assert.equal(v.players[0].regions[0].score,274);
  }
});
test('secret ledger and hand inspection are private, time-limited and never reveal the open board', () => {
  const s = table(), [a,b,c] = s.players;
  a.regions[0].cards = [vote('open',137)];
  a.points = 67;
  s.entries = [{cycle:1,id:a.id,name:a.name,kind:'بدل',points:67}];
  b.secretUntil = Date.now()+60000;
  b.inspection = {name:a.name,hand:[vote('inspected',120)],until:Date.now()+60000};
  const v = E.view(s,b);
  assert.equal(v.ledger.find(p => p.id === a.id).score,67);
  assert.equal(v.inspection.hand[0].value,120);
  hidden(v.players[0]);
  assert(!('regions' in v.host));
  b.secretUntil = b.inspection.until = Date.now()-1;
  for (const actor of [b,c,tv]) {
    const expired = E.view(s,actor);
    assert.equal(expired.ledger,undefined);
    assert.equal(expired.entries,undefined);
    assert.equal(expired.inspection,undefined);
  }
});
test('neither the offer nor the acceptance options disclose an opponent’s stake or predicted payout', () => {
  for (const rule of ['balanced','classic']) {
    const s = table('auto',rule), [a,b] = s.players;
    a.hand = [{id:'swap',key:'swap'}];
    a.regions[0].cards = [vote('a',120)];
    b.regions[0].cards = [vote('b',250)];
    send(s,a,'play',{card:'swap',region:a.regions[0].id,target:b.id});
    const offers = () => E.view(s,b).choices.find(opt => opt.type === 'accept');
    const original = offers();
    assert(original.description.includes('مخفية'));
    assert(original.fields[0].options[0].label.includes('250'));
    a.regions[0].cards[0].value = 40;
    assert.deepEqual(offers(), original);
    send(s,b,'accept',{region:b.regions[0].id});
    assert.deepEqual([a.points,b.points],rule==='balanced'?[60,270]:[290,290]);
    const v = E.view(s,tv);
    assert.doesNotMatch(v.notice+' '+v.activity.at(-1).text,/60|270|290/);
    assert(v.players[0].regions[0].locked);
    hidden(v.players[0]);
  }
});
test('reflected burn uses face-down choices, fills shortages, stops at target and masks recovered votes', () => {
  const s = table(), [a,b] = s.players;
  a.hand = [{key:'burn100',id:'attack'},{key:'recover',id:'recover'}];
  b.hand = [{key:'reverse',id:'reverse'}];
  b.regions[0].cards = [vote('target',120)];
  a.regions[0].cards = [vote('first',40),vote('second',80),vote('third',250)];
  send(s,a,'play',{card:'attack',target:b.id});
  send(s,b,'respond',{card:'reverse'});
  const burn = E.view(s,b).choices.find(c=>c.type==='burnVotes');
  assert(burn.fields[0].blind);
  for (const opt of burn.fields[0].options) assert.doesNotMatch(opt.label,/40|80|250/);
  assert.throws(()=>send(s,b,'burnVotes',{cards:[]}));
  send(s,b,'burnVotes',{cards:['first']});
  assert.deepEqual(a.regions[0].cards.map(c=>c.value),[250]);
  const v = E.view(s,a);
  assert(v.discard.filter(c=>c.key==='vote').every(c=>!('value' in c || 'id' in c)));
  const recovery = v.choices.find(c=>c.card==='recover').fields[0];
  assert.doesNotMatch(recovery.options.map(o=>o.label).join(' '),/40|80/);
  send(s,a,'play',{card:'recover',from:'first'});
  assert(E.view(s,a).hand.some(c=>c.value===40));
  assert.equal(E.view(s,b).hand.length,0);
});
