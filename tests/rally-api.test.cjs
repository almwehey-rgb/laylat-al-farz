const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createHandler } = require('../api/room.js');

async function rallyTable() {
  let row, conflicts = 0;
  const handle = createHandler(async (op, code, revision, state) => {
    // Simultaneous reads see independent snapshots at the same revision.
    await new Promise(resolve => setImmediate(resolve));
    if (op === 'read') return structuredClone(row);
    if (op === 'write' && row.revision !== revision) {
      conflicts++;
      return false;
    }
    row = { state: structuredClone(state), revision: (revision ?? 0) + 1 };
    return true;
  });
  const request = body => new Promise(resolve => handle({ method: 'POST', body }, {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(data) { resolve({ status: this.code, ...data }); }
  }));
  const host = await request({ op: 'create', name: 'P0', mode: 'auto' });
  assert.equal(host.status, 201);
  const { code } = host;
  const users = [host];
  for (let i = 1; i < 12; i++) {
    const joined = await request({ op: 'join', code, name: 'P' + i });
    assert.equal(joined.status, 200);
    users.push(joined);
  }
  const get = i => request({ op: 'get', code, token: users[i].token });
  const watch = () => request({ op: 'spectate', code });
  const act = (i, action, requestId = randomUUID()) =>
    request({ op: 'act', code, token: users[i].token, action, requestId });
  for (const action of [
    { type: 'setFormat', format: 'quick' },
    { type: 'setDistrictMode', districtMode: 'random' },
    { type: 'start', first: host.state.me }
  ]) assert.equal((await act(0, action)).status, 200);
  const views = await Promise.all(users.map(async (_, i) => (await get(i)).state));
  const picks = views.map(v => {
    assert.equal(v.rallyInterval, 4);
    assert.equal(v.pending.kind, 'rally');
    assert.equal(v.pending.eligible, 12);
    assert.equal(v.hand.reduce((sum, c) => sum + (c.value ?? 0), 0), 200);
    const c = v.choices.find(c => c.type === 'rally' && v.hand.find(h => h.id === c.card)?.key === 'vote');
    assert(c);
    return { type: c.type, card: c.card, region: c.fields[0].options[0].value,
      pendingId: c.pendingId, turnId: c.turnId };
  });
  return { get, watch, act, views, picks, raw: () => row.state, conflicts: () => conflicts };
}

test('all twelve simultaneous rally votes survive revision collisions and resolve exactly once', async () => {
  const { act, get, watch, views, picks, conflicts } = await rallyTable();
  const ids = picks.map(() => randomUUID());
  const results = await Promise.all(picks.map((pick, i) => act(i, pick, ids[i])));
  assert(conflicts() > 0);
  for (const r of results) assert.equal(r.status, 200, r.error);
  assert.deepEqual(results.map(r => r.state.pending?.submitted ?? 12).sort((a, b) => a - b),
    Array.from({ length: 12 }, (_, i) => i + 1));
  const board = (await watch()).state;
  assert.equal(board.pending, null);
  assert.equal(board.turn, views[0].me);
  assert.equal(board.moves, 2);
  assert.equal(board.rallyInterval, 4);
  assert.equal(board.untilRally, 4);
  for (const [i, v] of views.entries()) {
    const p = board.players.find(p => p.id === v.me);
    assert.equal(p.handCount, v.hand.length - 1);
    const vote = v.hand.find(h => h.id === picks[i].card);
    assert.equal(p.scoreHidden, true);
    assert.equal(p.regions.find(r => r.id === picks[i].region).voteCount, 1);
    assert(p.regions.every(r => !('score' in r) && !('votes' in r)));
    const mine = (await get(i)).state;
    const me = mine.players.find(q => q.id === v.me);
    assert.deepEqual(me.regions.flatMap(r => r.votes), [vote.value]);
    assert.deepEqual(me.regions.find(r => r.id === picks[i].region).votes, [vote.value]);
    assert(!mine.hand.some(h => h.id === vote.id));
    assert(mine.players.every(q => q.id === v.me || q.scoreHidden && !('boardScore' in q)));
  }
  assert.equal((await act(0, picks[0], ids[0])).status, 200);
  assert.equal((await act(0, picks[0])).status, 422);
  assert.deepEqual((await watch()).state.players, board.players);
});

