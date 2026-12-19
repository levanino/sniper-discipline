// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const B = C.CHECKLISTS.beginner;
const A = C.CHECKLISTS.advanced;
const FULL_JOURNAL = { followed:'yes', stop: '1.0800', tps: ['1.0900'], entryReason: 'ზონაში დაბრუნება', exitReason: 'EXIT 1', result: '+25', emotion: 'მშვიდი' };

function beginnerRun(setup) {
  let r = C.newRun('beginner', Object.assign({ account: 'demo', instrument: 'EURUSD', session: 'ლონდონი', direction: 'BUY' }, setup));
  B.items.forEach(it => { r.answers[it.id] = it.kind==='risk' ? {balance:'1000',percent:'1',lot:'0.05'} : true; });
  return r;
}
function completedTrade(data, i, opts = {}) {
  const run = C.completeRun(beginnerRun({ instrument: 'EURUSD' }), B, {});
  let res = C.recordFromRun(data, run, B, 'entered', {});
  let d = res.data;
  d = C.updateEntry(d, res.entry.id, { journal: Object.assign({}, FULL_JOURNAL, { result: String(i) }) }).data;
  if (!opts.keepOpen) d = C.closeEntry(d, res.entry.id).data;
  return { data: d, id: res.entry.id };
}
function seed(n) { let d = C.emptyData(); for (let i = 0; i < n; i++) d = completedTrade(d, i).data; return d; }
function advRun(nConf) {
  let r = C.newRun('advanced', { account: 'demo', instrument: 'XAUUSD', session: 'ნიუ-იორკი', direction: 'SELL' });
  r.answers = { news: true, candle_mark: true, risk: {balance:'1000',percent:'1',lot:'0.05'},
    tf: { walked: true, market: 'trend', phase: 'impulse', screener: true },
    sniperlator: { osc: true, trendBar: true }, conf: {} };
  const opts = [['level', {}], ['pivot', {}], ['bands', {}], ['candle', { color: 'red' }], ['scorecard', { color: 'red', score: '7' }], ['ema_color', { color: 'red' }], ['ema_sr', {}]];
  opts.slice(0, nConf).forEach(([id, extra]) => { r.answers.conf[id] = Object.assign({ on: true }, extra); });
  return r;
}

test('every checklist item starts unchecked', () => {
  const r = C.newRun('beginner');
  assert.deepEqual(r.answers, {});
  const v = C.validateRun(r, B);
  assert.equal(v.ok, false);
  assert.equal(v.done, 0);
});

test('one unchecked beginner item blocks completion and entry, and names what is missing', () => {
  const r = beginnerRun();
  r.answers.outside = false;
  const v = C.validateRun(r, B);
  assert.equal(v.ok, false);
  assert.deepEqual(v.missing, ['სანთლის დახურვა']);
  assert.throws(() => C.completeRun(r, B, {}));
  assert.throws(() => C.recordFromRun(C.emptyData(), r, B, 'entered', {}));
});

test('entry is re-validated at save time even if run was tampered after completion', () => {
  const done = C.completeRun(beginnerRun(), B, {});
  const tampered = C.clone(done);
  tampered.answers.zone = false; // completedAt still set, as if the button stayed enabled
  assert.throws(() => C.recordFromRun(C.emptyData(), tampered, B, 'entered', {}), /ჩეკლისტი/);
});

test('changing instrument, direction or mode cancels old confirmations; session resets answers', () => {
  const done = C.completeRun(beginnerRun(), B, {});
  for (const [f, v] of [['instrument', 'GBPUSD'], ['direction', 'SELL'], ['mode', 'advanced'], ['session','აზია']]) {
    const res = C.changeSetup(done, f, v);
    assert.equal(res.run.completedAt, null, f);
    assert.deepEqual(res.run.answers, {}, f);
    assert.equal(res.reset, true, f);
  }
  const s = C.changeSetup(done, 'session', 'აზია');
  assert.equal(s.run.completedAt, null);
  assert.equal(C.isRunCompleted(s.run, B), false);
});

