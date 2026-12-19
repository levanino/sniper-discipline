/*
 * Sniper Discipline — core logic (no DOM).
 * Works in the browser (window.SDCore) and in Node (require) for tests.
 * The app never talks to a broker and never sends orders: "entered" only
 * records the user's own confirmation in the local journal.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SDCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DATA_KEY = 'sniperDiscipline.data';
  var CONFIG_KEY = 'sniperDiscipline.config';
  var SCHEMA_VERSION = 1;
  var DEFAULT_CONFIG = { requiredDemoTrades: 30 };

  // Access codes that unlock the advanced checklist without the demo threshold.
  // Only salted PBKDF2-SHA256 hashes are stored here — never the codes.
  // To revoke a code, delete its line; devices unlocked with it lock again.
  var ACCESS_CODES = [
    { id: 'c4', salt: '3140e87e1be43d5bec2d9ad9dda89485', hash: 'e1db18c6d090b53c6e64f619939b7fefdee8cecdbf9465235eaeab002b5f895a', iter: 150000 }
  ];

  var SESSIONS = ['აზია', 'ლონდონი', 'ნიუ-იორკი', 'ლონდონი + ნიუ-იორკი', 'სხვა'];

  // ---------------------------------------------------------------------
  // Checklist definitions (versioned). Journal entries keep their own copy.
  // ---------------------------------------------------------------------
  var CHECKLISTS = {
    beginner: {
      id: 'beginner',
      version: 'beginner-v2',
      title: 'დამწყები',
      subtitle: 'შესვლის 6 პირობა',
      items: [
        { id: 'news', kind: 'check', title: 'მაღალი გავლენის სიახლეები',
          text: 'Forex Factory-ზე ხელით შევამოწმე წითლად მონიშნული სიახლეები. სიახლემდე და მის შემდეგ 30–60 წუთის განმავლობაში არ ვვაჭრობ.',
          hint: 'აპი კალენდარს თვითონ არ ამოწმებს — ეს შენი ხელით დადასტურებაა.' },
        { id: 'scorecard', kind: 'check', title: 'Scorecard',
          text: 'Scorecard გამოჩნდა და ემთხვევა ჩემს მიმართულებას.' },
        { id: 'outside', kind: 'check', title: 'სანთლის დახურვა', text: 'სანთელი ზონის გარეთ დაიხურა.' },
        { id: 'zone', kind: 'check', title: 'ფასის დაბრუნება', text: 'დახურვის შემდეგ ფასი ზონაში დაბრუნდა.', hint: 'თუ ფასი არ დაბრუნდა, გამოტოვე გარიგება.' },
        { id: 'inv_exit', kind: 'check', title: 'INV და EXIT',
          text: 'ვიყენებ Sniper Pro-ს მიერ მითითებულ INV და EXIT დონეებს.' },
        { id: 'risk', kind: 'risk', title: 'რისკის მართვა', text: 'ჩაწერე წინასწარ გამოთვლილი ლოტი. აპი მის სისწორეს არ ამოწმებს.' }
      ]
    },
    advanced: {
      id: 'advanced',
      version: 'advanced-v2',
      title: 'მოწინავე',
      subtitle: 'ბაზრის კონტექსტი, ჩარტის დადასტურებები და რისკი',
      minConfirmations: 5,
      items: [
        { id: 'news', kind: 'check', title: 'მაღალი გავლენის სიახლეები',
          text: 'ხელით შევამოწმე, არის თუ არა მაღალი გავლენის სიახლე.',
          hint: 'აპი კალენდარს თვითონ არ ამოწმებს.' },
        { id: 'tf', kind: 'tf', title: 'ანალიზი დიდი ტაიმფრეიმიდან პატარაზე',
          text: 'D1 → H1 → M15 → M5. ბაზარი კონსოლიდაციაშია თუ ტრენდში? თუ ტრენდშია, იმპულსია თუ უკუსვლა? გადაამოწმე Trend Screener-ზე.' },
        { id: 'conf', kind: 'confirmations', title: 'ჩარტზე 5–7 დადასტურება',
          text: 'მონიშნე მინიმუმ 5 დამოუკიდებელი დადასტურება ერთსა და იმავე არეში, არჩეული მიმართულებით. Scorecard არჩევითია.',
          options: [
            { id: 'level', label: 'დონე', text: 'ფასმა საკვანძო დონეზე რეაქცია აჩვენა' },
            { id: 'pivot', label: 'Pivot', text: 'Pivot-ის მხარდაჭერა ან წინააღმდეგობა ემთხვევა ამ დონეს' },
            { id: 'bands', label: 'Reversal Bands', text: 'ფასი აისხლიტა რევერსალის ზოლიდან' },
            { id: 'candle', label: 'სანთელი', text: 'სანთლის ფერი', color: true },
            { id: 'arrow', label: 'ისარი', text: 'ისარი — დიდი და პატარა ერთად ერთ დადასტურებად ითვლება; დიდს მეტი მნიშვნელობა აქვს', color: true, sizes: true },
            { id: 'scorecard', label: 'Scorecard', text: 'Scorecard-ის ფერი და ქულა (მაღალი ქულა მეტ თანხვედრას აჩვენებს)', color: true, score: true },
            { id: 'ema_color', label: 'EMA ფერი', text: 'მოკლევადიანი EMA-ს ფერი', color: true },
            { id: 'ema_sr', label: 'EMA მდებარეობა', text: 'Purple ან Golden EMA-ს მდებარეობა და დახრილობა მხარდაჭერას ან წინააღმდეგობას ადასტურებს' }
          ] },
        { id: 'candle_mark', kind: 'check', title: 'მონიშნე სანთელი',
          text: 'გავავლე შავი ვერტიკალური ხაზი იმ სანთელთან, რომელსაც ვამოწმებ.' },
        { id: 'sniperlator', kind: 'sniperlator', title: 'Sniperlator',
          text: 'შეამოწმე ოსცილატორი და Trend Bar. ლურჯი — BUY, წითელი — SELL. დამატებით დააკვირდი დივერგენციას, წერტილებს, რეტესტიდან ან რევერსალის ზოლიდან ასხლეტას და ღრუბელს.' },
        { id: 'risk', kind: 'risk', title: 'რისკის მართვა', text: 'ჩაწერე წინასწარ გამოთვლილი ლოტი. აპი მის სისწორეს არ ამოწმებს.' }
      ]
    }
  };

  var COLOR_FOR = { BUY: 'blue', SELL: 'red' };

  function clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function nowIso(now) { return (now ? new Date(now) : new Date()).toISOString(); }
  function uid(prefix) {
    var r = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      var a = new Uint32Array(3); crypto.getRandomValues(a);
      r = Array.prototype.map.call(a, function (n) { return n.toString(36); }).join('');
    } else {
      r = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    }
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + r;
  }

  // ---------------------------------------------------------------------
  // Storage
  // ---------------------------------------------------------------------
  function emptyData() { return { schemaVersion: SCHEMA_VERSION, entries: [], draft: null }; }

  function loadData(storage) {
    try {
      var raw = storage.getItem(DATA_KEY);
      if (!raw) return emptyData();
      var d = JSON.parse(raw);
      if (!d || !Array.isArray(d.entries)) return emptyData();
      if (!('draft' in d)) d.draft = null;
      return d;
    } catch (e) { return emptyData(); }
  }
  function saveData(storage, data) { storage.setItem(DATA_KEY, JSON.stringify(data)); }

  function loadConfig(storage) {
    var c = clone(DEFAULT_CONFIG);
    try {
      var raw = storage.getItem(CONFIG_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p.accessCodeId === 'string') { c.accessCodeId = p.accessCodeId; c.accessCodeAt = p.accessCodeAt || null; }
      }
    } catch (e) { /* keep default */ }
    return c;
  }
  function saveConfig(storage, cfg) {
    var out = clone(DEFAULT_CONFIG);
    if (cfg.accessCodeId) { out.accessCodeId = cfg.accessCodeId; out.accessCodeAt = cfg.accessCodeAt || null; }
    storage.setItem(CONFIG_KEY, JSON.stringify(out));
  }

  // ---------------------------------------------------------------------
  // Checklist run (the "draft" pre-trade checklist)
  // ---------------------------------------------------------------------
  function accountFor(mode) { return mode === 'advanced' ? 'real' : 'demo'; }

  function newRun(mode, setup) {
    var s = setup || {};
    return {
      runId: uid('run'), rulesVersion: 2,
      mode: mode || 'beginner',
      setup: { account: accountFor(mode), instrument: s.instrument || '', session: s.session || '', direction: s.direction || '' },
      answers: {},
      startedAt: nowIso(),
      completedAt: null,
      completedSig: null
    };
  }

  function runSignature(run, def) {
    return JSON.stringify({ m: run.mode, v: def.version, s: run.setup, a: run.answers });
  }

  // Setup field changes. Instrument, direction or mode reset all
  // confirmations; any change cancels a completed checklist.
  function changeSetup(run, field, value) {
    var r = clone(run);
    var before = field === 'mode' ? r.mode : r.setup[field];
    if (before === value) return { run: r, reset: false, uncompleted: false };
    var hadAnswers = Object.keys(r.answers).length > 0;
    var wasCompleted = !!r.completedAt;
    if (field === 'account') return {run:r, reset:false, uncompleted:false};
    if (field === 'mode') { r.mode = value; r.setup.account = accountFor(value); } else r.setup[field] = value;
    var resetsAnswers = ['mode','instrument','direction','session','account'].includes(field);
    if (resetsAnswers) r.answers = {};
    r.completedAt = null; r.completedSig = null;
    return { run: r, reset: resetsAnswers && hadAnswers, uncompleted: wasCompleted };
  }

  function isColorOk(color, direction) { return !!direction && color === COLOR_FOR[direction]; }

  function countConfirmations(item, answer, direction) {
    var a = answer || {};
    var details = item.options.map(function (o) {
      var v = a[o.id] || {};
      var d = { id: o.id, label: o.label, on: !!v.on, counted: false, problem: '' };
      if (!v.on) return d;
      if (o.sizes && !v.big && !v.small) { d.problem = 'მიუთითე ისრის ზომა'; return d; }
      if (o.color) {
        if (!v.color) { d.problem = 'მიუთითე ფერი'; return d; }
        if (!isColorOk(v.color, direction)) { d.problem = 'ფერი არ ემთხვევა ' + (direction || 'მიმართულებას'); return d; }
      }
      d.counted = true;
      return d;
    });
    var count = details.filter(function (d) { return d.counted; }).length;
    return { count: count, details: details };
  }

  function riskAmount(a) {
    function positive(v) {
      var raw = String(v).trim().replace(',', '.');
      var n = Number(raw);
      return /^(?:\d+\.?\d*|\.\d+)$/.test(raw) && Number.isFinite(n) && n > 0 ? n : 0;
    }
    a = a || {};
    var percent = positive(a.percent);
    var amount = positive(a.balance) * (percent / 100);
    if (!Number.isFinite(amount) || percent > 100 || amount < 0.01) return null;
    return amount.toFixed(2);
  }

  function itemStatus(item, answers, setup, def) {
    var a = answers[item.id];
    switch (item.kind) {
      case 'risk': {
        if (!riskAmount(a)) return {ok:false, missing:'შეამოწმე დეპოზიტი და რისკის პროცენტი'};
        var lot = String(a.lot).trim().replace(',', '.');
        return /^(?:[0-9]+[.]?[0-9]*|[.][0-9]+)$/.test(lot) && Number.isFinite(+lot) && +lot > 0
          ? {ok:true} : {ok:false, missing:'ჩაწერე ლოტი'};
      }
      case 'check':
        return a === true ? { ok: true } : { ok: false, missing: item.title };
      case 'tf': {
        var t = a || {};
        var miss = [];
        if (!t.walked) miss.push('ტაიმფრეიმების გავლა D1 → H1 → M15 → M5');
        if (!t.market) miss.push('ბაზრის მდგომარეობა');
        if (t.market === 'trend' && !t.phase) miss.push('იმპულსი თუ უკუსვლა');
        if (!t.screener) miss.push('Trend Screener-ზე გადამოწმება');
        return miss.length ? { ok: false, missing: item.title + ': ' + miss.join(', ') } : { ok: true };
      }
      case 'confirmations': {
        var c = countConfirmations(item, a, setup.direction);
        var min = def.minConfirmations || 5;
        if (!setup.direction) return { ok: false, missing: item.title + ': ჯერ აირჩიე BUY ან SELL', count: c.count };
        return c.count >= min ? { ok: true, count: c.count }
          : { ok: false, count: c.count, missing: item.title + ': ' + c.count + ' / ' + min + ' განსხვავებული დადასტურება' };
      }
      case 'sniperlator': {
        var s = a || {};
        var m = [];
        if (!s.osc) m.push('ოსცილატორი');
        if (!s.trendBar) m.push('Trend Bar');
        return m.length ? { ok: false, missing: item.title + ': ' + m.join(', ') } : { ok: true };
      }
    }
    return { ok: false, missing: item.title };
  }

  function validateRun(run, def) {
    var missing = [];
    var s = run.setup || {};
    if (!s.instrument || !String(s.instrument).trim()) missing.push('ინსტრუმენტი');
    if (!s.session) missing.push('სესია');
    if (s.direction !== 'BUY' && s.direction !== 'SELL') missing.push('მიმართულება BUY / SELL');
    if (run.mode !== def.id || s.account !== accountFor(run.mode)) missing.push('ანგარიში');
    var done = 0;
    var statuses = {};
    def.items.forEach(function (it) {
      var st = itemStatus(it, run.answers || {}, s, def);
      statuses[it.id] = st;
      if (st.ok) done++; else missing.push(st.missing);
    });
    return { ok: missing.length === 0, done: done, total: def.items.length, missing: missing, statuses: statuses };
  }

  // Marks the run as completed — only if every required condition holds.
  function completeRun(run, def, ctx) {
    if (run.mode === 'advanced' && !(ctx && ctx.advancedUnlocked)) throw new Error('მოწინავე ჩეკლისტი ჯერ ჩაკეტილია');
    var v = validateRun(run, def);
    if (!v.ok) throw new Error('ჩეკლისტი არ არის შევსებული: ' + v.missing.join('; '));
    var r = clone(run);
    r.completedAt = nowIso(ctx && ctx.now);
    r.completedSig = runSignature(r, def);
    return r;
  }

  function isRunCompleted(run, def) {
    return !!(run && run.completedAt && run.completedSig === runSignature(run, def) && validateRun(run, def).ok);
  }

  function makeSnapshot(run, def, passed, at) {
    var conf = null;
    def.items.forEach(function (it) {
      if (it.kind === 'confirmations') conf = countConfirmations(it, run.answers[it.id], run.setup.direction);
    });
    return {
      checklistId: def.id,
      version: def.version,
      title: def.title,
      items: clone(def.items),            // texts frozen as they were at entry time
      minConfirmations: def.minConfirmations || null,
      setup: clone(run.setup),
      answers: clone(run.answers),
      confirmations: conf,
      passed: !!passed,
      startedAt: run.startedAt,
      completedAt: run.completedAt || null,
      recordedAt: at
    };
  }

  // Records the user's confirmed entry (or skip) in the journal.
  // Re-validates here — never trusts a disabled button alone.
  // Idempotent per runId: a double tap returns the existing entry.
  function recordFromRun(data, run, def, kind, ctx) {
    ctx = ctx || {};
    var existing = data.entries.find(function (e) { return e.runId === run.runId; });
    if (existing) return { data: data, entry: existing, created: false };
    var at = nowIso(ctx.now);
    var passed = isRunCompleted(run, def);
    if (kind === 'entered') {
      if (run.mode === 'advanced' && !ctx.advancedUnlocked) throw new Error('მოწინავე ჩეკლისტი ჯერ ჩაკეტილია');
      if (!passed) throw new Error('შესვლის ჩაწერა შეუძლებელია: ჩეკლისტი არ არის დასრულებული ან შეიცვალა');
    } else if (kind !== 'skipped') {
      throw new Error('უცნობი მოქმედება');
    }
    var s = run.setup;
    var entry = {
      id: uid('trade'),
      runId: run.runId,
      status: kind === 'entered' ? 'open' : 'skipped',
      mode: run.mode,
      account: s.account,
      isTest: false,
      markedDuplicate: false,
      createdAt: at,
      updatedAt: at,
      enteredAt: kind === 'entered' ? at : null,
      closedAt: null,
      journal: {
        date: new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tbilisi'}).format(new Date(at)),
        formVersion: 2, followed: '', outcome: '', amount: '',
        session: s.session || '',
        instrument: (s.instrument || '').trim().toUpperCase(),
        direction: s.direction || '',
        stop: '',
        tps: [''],
        entryReason: kind === 'entered' ? (run.mode === 'beginner' ? 'Scorecard და ზონაში დაბრუნება' : countConfirmations(def.items.find(function(i){return i.id === 'conf';}),run.answers.conf,s.direction).details.filter(function(d){return d.counted;}).map(function(d){return d.label;}).join(', ')) : '',
        exitReason: '',
        result: '',
        emotion: ''
      },
      snapshot: makeSnapshot(run, def, passed, at)
    };
    var d = clone(data);
    d.entries.push(entry);
    d.draft = null;
    return { data: d, entry: entry, created: true };
  }

  var JOURNAL_FIELDS = ['followed', 'outcome', 'amount', 'date', 'session', 'instrument', 'direction', 'stop', 'tps', 'entryReason', 'exitReason', 'result', 'emotion'];

  function updateEntry(data, id, patch, ctx) {
    var d = clone(data);
    var e = d.entries.find(function (x) { return x.id === id; });
    if (!e) throw new Error('ჩანაწერი ვერ მოიძებნა');
    if (patch.journal) {
      JOURNAL_FIELDS.forEach(function (k) {
        if (k in patch.journal) e.journal[k] = clone(patch.journal[k]);
      });
    }
    ['isTest', 'markedDuplicate'].forEach(function (k) { if (k in patch) e[k] = !!patch[k]; });
    e.updatedAt = nowIso(ctx && ctx.now);
    // e.snapshot is never touched here.
    return { data: d, entry: e };
  }

  // Closing is never blocked by an incomplete journal.
  function closeEntry(data, id, ctx) {
    var d = clone(data);
    var e = d.entries.find(function (x) { return x.id === id; });
    if (!e) throw new Error('ჩანაწერი ვერ მოიძებნა');
    if (e.status !== 'open') throw new Error('მხოლოდ ღია გარიგება იხურება');
    e.status = 'closed';
    e.closedAt = nowIso(ctx && ctx.now);
    e.updatedAt = e.closedAt;
    return { data: d, entry: e };
  }

  function reopenEntry(data, id, ctx) {
    var d = clone(data);
    var e = d.entries.find(function (x) { return x.id === id; });
    if (!e || e.status !== 'closed') throw new Error('მხოლოდ დახურული გარიგება იხსნება');
    e.status = 'open'; e.closedAt = null; e.updatedAt = nowIso(ctx && ctx.now);
    return { data: d, entry: e };
  }

  function parseResult(v) {
    if (v === null || v === undefined) return null;
    var s = String(v).trim().replace(',', '.').replace(/\s/g, '');
    if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return null;
    return Number.isFinite(+s) ? +s : null;
  }

  function outcomePatch(outcome, amount) {
    var n = parseResult(amount);
    return {outcome:outcome, amount:outcome==='BE'?'':amount, result:outcome==='BE'?'0':
      (['WIN','LOSS'].includes(outcome) && n>0 ? String(outcome==='WIN'?n:-n) : '')};
  }

  function journalStats(entries, account) {
    var s={wins:0, losses:0, be:0, net:0, rated:0, followed:0, total:0};
    var seen=new Set();
    entries.forEach(function(e){
      var n=parseResult(e.journal.result), key=e.runId||e.id;
      if(e.account!==account || e.status!=='closed'||e.isTest||e.markedDuplicate||n===null||seen.has(key)) return;
      seen.add(key); s.total++; s.net+=n;
      s[n>0?'wins':n<0?'losses':'be']++;
      if(['yes','no'].includes(e.journal.followed)) s.rated++;
      if(e.journal.followed==='yes') s.followed++;
    });
    return s;
  }

  function journalMissing(j) {
    var m = [];
    var blank = function (x) { return x === null || x === undefined || String(x).trim() === ''; };
    if (blank(j.date)) m.push('თარიღი');
    if (blank(j.session)) m.push('სესია');
    if (blank(j.instrument)) m.push('ინსტრუმენტი');
    if (j.direction !== 'BUY' && j.direction !== 'SELL') m.push('BUY / SELL');
    if (j.formVersion === 2) {
      if (!['yes','no'].includes(j.followed)) m.push('წესების დაცვა');
      if (!blank(j.stop) && !(parseResult(j.stop) > 0)) m.push('შეასწორე SL');
      if ((j.tps || []).some(function(v){return !blank(v) && !(parseResult(v)>0);})) m.push('შეასწორე TP');
    } else {
    if (blank(j.stop)) m.push('სტოპი');
    if (!Array.isArray(j.tps) || !j.tps.some(function (t) { return !blank(t); })) m.push('მინიმუმ ერთი TP');
    }
    if (blank(j.entryReason)) m.push('შესვლის მიზეზი');
    if (blank(j.exitReason)) m.push('გამოსვლის მიზეზი');
    if (parseResult(j.result) === null) m.push('შედეგი $ (+/− ან 0)');
    if (blank(j.emotion)) m.push('ემოცია');
    return m;
  }

  function snapshotPassedBeforeEntry(e) {
    var s = e.snapshot;
    return !!(s && s.passed && s.completedAt && e.enteredAt && s.completedAt <= e.enteredAt);
  }

  // Why an entry does / doesn't count toward the demo threshold.
  function evaluateEntries(data) {
    var seenRuns = {};
    var seenIds = {};
    return data.entries.map(function (e) {
      var reasons = [];
      var dup = (e.runId && seenRuns[e.runId]) || seenIds[e.id];
      if (e.runId) seenRuns[e.runId] = true;
      seenIds[e.id] = true;
      if (e.status === 'skipped') reasons.push('გამოტოვებული');
      else if (e.status === 'open') reasons.push('ღიაა — დახურე გარიგება');
      else if (e.status !== 'closed') reasons.push('დრაფტი');
      if (e.status !== 'skipped') {
        if (e.account !== 'demo' || (e.snapshot && e.snapshot.setup && e.snapshot.setup.account !== 'demo')) reasons.push('არ არის დემო ანგარიში');
        if (e.isTest) reasons.push('სატესტოდ მონიშნული');
        if (e.markedDuplicate || dup) reasons.push('დუბლიკატი');
        if (!snapshotPassedBeforeEntry(e)) reasons.push('ჩეკლისტი არ იყო დადასტურებული შესვლამდე');
        var jm = journalMissing(e.journal || {});
        if (jm.length) reasons.push('ჟურნალს აკლია: ' + jm.join(', '));
      }
      return { id: e.id, counted: reasons.length === 0, reasons: reasons };
    });
  }

  function codeUnlockValid(config) {
    return !!(config && config.accessCodeId && ACCESS_CODES.some(function (c) { return c.id === config.accessCodeId; }));
  }

  function progress(data, config) {
    var evals = evaluateEntries(data);
    var counted = evals.filter(function (x) { return x.counted; }).length;
    var required = (config && config.requiredDemoTrades) || DEFAULT_CONFIG.requiredDemoTrades;
    var byTrades = counted >= required;
    var byCode = codeUnlockValid(config);
    return { counted: counted, required: required, unlocked: byTrades || byCode, unlockedByTrades: byTrades, unlockedByCode: byCode, evals: evals };
  }

  function normalizeCode(code) { return String(code || '').trim(); }
  function hexToBytes(h) { var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
  function bytesToHex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }

  // Resolves to the matching code id, or null. Needs WebCrypto (https or localhost).
  function verifyAccessCode(code, codes) {
    var list = codes || ACCESS_CODES;
    var subtle = (typeof crypto !== 'undefined' && crypto.subtle) || null;
    if (!subtle) return Promise.reject(new Error('კოდის შემოწმება ამ მისამართზე შეუძლებელია (საჭიროა https)'));
    var norm = normalizeCode(code);
    if (norm.length < 6) return Promise.resolve(null);
    var enc = new TextEncoder().encode(norm);
    return subtle.importKey('raw', enc, 'PBKDF2', false, ['deriveBits']).then(function (key) {
      return Promise.all(list.map(function (c) {
        return subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(c.salt), iterations: c.iter }, key, 256)
          .then(function (bits) { return bytesToHex(bits) === c.hash ? c.id : null; });
      }));
    }).then(function (ids) { return ids.filter(Boolean)[0] || null; });
  }

  function mergeImport(data, incoming) {
    if (!incoming || !Array.isArray(incoming.entries)) throw new Error('ფაილის ფორმატი არასწორია');
    var d = clone(data);
    var ids = {}; var runs = {};
    d.entries.forEach(function (e) { ids[e.id] = true; if (e.runId) runs[e.runId] = true; });
    var added = 0;
    incoming.entries.forEach(function (e) {
      if (!e || !e.id || ids[e.id] || (e.runId && runs[e.runId])) return;
      d.entries.push(clone(e)); ids[e.id] = true; if (e.runId) runs[e.runId] = true; added++;
    });
    return { data: d, added: added };
  }

  return {
    DATA_KEY: DATA_KEY, CONFIG_KEY: CONFIG_KEY, DEFAULT_CONFIG: DEFAULT_CONFIG,
    CHECKLISTS: CHECKLISTS, SESSIONS: SESSIONS, COLOR_FOR: COLOR_FOR,
    accountFor: accountFor, riskAmount: riskAmount, clone: clone, uid: uid,
    emptyData: emptyData, loadData: loadData, saveData: saveData, loadConfig: loadConfig, saveConfig: saveConfig,
    newRun: newRun, changeSetup: changeSetup, validateRun: validateRun, completeRun: completeRun,
    isRunCompleted: isRunCompleted, countConfirmations: countConfirmations, runSignature: runSignature,
    recordFromRun: recordFromRun, updateEntry: updateEntry, closeEntry: closeEntry, reopenEntry: reopenEntry,
    journalStats:journalStats, outcomePatch:outcomePatch, journalMissing: journalMissing, parseResult: parseResult, evaluateEntries: evaluateEntries,
    progress: progress, mergeImport: mergeImport,
    ACCESS_CODES: ACCESS_CODES, verifyAccessCode: verifyAccessCode, normalizeCode: normalizeCode
  };
});