test('private rally choices stay hidden, reject forgery and expire without charging absent players', async () => {
  const { act, get, watch, views, picks, raw } = await rallyTable();
  const before = (await watch()).state;
  assert.equal((await act(0, { ...picks[0], region: picks[1].region })).status, 422);
  assert.equal((await act(0, { ...picks[0], card: picks[1].card })).status, 422);
  const id = randomUUID();
  const mine = await act(0, picks[0], id);
  assert.equal(mine.status, 200);
  assert.equal(mine.state.pending.submittedByMe, true);
  assert.equal(mine.state.pending.submitted, 1);
  assert.equal(mine.state.choices.length, 0);
  assert.equal((await act(0, picks[0], id)).state.pending.submitted, 1);
  const pass = { type: 'rallyPass', pendingId: picks[0].pendingId, turnId: picks[0].turnId };
  assert.equal((await act(0, pass, id)).status, 409);
  assert.equal((await act(0, pass)).status, 422);
  assert.equal((await act(1, pass)).status, 200);
  const tv = (await watch()).state;
  assert.equal(tv.hand, undefined);
  assert.equal(tv.choices, undefined);
  for (const v of [tv, (await get(2)).state]) {
    assert.equal(v.pending.submittedByMe, false);
    assert.equal(v.pending.submitted, 2);
    assert.equal(v.pending.deadline, before.pending.deadline);
    assert.deepEqual(v.players, v === tv ? before.players : views[2].players);
    assert.deepEqual(v.activity, before.activity);
    assert(!JSON.stringify(v).includes(picks[0].card));
    assert(!JSON.stringify(v.pending).includes(views[0].me));
    assert(!JSON.stringify(v.pending).includes('"region"'));
  }
  // Force the deadline in storage, without sleeping or faking clocks for concurrent requests.
  raw().players[0].rest = 1;
  raw().pending.deadline = Date.now() - 1;
  assert.equal((await act(2, picks[2])).status, 409);
  const resolved = (await get(0)).state;
  assert.equal(resolved.pending, null);
  assert.equal(resolved.turn, views[0].me);
  assert.equal(resolved.moves, 1);
  assert.equal(resolved.hand.length, views[0].hand.length - 1);
  assert.equal(resolved.players[0].regions.flatMap(r => r.votes).length, 1);
  assert.deepEqual(resolved.players.slice(1), before.players.slice(1));
  const endFour = async () => {
    for (let step = 0; step < 4; step++) {
      const actor = views.findIndex(v => v.me === raw().turn);
      assert.equal((await act(actor, { type: 'end', turnId: raw().turnId })).status, 200);
    }
  };
  let previousId = picks[2].pendingId;
  for (const stage of [2, 3]) {
    await endFour();
    const tvOpening = (await watch()).state;
    const opening = (await get(2)).state;
    assert.equal(opening.pending.stage, stage);
    assert.equal(opening.pending.submitted, 0);
    const next = opening.choices.find(c => c.type === 'rally' && opening.hand.find(h => h.id === c.card)?.key === 'vote');
    assert(next);
    const { pendingId, turnId, card } = next;
    const pick = { type: 'rally', card, region: next.fields[0].options[0].value, pendingId, turnId };
    assert.notEqual(pendingId, previousId);
    assert.equal((await act(2, { ...pick, pendingId: previousId })).status, 422);
    assert.equal((await act(2, pick)).status, 200);
    const hidden = (await watch()).state;
    assert.equal(hidden.pending.submitted, 1);
    assert.equal(hidden.pending.deadline, opening.pending.deadline);
    assert.deepEqual(hidden.players, tvOpening.players);
    assert(!JSON.stringify(hidden).includes(card));
    raw().pending.deadline = Date.now() - 1;
    const after = (await get(2)).state;
    assert.equal(after.pending, null);
    assert.equal(after.players[2].regions.flatMap(r => r.votes).length, stage - 1);
    previousId = pendingId;
  }
});