test('advanced: only 4 distinct confirmations blocks entry; 5 passes', () => {
  const four = advRun(4);
  assert.equal(C.validateRun(four, A).ok, false);
  assert.throws(() => C.completeRun(four, A, { advancedUnlocked: true }));
  const five = advRun(5);
  assert.equal(C.validateRun(five, A).ok, true);
  assert.ok(C.completeRun(five, A, { advancedUnlocked: true }).completedAt);
});

test('big + small arrow count as ONE confirmation', () => {
  const r = advRun(4);
  r.answers.conf.arrow = { on: true, big: true, small: true, color: 'red' };
  const c = C.countConfirmations(A.items.find(i => i.id === 'conf'), r.answers.conf, 'SELL');
  assert.equal(c.count, 5);
  r.answers.conf.level.on = false;
  assert.equal(C.validateRun(r, A).ok, false, '3 + arrow(big+small) = 4 must still block');
});

test('colour confirmations count only when colour matches direction (red=SELL, blue=BUY)', () => {
  const item = A.items.find(i => i.id === 'conf');
  const ans = { candle: { on: true, color: 'blue' } };
  assert.equal(C.countConfirmations(item, ans, 'SELL').count, 0);
  assert.equal(C.countConfirmations(item, ans, 'BUY').count, 1);
});

test('advanced cannot be completed or recorded while locked', () => {
  const five = advRun(5);
  assert.throws(() => C.completeRun(five, A, { advancedUnlocked: false }), /ჩაკეტილია/);
});

test('double tap on "entered" creates exactly one entry', () => {
  const run = C.completeRun(beginnerRun(), B, {});
  const r1 = C.recordFromRun(C.emptyData(), run, B, 'entered', {});
  const r2 = C.recordFromRun(r1.data, run, B, 'entered', {});
  assert.equal(r1.created, true);
  assert.equal(r2.created, false);
  assert.equal(r2.data.entries.length, 1);
});

test('29/30 keeps advanced locked; the 30th complete entry unlocks it', () => {
  let d = seed(29);
  assert.equal(C.progress(d, C.DEFAULT_CONFIG).counted, 29);
  assert.equal(C.progress(d, C.DEFAULT_CONFIG).unlocked, false);
  // 30th closed but incomplete journal -> still locked
  const run = C.completeRun(beginnerRun(), B, {});
  const res = C.recordFromRun(d, run, B, 'entered', {});
  d = C.closeEntry(res.data, res.entry.id).data;
  let p = C.progress(d, C.DEFAULT_CONFIG);
  assert.equal(p.counted, 29); assert.equal(p.unlocked, false);
  assert.ok(p.evals.find(e => e.id === res.entry.id).reasons.some(r => r.includes('ჟურნალს აკლია')));
  d = C.updateEntry(d, res.entry.id, { journal: FULL_JOURNAL }).data;
  p = C.progress(d, C.DEFAULT_CONFIG);
  assert.equal(p.counted, 30); assert.equal(p.unlocked, true);
});

test('skipped, open, incomplete, test, duplicate and real-account entries do not count', () => {
  let d = C.emptyData();
  const skipRun = beginnerRun();
  d = C.recordFromRun(d, skipRun, B, 'skipped', {}).data;                       // skipped
  d = completedTrade(d, 1, { keepOpen: true }).data;                            // open
  const inc = C.recordFromRun(d, C.completeRun(beginnerRun(), B, {}), B, 'entered', {});
  d = C.closeEntry(inc.data, inc.entry.id).data;                                // closed, journal incomplete
  let t = completedTrade(d, 2); d = C.updateEntry(t.data, t.id, { isTest: true }).data;          // test
  t = completedTrade(d, 3); d = C.updateEntry(t.data, t.id, { markedDuplicate: true }).data;     // duplicate
  const ctx = {advancedUnlocked:true};
  const real = C.recordFromRun(d,C.completeRun(advRun(5),A,ctx),A,'entered',ctx);
  d = C.closeEntry(C.updateEntry(real.data,real.entry.id,{journal:FULL_JOURNAL}).data,real.entry.id).data;           // real account
  // duplicate by runId (e.g. imported copy with new id)
  t = completedTrade(d, 5); d = t.data;
  const copy = C.clone(d.entries.find(e => e.id === t.id)); copy.id = 'trade_copy'; d.entries.push(copy);
  const p = C.progress(d, C.DEFAULT_CONFIG);
  assert.equal(p.counted, 1, 'only the original of the last trade counts');
  const reasons = p.evals.map(e => e.reasons.join('|'));
  assert.ok(reasons[0].includes('გამოტოვებული'));
  assert.ok(reasons[1].includes('ღიაა'));
  assert.ok(reasons[2].includes('ჟურნალს აკლია'));
  assert.ok(reasons[3].includes('სატესტო'));
  assert.ok(reasons[4].includes('დუბლიკატი'));
  assert.ok(reasons[5].includes('დემო'));
  assert.ok(reasons[7].includes('დუბლიკატი'));
});

