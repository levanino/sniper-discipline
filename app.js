/* FOCUS — UI. All data stays in this browser (localStorage). */
(function () {
  'use strict';
  var C = window.SDCore;
  // localStorage with an in-memory fallback (e.g. private mode or sandboxed previews).
  var S = (function () {
    try { var t = '__sd_test__'; window.localStorage.setItem(t, '1'); window.localStorage.removeItem(t); return window.localStorage; }
    catch (e) {
      var mem = {};
      setTimeout(function () { toast('ეს ბრაუზერი მონაცემებს ვერ ინახავს — გადატვირთვისას ჩანაწერები დაიკარგება.'); }, 300);
      return { getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); } };
    }
  })();

  var L = window.FocusLocale;
  L.init(S);
  var data = C.loadData(S);
  var config = C.loadConfig(S);
  var busy = false, showCode = false;
  var codeTries = { n: 0, until: 0 };
  var viewEl = document.getElementById('view');

  var QUICK_INSTRUMENTS = [['XAUUSD', 'ოქრო · XAUUSD'], ['EURUSD', 'EURUSD'], ['NAS100', 'NAS100'], ['GBPJPY', 'GBPJPY']];
  var INSTRUMENTS = ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'NZDUSD', 'EURJPY', 'GBPJPY', 'XAUUSD', 'US30', 'NAS100'];
  var EMOTIONS = ['გაბრაზება', 'მშვიდი', 'თავდაჯერებული', 'მოუთმენელი', 'შიში', 'სიხარბე', 'FOMO', 'დაღლილი', 'გაღიზიანებული'];
  var EXIT_REASONS = ['EXIT 1', 'INV', 'საპირისპირო Scorecard', 'Sniperlator-ის დივერგენცია', 'ხელით დავხურე', 'სხვა'];

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function persist() { C.saveData(S, data); }
  function prog() { return C.progress(data, config); }
  function defFor(mode) { return C.CHECKLISTS[mode]; }
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; L.localize(t); t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }
  function fmtTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    return d.toLocaleDateString(L.dateLocale,{timeZone:'Asia/Tbilisi'}) + ' ' + d.toLocaleTimeString(L.dateLocale, { hour: '2-digit', minute: '2-digit', timeZone:'Asia/Tbilisi' });
  }
  function dirBadge(dir) {
    if (dir === 'BUY') return '<span class="badge buy">▲ BUY</span>';
    if (dir === 'SELL') return '<span class="badge sell">▼ SELL</span>';
    return '<span class="badge notcounted">— მიმართულება</span>';
  }
  var STATUS_TXT = { open: 'ღია', closed: 'დახურული', skipped: 'გამოტოვებული' };

  function getRun() {
    if (data.draft && (!data.draft.rulesVersion || data.draft.setup.account !== C.accountFor(data.draft.mode))) {
      data.draft = C.newRun('beginner', data.draft.setup);

      persist();
    }
    if (!data.draft) {
      data.draft = C.newRun('beginner');
      persist();
    }
    if (data.draft.mode === 'advanced' && !prog().unlocked) {
      data.draft = C.changeSetup(data.draft, 'mode', 'beginner').run;
      persist();
    }
    return data.draft;
  }

  // ------------------------------------------------------------------ routing
  function route() {
    var h = location.hash.replace(/^#\/?/, '');
    var parts = h.split('/');
    return { name: parts[0] || 'checklist', id: parts[1] ? decodeURIComponent(parts[1]) : null };
  }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  function render() {
    var r = route();
    var tab = r.name === 'entry' ? 'journal' : r.name;
    document.querySelectorAll('.tabs a').forEach(function (a) {
      if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var y = window.scrollY;
    var extra = viewEl.querySelector && viewEl.querySelector('details.j-extra[open]');
    if (r.name === 'journal') viewEl.innerHTML = journalView();
    else if (r.name === 'entry') viewEl.innerHTML = entryView(r.id);
    else if (r.name === 'progress') viewEl.innerHTML = progressView();
    else viewEl.innerHTML = checklistView();
    L.localize(viewEl);
    if(render.keepScroll && extra && viewEl.querySelector('details.j-extra')) viewEl.querySelector('details.j-extra').open=true;
    if (render.keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
    render.keepScroll = false;
  }
  function rerender() { render.keepScroll = true; render(); }

  // ------------------------------------------------------------ checklist view
  function checklistView() {
    var run = getRun();
    var p = prog();
    var def = defFor(run.mode);
    var completed = C.isRunCompleted(run, def);
    var s = run.setup;
    var h = '';
    h += '<h1>ვაჭრობამდე</h1><p class="sub">ყველა პუნქტი იწყება მოუნიშნავად. მონიშნე მხოლოდ ის, რაც ნამდვილად შეამოწმე.</p>';

    h += '<section class="card"><h2>რეჟიმი</h2><div class="seg" role="group" aria-label="რეჟიმი">' +
      '<button type="button" data-action="mode" data-value="beginner" aria-pressed="' + (run.mode === 'beginner') + '">დამწყები<span>დემო</span></button>' +
      '<button type="button" data-action="mode" data-value="advanced" aria-pressed="' + (run.mode === 'advanced') + '"' + (p.unlocked ? '' : ' data-locked="true" aria-expanded="' + showCode + '"') + '>' +
      (p.unlocked ? '' : '🔒 ') + 'მოწინავე<span>რეალური</span></button></div>';
    if (!p.unlocked && showCode) h += '<div id="unlock"><p>დემო პროგრესი · ' + p.counted + ' / ' + p.required + ' · დარჩა ' + (p.required-p.counted) + '</p>' + codeFormHtml() + '</div>';
    else if (!p.unlocked) h += '<p class="hint"><a href="#progress">გახსნა · ' + p.counted + ' / ' + p.required + ' დემო გარიგება ან კოდი</a></p>';
    h += '</section>';

    h += '<section class="card"><h2>გარიგება</h2>';
    h += '<label class="field" for="instrument">ინსტრუმენტი / წყვილი</label>' +
      '<div class="seg quick" role="group" aria-label="სწრაფი არჩევა">' + QUICK_INSTRUMENTS.map(function (q) {
        return '<button type="button" data-action="setup" data-field="instrument" data-value="' + q[0] + '" aria-pressed="' + (s.instrument === q[0]) + '">' + esc(q[1]) + '</button>';
      }).join('') + '</div>' +
      '<input id="instrument" type="text" list="instr-list" autocomplete="off" autocapitalize="none" autocorrect="off" placeholder="მაგ. EURUSD" value="' + esc(s.instrument) + '" data-setup-text="instrument">' +
      '<datalist id="instr-list">' + INSTRUMENTS.map(function (i) { return '<option value="' + i + '">'; }).join('') + '</datalist>';
    h += '<label class="field" for="session">სესია</label><select id="session" data-setup-select="session"><option value="">— აირჩიე —</option>' +
      C.SESSIONS.map(function (x) { return '<option value="' + esc(x) + '"' + (x === s.session ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
    h += '<label class="field">მიმართულება</label><div class="seg dir" role="group" aria-label="მიმართულება">' +
      '<button type="button" class="buy" data-action="setup" data-field="direction" data-value="BUY" aria-pressed="' + (s.direction === 'BUY') + '">▲ BUY · ყიდვა</button>' +
      '<button type="button" class="sell" data-action="setup" data-field="direction" data-value="SELL" aria-pressed="' + (s.direction === 'SELL') + '">▼ SELL · გაყიდვა</button></div>';
    h += '<p class="hint">პარამეტრის შეცვლა ჩეკლისტს თავიდან იწყებს.</p></section>';

    if (run.mode === 'beginner') h += trainingBox();

    h += '<section class="card"><h2>' + esc(def.title) + '</h2><p class="sub">' + esc(def.subtitle) + '</p>';
    h += '<fieldset id="items" style="border:0;padding:0;margin:0"' + (completed ? ' disabled' : '') + '>';
    def.items.forEach(function (it, i) { h += itemHtml(it, i, run, def); });
    h += '</fieldset></section>';

    h += '<section class="status" id="status">' + statusHtml(run, def, completed) + '</section>';
    return h;
  }

  function codeFormHtml() {
    return '<label class="field" for="access-code">წვდომის კოდი</label>' +
      '<div class="row"><input id="access-code" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="შეიყვანე კოდი">' +
      '<button type="button" class="btn-primary" data-action="code-apply" style="flex:0 0 110px">გახსნა</button></div>';
  }

  function trainingBox() {
    var st = weekStats();
    return '<section class="card info"><details><summary>ვარჯიში დემოზე — სასწავლო მითითება</summary>' +
      '<p><b>საწყისი ეტაპი:</b> 15–20 გარიგება კვირაში, საშუალოდ დაახლოებით 3 დღეში.<br>' +
      '<b>მეორე კვირიდან:</b> ერთი და იგივე 3 ტაიმფრეიმი; მაქსიმუმ 3 გარიგება დღეში.</p>' +
      '<p>ეს კვირა: <b>' + st.week + '</b> გარიგება · დღეს: <b>' + st.today + '</b></p>' +
      '<p class="small">შეაგროვე 30–50 ჩანაწერი. 70%-ზე მეტი მოგების სიხშირე სავარჯიშო ნიშნულია და შედეგს არ უზრუნველყოფს. ნუ შეხვალ გარიგებაში მხოლოდ რაოდენობის შესავსებად — გამოტოვებაც სწორი გადაწყვეტილებაა.</p>' +
      (st.today >= 3 ? '<p class="warnbox">დღეს უკვე ' + st.today + ' გარიგება გაქვს. მითითება მეორე კვირიდან: მაქსიმუმ 3 დღეში.</p>' : '') +
      '</details></section>';
  }

  function weekStats() {
    var now = new Date();
    var today = now.toDateString();
    var monday = new Date(now); monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    var week = 0, td = 0;
    data.entries.forEach(function (e) {
      if (!e.enteredAt) return;
      var d = new Date(e.enteredAt);
      if (d >= monday) week++;
      if (d.toDateString() === today) td++;
    });
    return { week: week, today: td };
  }

  function checkbox(attrs, checked, label, cls) {
    return '<label class="check ' + (cls || '') + '"><input type="checkbox" ' + attrs + (checked ? ' checked' : '') + '><span>' + label + '</span></label>';
  }

  function itemHtml(it, i, run, def) {
    var a = run.answers[it.id];
    var st = C.validateRun(run, def).statuses[it.id];
    var h = '<div class="item' + (st.ok ? ' done' : '') + '" data-item="' + it.id + '"><div class="num">' + String(i + 1).padStart(2, '0') + '</div><div class="body">';
    h += '<div class="title">' + esc(it.title) + '</div>';
    if (it.kind === 'check') {
      h += checkbox('data-answer="' + it.id + '"', a === true, esc(it.text), 'main');
    } else {
      h += '<div class="text">' + esc(it.text) + '</div>';
    }
    if (it.kind === 'risk') {
      var risk = a || {};
      h += '<div class="risk-grid">';
      [['balance','დეპოზიტი ($)'],['percent','რისკი (%)'],['lot','ლოტი']].forEach(function(pair){
        h += '<label>' + pair[1] + '<input type="text" inputmode="decimal" autocomplete="off" data-risk="'+pair[0]+'" value="'+esc(risk[pair[0]] || '')+'"></label>';
      });
      h += '</div><div class="risk-total">დასაშვები ზარალი <output id="amount">'+(C.riskAmount(risk) ? '$'+C.riskAmount(risk) : '—')+'</output></div>';
    }
    if (it.kind === 'tf') {
      var t = a || {};
      h += checkbox('data-sub="tf.walked"', t.walked, 'გავიარე D1 → H1 → M15 → M5');
      h += '<label class="field">ბაზარი</label><div class="seg" role="group">' +
        '<button type="button" data-action="sub" data-path="tf.market" data-value="consolidation" aria-pressed="' + (t.market === 'consolidation') + '">კონსოლიდაცია</button>' +
        '<button type="button" data-action="sub" data-path="tf.market" data-value="trend" aria-pressed="' + (t.market === 'trend') + '">ტრენდი</button></div>';
      if (t.market === 'trend') {
        h += '<label class="field">ტრენდის ფაზა</label><div class="seg" role="group">' +
          '<button type="button" data-action="sub" data-path="tf.phase" data-value="impulse" aria-pressed="' + (t.phase === 'impulse') + '">იმპულსი</button>' +
          '<button type="button" data-action="sub" data-path="tf.phase" data-value="pullback" aria-pressed="' + (t.phase === 'pullback') + '">უკუსვლა</button></div>';
      }
      h += checkbox('data-sub="tf.screener"', t.screener, 'გადავამოწმე Trend Screener-ზე');
    }
    if (it.kind === 'confirmations') h += confirmationsHtml(it, a || {}, run, def);
    if (it.kind === 'sniperlator') {
      var sn = a || {};
      h += checkbox('data-sub="sniperlator.osc"', sn.osc, 'შევამოწმე ოსცილატორი', 'main');
      h += checkbox('data-sub="sniperlator.trendBar"', sn.trendBar, 'შევამოწმე Trend Bar', 'main');
      h += '<label class="field">Trend Bar-ის ფერი (არასავალდებულო)</label>' + colorPick('sniperlator.color', sn.color);
      if (sn.color && run.setup.direction && sn.color !== C.COLOR_FOR[run.setup.direction]) h += '<p class="warnbox">Trend Bar-ის ფერი არ ემთხვევა ' + run.setup.direction + '-ს.</p>';
      h += '<div class="hint">დამატებით რა დაინახე:</div>';
      [['divergence', 'დივერგენცია'], ['dots', 'წერტილები'], ['bounce', 'ასხლეტა რეტესტიდან ან რევერსალის ზოლიდან'], ['cloud', 'ღრუბელი']].forEach(function (o) {
        h += checkbox('data-sub="sniperlator.' + o[0] + '"', sn[o[0]], o[1]);
      });
      h += '<input type="text" placeholder="შენიშვნა (არასავალდებულო)" data-note="sniperlator.note" value="' + esc(sn.note) + '">';
    }
    if (it.hint) h += '<div class="hint">' + esc(it.hint) + '</div>';
    if (it.id === 'risk') h += '<span class="guess">ვარაუდი: დეტალური წესი ფურცელზე არ არის</span>';
    h += '</div></div>';
    return h;
  }

  function colorPick(path, val) {
    return '<div class="colorpick" role="group">' +
      '<button type="button" class="c-blue" data-action="sub" data-path="' + path + '" data-value="blue" aria-pressed="' + (val === 'blue') + '">● ლურჯი (BUY)</button>' +
      '<button type="button" class="c-red" data-action="sub" data-path="' + path + '" data-value="red" aria-pressed="' + (val === 'red') + '">● წითელი (SELL)</button></div>';
  }

  function confirmationsHtml(it, a, run, def) {
    var res = C.countConfirmations(it, a, run.setup.direction);
    var min = def.minConfirmations || 5;
    var h = '<p><span class="counter" id="conf-count">' + res.count + ' / ' + min + '</span> განსხვავებული დადასტურება <span class="small muted">(რეკომენდებულია 5–7)</span></p>';
    if (!run.setup.direction) h += '<p class="warnbox">ფერით დადასტურება მიმართულებაზეა დამოკიდებული — ჯერ აირჩიე BUY ან SELL.</p>';
    it.options.forEach(function (o, idx) {
      var v = a[o.id] || {};
      var d = res.details[idx];
      var cls = d.counted ? ' counted' : (d.problem ? ' problem' : '');
      h += '<div class="conf' + cls + '" data-conf="' + o.id + '">';
      h += checkbox('data-sub="conf.' + o.id + '.on"', v.on, '<b>' + esc(o.label) + ':</b> ' + esc(o.text) + (d.counted ? ' <span class="yes">✓ ითვლება</span>' : ''));
      if (v.on) {
        h += '<div class="detail">';
        if (o.sizes) {
          h += '<div class="row">' + checkbox('data-sub="conf.' + o.id + '.big"', v.big, 'დიდი ისარი') + checkbox('data-sub="conf.' + o.id + '.small"', v.small, 'პატარა ისარი') + '</div>';
        }
        if (o.color) h += colorPick('conf.' + o.id + '.color', v.color);
        if (o.score) h += '<input type="text" inputmode="decimal" placeholder="Scorecard-ის ქულა" data-note="conf.' + o.id + '.score" value="' + esc(v.score) + '" style="margin-top:6px">';
        h += '<input type="text" placeholder="რა დაინახე? (არასავალდებულო)" data-note="conf.' + o.id + '.note" value="' + esc(v.note) + '" style="margin-top:6px">';
        h += '</div>';
        if (d.problem) h += '<div class="problemtxt">არ ითვლება: ' + esc(d.problem) + '</div>';
      }
      h += '</div>';
    });
    return h;
  }

  function statusHtml(run, def, completed) {
    var v = C.validateRun(run, def);
    var pct = Math.round(100 * v.done / v.total);
    var h = '';
    if (completed) {
      h += '<div class="passed" id="passed">✓ ჩეკლისტი გავლილია · ' + (run.setup.account === 'real' ? 'რეალური' : 'დემო') + '</div>';
      h += '<div class="stack">' +
        '<button type="button" class="btn-ok" data-action="enter" id="btn-enter">გარიგებაში შევედი</button>' +
        '<p class="hint" style="margin:0">მხოლოდ ჟურნალში ჩაიწერს შენს დადასტურებულ შესვლას. ორდერი არ იგზავნება.</p>' +
        '<div class="row"><button type="button" class="btn-secondary" data-action="skip" id="btn-skip">გამოვტოვე</button>' +
        '<button type="button" class="btn-secondary" data-action="uncomplete">ჩეკლისტის შეცვლა</button></div></div>';
      return h;
    }
    h += '<div><span class="counter" id="items-progress">' + v.done + ' / ' + v.total + '</span> პუნქტი შესრულებულია</div>';
    h += '<div class="bar" aria-hidden="true"><span style="width:' + pct + '%"></span></div>';
    if (v.missing.length) {
      h += '<details class="missing" id="missing"' + (statusHtml.open ? ' open' : '') + '><summary>აკლია · ' + esc(v.missing[0]) + (v.missing.length > 1 ? '…' : '') + '</summary><ul>' + v.missing.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul></details>';
    }
    h += '<div class="stack"><button type="button" class="btn-primary" data-action="complete" id="btn-complete"' + (v.ok ? '' : ' disabled aria-disabled="true"') + '>ჩეკლისტის დასრულება</button>' +
      '<button type="button" class="btn-link" data-action="skip" id="btn-skip">გამოვტოვე</button></div>';
    return h;
  }

  function refreshStatus() {
    var run = getRun(); var def = defFor(run.mode);
    var el = document.getElementById('status');
    if (el) { el.innerHTML = statusHtml(run, def, C.isRunCompleted(run, def)); L.localize(el); }
  }

  function setPath(obj, path, value) {
    var parts = path.split('.');
    var o = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
      o = o[parts[i]];
    }
    o[parts[parts.length - 1]] = value;
  }

  function editAnswers(fn) {
    var run = getRun();
    if (run.completedAt) { toast('ჩეკლისტი დასრულებულია. შესაცვლელად დააჭირე „ჩეკლისტის შეცვლა“.'); rerender(); return false; }
    fn(run.answers);
    persist();
    return true;
  }

  function applySetup(field, value) {
    var res = C.changeSetup(getRun(), field, value);
    data.draft = res.run;
    persist();
    if (res.reset) toast('შეიცვალა ' + ({ account:'ანგარიში', session:'სესია', mode: 'რეჟიმი', instrument: 'ინსტრუმენტი', direction: 'მიმართულება' }[field]) + ' — წინა მონიშვნები გაუქმდა.');
    else if (res.uncompleted) toast('პარამეტრი შეიცვალა — ჩეკლისტი ხელახლა დაასრულე.');
    rerender();
  }

  // --------------------------------------------------------------- journal list
  function riskLine(e) {
    var r=e.snapshot && e.snapshot.answers && e.snapshot.answers.risk;
    if(!r || !C.riskAmount(r)) return '';
    return '<div class="meta">ლოტი '+esc(r.lot)+' · რისკი '+esc(r.percent)+'% ($'+esc(C.riskAmount(r))+')</div>';
  }
  function summary(account){
    var s=C.journalStats(data.entries,account);
    if(!s.total) return '';
    return '<section class="card stats"><div class="top"><b>'+(account==='demo'?'დემო':'რეალური')+'</b><strong class="'+(s.net<0?'negative':'positive')+'">'+(s.net>0?'+':'')+s.net.toFixed(2)+' $</strong></div><div class="numbers">'+
      [['დახურული',s.total],['WIN',s.wins],['LOSS',s.losses],['BE',s.be]].map(function(x){return '<div>'+x[0]+'<b>'+x[1]+'</b></div>';}).join('')+
      '</div>წესების დაცვა · '+(s.rated?Math.round(100*s.followed/s.rated)+'% ('+s.followed+'/'+s.rated+')':'—')+'</section>';
  }
  function choices(key, title, options, selected) {
    return '<div class="field">'+esc(title)+'</div><div class="choices" role="group" aria-label="'+esc(title)+'">'+options.map(function(v){
      return '<button type="button" data-action="choice" data-key="'+key+'" data-value="'+esc(v)+'" aria-pressed="'+(selected===v)+'">'+esc(({yes:'დიახ',no:'არა'})[v]||v)+'</button>';
    }).join('')+'</div>';
  }
  function journalView() {
    var p = prog();
    var evals = {}; p.evals.forEach(function (e) { evals[e.id] = e; });
    var list = data.entries.slice().sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
    var h = '<h1>ჟურნალი</h1><p class="sub">ერთი გარიგება = ერთი ჩანაწერი. ჩათვლილი დემო გარიგებები: <b>' + p.counted + ' / ' + p.required + '</b></p>';
    h += summary('demo') + summary('real');
    if (!list.length) return h + '<div class="card empty">ჩანაწერები ჯერ არ არის.<br>დაიწყე <a href="#checklist">ჩეკლისტით</a>.</div>';
    list.forEach(function (e) {
      var ev = evals[e.id];
      var j = e.journal;
      var r = C.parseResult(j.result);
      h += '<a class="card entry-card" href="#entry/' + encodeURIComponent(e.id) + '" data-entry="' + esc(e.id) + '">' +
        '<div class="top"><b>' + esc(j.instrument || '—') + '</b>' + dirBadge(j.direction) + '</div>' +
        '<div class="top" style="margin-top:6px"><span class="meta">' + esc(j.date) + ' · ' + esc(j.session || '—') + ' · ' + (e.account === 'demo' ? 'დემო' : 'რეალური') + ' · ' + (e.mode === 'advanced' ? 'მოწინავე' : 'დამწყები') + '</span>' +
        '<span class="badge ' + e.status + '">' + STATUS_TXT[e.status] + '</span></div>' +
        riskLine(e) + (e.status==='closed' && r !== null ? '<div class="meta"><b class="'+(r>0?'positive':r<0?'negative':'')+'">'+(r>0?'WIN ':r<0?'LOSS ':'BE ') + (r > 0 ? '+' : '') + r + ' $</b></div>' : '') +
        (ev.counted ? '<div><span class="badge counted">✓ ჩაითვალა პროგრესში</span></div>'
          : e.status!=='closed'||e.account!=='demo' ? '' : '<div class="why">არ ითვლება: ' + esc(ev.reasons.join(' · ')) + '</div>') +
        '</a>';
    });
    return h;
  }

  // --------------------------------------------------------------- entry detail
  function entryView(id) {
    var e = data.entries.find(function (x) { return x.id === id; });
    if (!e) return '<div class="card empty">ჩანაწერი ვერ მოიძებნა. <a href="#journal">ჟურნალში დაბრუნება</a></div>';
    var ev = prog().evals.find(function (x) { return x.id === id; });
    var j = e.journal;
    var h = '<p><a href="#journal">← ჟურნალი</a></p>';
    h += '<h1>' + esc(j.instrument || 'გარიგება') + ' ' + dirBadge(j.direction) + '</h1>';
    h += '<p class="sub"><span class="badge ' + e.status + '">' + STATUS_TXT[e.status] + '</span> · ' +
      (e.enteredAt ? 'შესვლა დადასტურდა: ' + fmtTime(e.enteredAt) : 'ჩაწერილია: ' + fmtTime(e.createdAt)) + (e.closedAt ? ' · დაიხურა: ' + fmtTime(e.closedAt) : '') + '</p>';
    h += '<section class="card" id="count-status">' + countStatusHtml(e, ev) + '</section>';

    if (e.status === 'skipped') {
      h += '<section class="card"><p>ეს გარიგება გამოტოვებულია და პროგრესში არ ითვლება.</p>' +
        '<label class="field" for="j-note">შენიშვნა (არასავალდებულო)</label><textarea id="j-note" data-j="entryReason" placeholder="რატომ გამოტოვე?">' + esc(j.entryReason) + '</textarea></section>';
      h += snapshotHtml(e.snapshot);
      return h;
    }

    var n=C.parseResult(j.result), outcome=j.outcome || (n===null?'':n>0?'WIN':n<0?'LOSS':'BE');
    var amount=j.amount || (n===null?'':String(Math.abs(n)));
    h += '<section class="card" id="journal-form"><b>'+esc(j.date)+' · '+esc(j.session)+' · '+(e.account==='demo'?'დემო':'რეალური')+'</b>'+riskLine(e)+
      '<p class="hint">შესვლა · '+(j.formVersion === 2 ? esc(j.entryReason || 'ჩეკლისტი') : '<span data-user>'+esc(j.entryReason)+'</span>')+'</p>'+
      choices('outcome','შედეგი',['WIN','LOSS','BE'],outcome);
    if(outcome && outcome!=='BE') h += '<label class="field" for="j-result">თანხა ($) · ნიშნის გარეშე</label><input id="j-result" inputmode="decimal" type="text" value="'+esc(amount)+'" placeholder="0.00"><small id="amount-error" role="status">'+(n===null?'შეიყვანე დადებითი თანხა':'')+'</small>';
    h += choices('exitReason','გასვლის მიზეზი',EXIT_REASONS,j.exitReason);
    if(j.exitReason && !EXIT_REASONS.includes(j.exitReason)) h+='<p data-user>'+esc(j.exitReason)+'</p>';
    h += choices('emotion','ემოცია',EMOTIONS,j.emotion);
    if(j.emotion && !EMOTIONS.includes(j.emotion)) h+='<p data-user>'+esc(j.emotion)+'</p>';
    h += choices('followed','დავიცავი სავაჭრო წესები?',['yes','no'],j.followed);
    h += '<p class="hint">ცვლილებები ავტომატურად ინახება.</p></section><details class="card j-extra"><summary>დამატებითი ველები და პარამეტრები</summary>';
    if(j.formVersion!==2) h+='<label class="field" for="j-entry">შესვლის მიზეზი</label><textarea id="j-entry" data-j="entryReason">'+esc(j.entryReason)+'</textarea><p>ძველი ჩანაწერის ჩასათვლელად საჭიროა SL და TP.</p>';
    else h+='<p class="hint">SL და TP არასავალდებულოა. მიუთითე დადებითი ფასი ან დატოვე ცარიელი.</p>';
    h += '<label class="field" for="j-stop">სტოპი</label><input id="j-stop" type="text" inputmode="decimal" data-j="stop" value="' + esc(j.stop) + '" placeholder="მაგ. 1.08250">';
    h += '<label class="field">Take Profit (ერთი ან რამდენიმე)</label><div class="tps">';
    (j.tps && j.tps.length ? j.tps : ['']).forEach(function (tp, i) {
      h += '<div class="row"><input type="text" inputmode="decimal" aria-label="TP ' + (i + 1) + '" placeholder="TP ' + (i + 1) + '" data-tp="' + i + '" value="' + esc(tp) + '">' +
        '<button type="button" class="btn-secondary" data-action="tp-remove" data-index="' + i + '" aria-label="TP ' + (i + 1) + ' წაშლა">×</button></div>';
    });
    h += '<button type="button" class="btn-secondary btn-small" data-action="tp-add">+ TP დამატება</button></div>';
    h += '<div>' +
      checkbox('data-flag="isTest"', e.isTest, 'სატესტო ჩანაწერი (არ ითვლება)') +
      checkbox('data-flag="markedDuplicate"', e.markedDuplicate, 'დუბლიკატი (არ ითვლება)') + '</div></details>';

    h += '<section class="card stack">';
    if (e.status === 'open') h += '<button type="button" class="btn-primary" data-action="close" id="btn-close">გარიგების დასრულება</button><p class="hint">არასრული ჩანაწერის შევსება მოგვიანებითაც შეგიძლია.</p>';
    else h += '<button type="button" class="btn-secondary" data-action="reopen">ხელახლა გახსნა</button>';
    h += '</section>';
    h += snapshotHtml(e.snapshot);
    return h;
  }

  function countStatusHtml(e, ev) {
    var invalid=C.journalMissing(e.journal).filter(function(m){return m.indexOf('შეასწორე')===0;});
    if(invalid.length) return '<span class="negative">'+esc(invalid.join(' · '))+' ან დატოვე ცარიელი</span>';
    if(e.status==='open') return 'ღია გარიგება · შედეგი დახურვისას შეავსე.';
    if(e.status==='skipped') return 'გამოტოვებული';
    if(e.account==='real') return 'რეალური ანგარიში · დემო პროგრესისგან დამოუკიდებელია.';
    if (ev.counted) return '<span class="badge counted">✓ ჩაითვალა დემო პროგრესში</span>';
    return '<b>პროგრესში ჯერ არ ითვლება:</b><ul class="small">' + ev.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>';
  }
  function refreshCountStatus(id) {
    var e = data.entries.find(function (x) { return x.id === id; });
    var ev = prog().evals.find(function (x) { return x.id === id; });
    var el = document.getElementById('count-status');
    if (el && e && ev) { el.innerHTML = countStatusHtml(e, ev); L.localize(el); }
  }

  // Renders ONLY from the frozen snapshot — never from current checklist texts.
  function snapshotHtml(snap) {
    if (!snap) return '';
    var h = '<section class="card snap"><details id="snapshot"><summary>შესვლამდე ჩეკლისტის ასლი (' + esc(snap.version) + ')</summary>';
    h += '<p class="small">' + esc(snap.title) + ' · ' + esc(snap.setup.instrument) + ' ' + esc(snap.setup.direction) + ' · ' + esc(snap.setup.session) + ' · ' + (snap.setup.account === 'demo' ? 'დემო' : 'რეალური') + '<br>' +
      'დაწყება: ' + fmtTime(snap.startedAt) + ' · დასრულება: ' + fmtTime(snap.completedAt) + ' · ჩაწერა: ' + fmtTime(snap.recordedAt) + '<br>' +
      'სტატუსი: ' + (snap.passed ? '<span class="yes">ჩეკლისტი გავლილი იყო</span>' : '<span class="no">ჩეკლისტი არ იყო გავლილი</span>') + '</p><ul>';
    snap.items.forEach(function (it) {
      var a = snap.answers[it.id];
      if (it.kind === 'risk' && a) {
        h += '<li>დეპოზიტი $'+esc(a.balance)+' · რისკი '+esc(a.percent)+'% · $'+esc(C.riskAmount(a) || '—')+' · ლოტი '+esc(a.lot)+'</li>';
      }
      if (it.kind === 'check') {
        h += '<li>' + (a === true ? '<span class="yes">✓</span>' : '<span class="no">✗</span>') + ' <b>' + esc(it.title) + ':</b> <span data-snap-text="' + esc(it.id) + '">' + esc(it.text) + '</span></li>';
      } else if (it.kind === 'tf') {
        var t = a || {};
        h += '<li><b>' + esc(it.title) + ':</b> ' + (t.walked ? 'ტაიმფრეიმები გავლილია' : 'ტაიმფრეიმები არ გაუვლია') + '; ბაზარი: ' +
          ({ consolidation: 'კონსოლიდაცია', trend: 'ტრენდი' }[t.market] || '—') + (t.market === 'trend' ? ' (' + ({ impulse: 'იმპულსი', pullback: 'უკუსვლა' }[t.phase] || '—') + ')' : '') +
          '; Trend Screener: ' + (t.screener ? 'კი' : 'არა') + '</li>';
      } else if (it.kind === 'confirmations') {
        var c = snap.confirmations || { count: 0, details: [] };
        h += '<li><b>' + esc(it.title) + ':</b> ' + c.count + ' ჩათვლილი<ul>';
        it.options.forEach(function (o) {
          var v = (a || {})[o.id];
          if (!v || !v.on) return;
          var d = (c.details || []).find(function (x) { return x.id === o.id; }) || {};
          var extra = [];
          if (o.sizes) extra.push([v.big ? 'დიდი' : '', v.small ? 'პატარა' : ''].filter(Boolean).join(' + ') + ' ისარი');
          if (v.color) extra.push(v.color === 'blue' ? 'ლურჯი' : 'წითელი');
          if (v.score) extra.push('ქულა ' + v.score);

          h += '<li>' + (d.counted ? '<span class="yes">✓</span>' : '<span class="no">✗</span>') + ' ' + esc(o.label) + (extra.length ? ' — ' + esc(extra.join(', ')) : '') + (v.note ? ' · <span data-user>„' + esc(v.note) + '“</span>' : '') + '</li>';
        });
        h += '</ul></li>';
      } else if (it.kind === 'sniperlator') {
        var s = a || {};
        var seen = [['divergence', 'დივერგენცია'], ['dots', 'წერტილები'], ['bounce', 'ასხლეტა'], ['cloud', 'ღრუბელი']].filter(function (x) { return s[x[0]]; }).map(function (x) { return x[1]; });
        h += '<li><b>' + esc(it.title) + ':</b> ოსცილატორი ' + (s.osc ? '✓' : '✗') + ', Trend Bar ' + (s.trendBar ? '✓' : '✗') +
          (s.color ? ' (' + (s.color === 'blue' ? 'ლურჯი' : 'წითელი') + ')' : '') + (seen.length ? '; დამატებით: ' + esc(seen.join(', ')) : '') + (s.note ? '; „<span data-user>' + esc(s.note) + '</span>“' : '') + '</li>';
      }
    });
    h += '</ul></details></section>';
    return h;
  }

  // -------------------------------------------------------------- progress view
  function progressView() {
    var p = prog();
    var pct = Math.min(100, Math.round(100 * p.counted / p.required));
    var h = '<h1>პროგრესი</h1><p class="sub">ითვლება მხოლოდ უნიკალური, დახურული დემო გარიგება სრული ჟურნალით და შესვლამდე დადასტურებული ჩეკლისტით.</p>';
    h += '<section class="card"><div class="big" id="progress-count">' + p.counted + ' / ' + p.required + '</div>' +
      '<div class="bar"><span style="width:' + pct + '%"></span></div>';
    if (p.unlocked) h += '<p class="passed" id="advanced-state">🔓 მოწინავე ჩეკლისტი გახსნილია</p><p class="warnbox">ეს არ ნიშნავს რეალურ ანგარიშზე ვაჭრობის ნებართვას. დემოზე სავარჯიშოდ აირჩიე დამწყები.</p>';
    else h += '<p id="advanced-state">🔒 მოწინავე ჩეკლისტი ჩაკეტილია — დარჩა <b>' + (p.required - p.counted) + '</b> ჩათვლილი გარიგება.</p>';
    h += '<p class="small muted">მოგების პროცენტი (მაგ. 70%) გახსნის პირობა არ არის.</p></section>';

    var notCounted = p.evals.filter(function (x) { return !x.counted; });
    h += '<section class="card" id="code-card"><h2>მოწინავე ჩეკლისტი კოდით</h2>';
    if (p.unlockedByCode) {
      h += '<p class="passed" id="code-state">🔓 გახსნილია წვდომის კოდით</p>' +
        '<button type="button" class="btn-secondary" data-action="code-remove">კოდის მოხსნა ამ მოწყობილობიდან</button>';
    } else {
      h += '<p class="small muted">თუ წვდომის კოდი მოგცეს, მოწინავე ჩეკლისტი 30 გარიგების გარეშეც გაიხსნება. დემო პროგრესი ცალკე გრძელდება.</p>' + codeFormHtml();
    }
    h += '<p class="hint">კოდით გახსნა არ ნიშნავს რეალურ ანგარიშზე ვაჭრობის ნებართვას.</p></section>';

    h += '<section class="card"><h2>რა აკლია ჩანაწერებს</h2>';
    if (!notCounted.length) h += '<p class="muted">ყველა ჩანაწერი ჩათვლილია ან ჩანაწერები ჯერ არ არის.</p>';
    else {
      h += '<ul class="small" id="missing-list">';
      notCounted.forEach(function (ev) {
        var e = data.entries.find(function (x) { return x.id === ev.id; });
        h += '<li><a href="#entry/' + encodeURIComponent(e.id) + '">' + esc(e.journal.instrument || '—') + ' ' + esc(e.journal.direction) + ' · ' + esc(e.journal.date) + '</a>: ' + esc(ev.reasons.join(' · ')) + '</li>';
      });
      h += '</ul>';
    }
    h += '</section>';

    h += trainingBox();

    h += '<section class="card">' +
      '<h2 style="margin-top:16px">სარეზერვო ასლი</h2><div class="row">' +
      '<button type="button" class="btn-secondary" data-action="export">ექსპორტი (JSON)</button>' +
      '<label class="btn-secondary" style="display:flex;align-items:center;justify-content:center;border:1px solid #b9c8c8;border-radius:12px;min-height:48px;cursor:pointer">იმპორტი<input type="file" accept="application/json,.json" id="import-file" hidden></label></div>' +
      '<div class="row" style="margin-top:8px"><button type="button" class="btn-secondary" data-action="copy-backup">ასლის კოპირება</button></div>' +
      '<label class="field" for="paste-backup">ან ჩასვი კოპირებული ასლი</label><textarea id="paste-backup" placeholder="{ ... }"></textarea>' +
      '<button type="button" class="btn-secondary" data-action="paste-import" style="margin-top:6px">ჩასმულის იმპორტი</button>' +
      '<p class="hint">მონაცემები მხოლოდ ამ ბრაუზერში ინახება. iPhone-ზე მთავარი ეკრანიდან აპის წაშლა მის მონაცემებსაც შლის — მანამდე გააკეთე ასლი. იმპორტი არსებულ ჩანაწერებს არ შლის და დუბლიკატებს გამოტოვებს.</p></section>';
    return h;
  }

  // ------------------------------------------------------------------- events
  viewEl.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-action]');
    if (!b || b.disabled) return;
    var act = b.getAttribute('data-action');
    var r = route();
    try {
      switch (act) {
        case 'mode':
          if (b.getAttribute('data-value') === 'advanced' && !prog().unlocked) { showCode = !showCode; rerender();
            if (showCode) document.getElementById('access-code').focus();
            return; }
          showCode = false; applySetup('mode', b.getAttribute('data-value')); break;
        case 'setup': applySetup(b.getAttribute('data-field'), b.getAttribute('data-value')); break;
        case 'sub': {
          var path = b.getAttribute('data-path'); var val = b.getAttribute('data-value');
          if (editAnswers(function (a) {
            var parts = path.split('.'); var cur = a;
            parts.forEach(function (p) { cur = cur && cur[p]; });
            setPath(a, path, cur === val ? '' : val);
            if (path === 'tf.market' && val !== 'trend') setPath(a, 'tf.phase', '');
          })) rerender();
          break;
        }
        case 'complete': {
          var run = getRun();
          data.draft = C.completeRun(run, defFor(run.mode), { advancedUnlocked: prog().unlocked });
          persist(); rerender(); document.getElementById("btn-enter").scrollIntoView({block:"center"}); break;
        }
        case 'uncomplete':
          data.draft.completedAt = null; data.draft.completedSig = null; persist(); rerender(); break;
        case 'enter':
        case 'skip': {
          if (busy) return;
          busy = true;
          document.querySelectorAll('[data-action=enter],[data-action=skip]').forEach(function (x) { x.disabled = true; });
          try {
            var run2 = getRun();
            var res = C.recordFromRun(data, run2, defFor(run2.mode), act === 'enter' ? 'entered' : 'skipped', { advancedUnlocked: prog().unlocked });
            data = res.data;
            if (!data.draft) data.draft = C.newRun(run2.mode, { account: run2.setup.account, session: run2.setup.session });
            persist();
            toast(act === 'enter' ? 'შესვლა ჩაიწერა ჟურნალში. ორდერი არ გაგზავნილა.' : 'გამოტოვება ჩაიწერა ჟურნალში.');
            go('#entry/' + encodeURIComponent(res.entry.id));
          } finally { busy = false; }
          break;
        }
        case 'jdir': saveJournal(r.id, { direction: b.getAttribute('data-value') }); rerender(); break;
        case 'choice': {
          var key=b.dataset.key, value=b.dataset.value;
          var j=data.entries.find(function(x){return x.id===r.id;}).journal;
          var patch={};
          if(key==='outcome') {
            var prev=C.parseResult(j.result);
            patch=C.outcomePatch(value,j.amount || (prev ? String(Math.abs(prev)) : ''));
          } else patch[key]=value;
          saveJournal(r.id,patch); rerender(); break;
        }
        case 'tp-add': {
          var e = data.entries.find(function (x) { return x.id === r.id; });
          saveJournal(r.id, { tps: (e.journal.tps || []).concat(['']) }); rerender(); break;
        }
        case 'tp-remove': {
          var e2 = data.entries.find(function (x) { return x.id === r.id; });
          var tps = (e2.journal.tps || []).slice(); tps.splice(+b.getAttribute('data-index'), 1);
          if (!tps.length) tps = [''];
          saveJournal(r.id, { tps: tps }); rerender(); break;
        }
        case 'close':
          var current = data.entries.find(function(x){return x.id===r.id;});
          var problems=C.journalMissing(current.journal).filter(function(m){return m.indexOf('შეასწორე')===0;});
          if(problems.length){toast(problems.join(' · ')+' ან დატოვე ცარიელი');break;}
          data = C.closeEntry(data, r.id).data; persist();
          toast('ჩანაწერი დაიხურა.'); render(); break;
        case 'reopen': data = C.reopenEntry(data, r.id).data; persist(); rerender(); break;

        case 'code-apply': {
          var now = Date.now();
          if (codeTries.until > now) { toast('ძალიან ბევრი მცდელობა. სცადე ' + Math.ceil((codeTries.until - now) / 1000) + ' წამში.'); break; }
          var input = document.getElementById('access-code');
          b.disabled = true;
          C.verifyAccessCode(input.value).then(function (id) {
            if (!id) {
              codeTries.n++;
              if (codeTries.n >= 5) { codeTries.n = 0; codeTries.until = Date.now() + 30000; }
              toast('კოდი არასწორია.'); b.disabled = false; return;
            }
            showCode = false; config.accessCodeId = id; config.accessCodeAt = new Date().toISOString();
            C.saveConfig(S, config); config = C.loadConfig(S);
            toast('მოწინავე ჩეკლისტი გაიხსნა კოდით.'); rerender();
          }).catch(function (e) { toast(e.message); b.disabled = false; });
          break;
        }
        case 'code-remove':
          delete config.accessCodeId; delete config.accessCodeAt;
          C.saveConfig(S, config); config = C.loadConfig(S);
          toast('კოდი მოიხსნა.'); rerender(); break;
        case 'copy-backup': {
          var txt = JSON.stringify({ exportedAt: new Date().toISOString(), config: config, entries: data.entries });
          var done = function () { toast('ასლი დაკოპირდა (' + data.entries.length + ' ჩანაწერი). ჩასვი Notes-ში შესანახად.'); };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt).then(done, function () { var t = document.getElementById('paste-backup'); t.value = txt; t.select(); toast('მონიშნე და დააკოპირე ველიდან.'); });
          } else { var t2 = document.getElementById('paste-backup'); t2.value = txt; t2.select(); toast('მონიშნე და დააკოპირე ველიდან.'); }
          break;
        }
        case 'paste-import': {
          var raw = document.getElementById('paste-backup').value.trim();
          if (!raw) { toast('ჯერ ჩასვი ასლი.'); break; }
          var res2 = C.mergeImport(data, JSON.parse(raw));
          data = res2.data; persist(); toast('დაემატა ' + res2.added + ' ჩანაწერი.'); rerender();
          break;
        }
        case 'export': {
          var blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), config: config, entries: data.entries }, null, 2)], { type: 'application/json' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = 'focus-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.appendChild(a); a.click(); a.remove();
          break;
        }
      }
    } catch (err) {
      toast(err.message || String(err));
      rerender();
    }
  });

  function saveJournal(id, patch) {
    data = C.updateEntry(data, id, { journal: patch }).data;
    persist();
  }

  viewEl.addEventListener('change', function (ev) {
    var t = ev.target;
    var r = route();
    if (t.matches('[data-answer]')) {
      var id = t.getAttribute('data-answer'); var v = t.checked;
      if (editAnswers(function (a) { a[id] = v; })) rerender();
    } else if (t.matches('[data-sub]')) {
      var p = t.getAttribute('data-sub'); var v2 = t.checked;
      if (editAnswers(function (a) { setPath(a, p, v2); })) rerender();
    } else if (t.matches('[data-setup-select]')) {
      applySetup(t.getAttribute('data-setup-select'), t.value);
    } else if (t.matches('[data-setup-text]')) {
      applySetup('instrument', t.value.trim().toUpperCase());
    } else if (t.matches('[data-flag]')) {
      var patch = {}; patch[t.getAttribute('data-flag')] = t.checked;
      data = C.updateEntry(data, r.id, patch).data; persist(); refreshCountStatus(r.id);
    } else if (t.matches('select[data-j], input[type=date][data-j]')) {
      var pj = {}; pj[t.getAttribute('data-j')] = t.value; saveJournal(r.id, pj); refreshCountStatus(r.id);
    } else if (t.id === 'import-file' && t.files && t.files[0]) {
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var res = C.mergeImport(data, JSON.parse(reader.result));
          data = res.data; persist(); toast('დაემატა ' + res.added + ' ჩანაწერი.'); rerender();
        } catch (e) { toast('იმპორტი ვერ მოხერხდა: ' + e.message); }
      };
      reader.readAsText(t.files[0]);
    }
  });

  viewEl.addEventListener('toggle', function (ev) {
    if (ev.target.id === 'missing') statusHtml.open = ev.target.open;
  }, true);

  viewEl.addEventListener('input', function (ev) {
    var t = ev.target;
    var r = route();
    if(t.id==='j-result'){
      var j=data.entries.find(function(x){return x.id===r.id;}).journal;
      var patch=C.outcomePatch(j.outcome || (C.parseResult(j.result)<0?'LOSS':'WIN'),t.value);
      saveJournal(r.id,patch);
      document.getElementById('amount-error').textContent=patch.result?'':'შეიყვანე დადებითი თანხა';
      L.localize(document.getElementById('amount-error'));
      refreshCountStatus(r.id);
    } else if (t.matches('[data-risk]')) {
      if (editAnswers(function(a){
        if (!a.risk || typeof a.risk !== 'object') a.risk = {};
        a.risk[t.dataset.risk] = t.value;
      })) {
        var draft = getRun(), amount = C.riskAmount(draft.answers.risk);
        document.getElementById('amount').textContent = amount ? '$'+amount : '—';
        t.closest('.item').classList.toggle('done', C.validateRun(draft,defFor(draft.mode)).statuses.risk.ok);
        refreshStatus();
      }
    } else if (t.matches('[data-note]')) {
      var path = t.getAttribute('data-note'); var val = t.value;
      var run = getRun();
      if (run.completedAt) return;
      setPath(run.answers, path, val); persist();
    } else if (t.matches('[data-setup-text]')) {
      // Typing the first instrument: update silently if nothing would be invalidated.
      var run2 = getRun();
      if (!Object.keys(run2.answers).length && !run2.completedAt) {
        run2.setup.instrument = t.value.trim().toUpperCase(); persist(); refreshStatus();
      }
    } else if (t.matches('[data-j]') && !t.matches('select')) {
      var pj = {}; pj[t.getAttribute('data-j')] = t.value; saveJournal(r.id, pj); refreshCountStatus(r.id);
    } else if (t.matches('[data-tp]')) {
      var e = data.entries.find(function (x) { return x.id === r.id; });
      var tps = (e.journal.tps || ['']).slice(); tps[+t.getAttribute('data-tp')] = t.value;
      saveJournal(r.id, { tps: tps }); refreshCountStatus(r.id);
    }
  });

  window.addEventListener('hashchange', render);
  window.addEventListener('storage', function () { data = C.loadData(S); config = C.loadConfig(S); rerender(); });
  // Test hook (read-only helpers).
  window.SDApp = { reload: function () { data = C.loadData(S); config = C.loadConfig(S); render(); }, render: render };
  render();
})();