test('closing is not blocked by an incomplete journal; result 0 and negative are valid', () => {
  const r = C.recordFromRun(C.emptyData(), C.completeRun(beginnerRun(), B, {}), B, 'entered', {});
  assert.doesNotThrow(() => C.closeEntry(r.data, r.entry.id));
  assert.equal(C.parseResult('0'), 0);
  assert.equal(C.parseResult('-12.5'), -12.5);
  assert.equal(C.parseResult('+3,5'), 3.5);
  assert.equal(C.parseResult('abc'), null);
});

test('entry pre-fills chosen fields; result and exit reason are left empty', () => {
  const r = C.recordFromRun(C.emptyData(), C.completeRun(beginnerRun({ instrument: 'gbpusd', direction: 'SELL' }), B, {}), B, 'entered', {});
  const j = r.entry.journal;
  assert.equal(j.instrument, 'GBPUSD'); assert.equal(j.direction, 'SELL'); assert.equal(j.session, 'ლონდონი');
  assert.equal(j.result, ''); assert.equal(j.exitReason, '');
  assert.equal(r.entry.status, 'open');
});

test('a new checklist version does not change an old journal snapshot', () => {
  const r = C.recordFromRun(C.emptyData(), C.completeRun(beginnerRun(), B, {}), B, 'entered', {});
  const oldText = B.items[0].text;
  const saved = JSON.parse(JSON.stringify(r.data));
  // simulate an app update
  B.version = 'beginner-v3'; B.items[0].text = 'ახალი ტექსტი';
  try {
    const e = saved.entries[0];
    assert.equal(e.snapshot.version, 'beginner-v2');
    assert.equal(e.snapshot.items[0].text, oldText);
    const d2 = C.updateEntry(saved, e.id, { journal: FULL_JOURNAL }).data;
    assert.deepEqual(d2.entries[0].snapshot, e.snapshot, 'editing the journal never touches the snapshot');
  } finally { B.version = 'beginner-v2'; B.items[0].text = oldText; }
});

test('data and config survive a reload through storage; threshold stays fixed', () => {
  const mem = {}; const storage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  const d = seed(3);
  C.saveData(storage, d);
  C.saveConfig(storage, { requiredDemoTrades: 3 });
  const d2 = C.loadData(storage); const cfg = C.loadConfig(storage);
  assert.equal(d2.entries.length, 3);
  assert.equal(C.progress(d2, cfg).unlocked, false);
  assert.equal(C.loadConfig({ getItem: () => null }).requiredDemoTrades, 30);
});

test('import merges without duplicating', () => {
  const d = seed(2);
  const m = C.mergeImport(d, { entries: d.entries });
  assert.equal(m.added, 0);
  assert.equal(m.data.entries.length, 2);
});

test('access code: hash check, unlock without 30 trades, revoked id does not unlock', async () => {
  const crypto = require('crypto');
  const salt = '00112233445566778899aabbccddeeff';
  const hash = crypto.pbkdf2Sync('TESTCODE123', Buffer.from(salt, 'hex'), 1000, 32, 'sha256').toString('hex');
  const list = [{ id: 't1', salt, hash, iter: 1000 }];
  assert.equal(await C.verifyAccessCode(' TESTCODE123 ', list), 't1', 'trim outer whitespace');
  assert.equal(await C.verifyAccessCode('wrongcode', list), null);
  const liveId = C.ACCESS_CODES[0].id;
  const p = C.progress(C.emptyData(), { requiredDemoTrades: 30, accessCodeId: liveId });
  assert.equal(p.unlocked, true); assert.equal(p.unlockedByCode, true); assert.equal(p.counted, 0);
  assert.equal(C.progress(C.emptyData(), { requiredDemoTrades: 30, accessCodeId: 'revoked' }).unlocked, false);
  const mem = {}; const st = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  C.saveConfig(st, { requiredDemoTrades: 30, accessCodeId: liveId });
  assert.equal(C.loadConfig(st).accessCodeId, liveId, 'unlock survives reload');
});
test('manual lot, decimal comma and risk budget',()=>{
 const r=beginnerRun();
 assert.equal(C.validateRun(r,B).done,6);
 assert.equal(C.riskAmount(r.answers.risk),'10.00');
 for(const v of ['','0','-1','0.0','foo','Infinity','1e2']){
  r.answers.risk.lot=v;
  assert.throws(()=>C.completeRun(r,B,{}));
 }
 r.answers.risk.lot='0,02';
 assert.equal(C.validateRun(r,B).ok,true);
 r.answers.risk.percent='101';
 assert.equal(C.validateRun(r,B).ok,false);
});
test('mode selects the account and clears answers in both directions',()=>{
 const r = beginnerRun({account:'real'});
 assert.equal(r.setup.account,'demo');
 assert.equal(C.changeSetup(r,'account','real').run.setup.account,'demo');
 const a=C.changeSetup(r,'mode','advanced').run;
 assert.equal(a.setup.account,'real');
 assert.deepEqual(a.answers,{});
 const b=C.changeSetup(advRun(5),'mode','beginner').run;
 assert.equal(b.setup.account,'demo');
 assert.deepEqual(b.answers,{});
});
test('account cannot be relabelled on a journal entry or mismatched on completion',()=>{
 const a=advRun(5), ctx={advancedUnlocked:true};
 const rec=C.recordFromRun(C.emptyData(),C.completeRun(a,A,ctx),A,'entered',ctx);
 assert.equal(C.updateEntry(rec.data,rec.entry.id,{account:'demo'}).entry.account,'real');
 a.setup.account='demo';
 assert.throws(()=>C.completeRun(a,A,ctx));
});
test('journal uses Tbilisi date and carries setup and risk',()=>{
 const r=C.completeRun(beginnerRun(),B,{now:'2026-12-19T21:00Z'});
 const e=C.recordFromRun(C.emptyData(),r,B,'entered',{now:'2026-12-19T21:02Z'}).entry;
 assert.equal(e.journal.date,'2026-12-20');
 assert.ok(e.journal.entryReason);
 assert.equal(e.snapshot.answers.risk.lot,'0.05');
});
test('optional prices, legacy records and discipline',()=>{
 const j={...completedTrade(C.emptyData(),1).data.entries[0].journal};
 delete j.formVersion; delete j.followed;
 assert.deepEqual(C.journalMissing(j),[]);
 j.formVersion=2;j.stop='';j.tps=[''];
 assert.deepEqual(C.journalMissing(j),['წესების დაცვა']);
 j.followed='no';assert.deepEqual(C.journalMissing(j),[]);
 j.stop='abc';j.tps=['-1'];assert.equal(C.journalMissing(j).length,2);
});
test('outcome sign and break even',()=>{
 assert.equal(C.outcomePatch('LOSS','2,5').result,'-2.5');
 assert.equal(C.outcomePatch('BE','19').result,'0');
 assert.equal(C.outcomePatch('WIN','12').result,'12');
 assert.equal(C.outcomePatch('LOSS','-5').result,'');
});
test('summary separates accounts and ignores test, open and duplicate records',()=>{
 const a=[10,-3,0,100,100,100,100].map((result,id)=>({id,account:'demo',status:'closed',journal:{result}}));
 a[0].journal.followed='yes';a[1].journal.followed='no';
 a[3].account='real';a[4].status='open';a[5].markedDuplicate=true;a[6].isTest=true;
 assert.deepEqual(C.journalStats(a,'demo'),{total:3,wins:1,losses:1,be:1,net:7,followed:1,rated:2});
 assert.equal(C.journalStats(a,'real').total,1);
});
