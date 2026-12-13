// Browser acceptance tests at phone size (390x844).
// Run: python3 -m http.server 8765 (in app folder) & node tests/e2e.js
// Needs: npm i puppeteer-core ; CHROME=/path/to/chrome
const puppeteer = require(process.env.PPTR || 'puppeteer-core');
const assert = require('assert/strict');
const URL = process.env.APP_URL || 'http://127.0.0.1:8765/index.html';
const SHOTS = process.env.SHOTS || '/tmp/shots';
require('fs').mkdirSync(SHOTS, { recursive: true });

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); console.log('PASS', name); }
  catch (e) { results.push(['FAIL', name, e.message]); console.log('FAIL', name, '\n   ', e.message); }
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.goto(URL + '#checklist'); await page.reload();

  const $text = sel => page.$eval(sel, el => el.textContent);
  const exists = sel => page.$(sel).then(Boolean);
  const entries = () => page.evaluate(() => JSON.parse(localStorage.getItem('sniperDiscipline.data')).entries);
  const click = sel => page.$eval(sel, el => el.click());
  async function setup(instr, dir) {
    await page.$eval('#instrument', (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, instr);
    await page.select('#session', 'ლონდონი');
    await click(`[data-action=setup][data-field=direction][data-value=${dir}]`);
  }
  const checkItem = id => click(`[data-answer=${id}]`);
  const BEG = ['news', 'scorecard', 'zone', 'inv_exit', 'exit_plan'];
  async function fullJournal() {
    for (const [sel, v] of [['#j-stop', '1.0800'], ['[data-tp="0"]', '1.0900'], ['#j-entry', 'ზონაში დაბრუნება'], ['#j-exit', 'EXIT 1'], ['#j-result', '+25'], ['#j-emotion', 'მშვიდი']]) {
      await page.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    }
  }
  const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  await step('all items start unchecked; finish button disabled; missing list shown', async () => {
    const checked = await page.$$eval('#items input[type=checkbox]', els => els.filter(e => e.checked).length);
    assert.equal(checked, 0);
    assert.equal(await page.$eval('#btn-complete', b => b.disabled), true);
    assert.match(await $text('#missing'), /ინსტრუმენტი/);
    await page.screenshot({ path: SHOTS + '/01-empty.png', fullPage: true });
  });

  await step('one unchecked item blocks completion (button disabled AND forced click rejected)', async () => {
    await setup('eurusd', 'BUY');
    for (const id of BEG.slice(0, 4)) await checkItem(id);
    assert.equal(await $text('#items-progress'), '4 / 5');
    assert.match(await $text('#missing'), /გასვლის გეგმა/);
    assert.equal(await page.$eval('#btn-complete', b => b.disabled), true);
    await page.$eval('#btn-complete', b => { b.disabled = false; b.click(); });
    assert.equal(await exists('#passed'), false);
    await page.screenshot({ path: SHOTS + '/02-missing-one.png', fullPage: true });
  });

  await step('all items -> "ჩეკლისტი გავლილია" with entered/skip buttons', async () => {
    await checkItem('exit_plan');
    assert.equal(await page.$eval('#btn-complete', b => b.disabled), false);
    await click('#btn-complete');
    assert.match(await $text('#passed'), /ჩეკლისტი გავლილია/);
    assert.ok(await exists('#btn-enter')); assert.ok(await exists('#btn-skip'));
    await page.screenshot({ path: SHOTS + '/03-passed.png', fullPage: true });
  });

  await step('changing direction cancels the completed checklist and all ticks', async () => {
    await click('[data-action=setup][data-value=SELL]');
    assert.equal(await exists('#passed'), false);
    const checked = await page.$$eval('#items input[type=checkbox]', els => els.filter(e => e.checked).length);
    assert.equal(checked, 0);
  });

  await step('double tap on "გარიგებაში შევედი" creates one entry', async () => {
    for (const id of BEG) await checkItem(id);
    await click('#btn-complete');
    const box = await (await page.$('#btn-enter')).boundingBox();
    await page.evaluate(() => { const b = document.getElementById('btn-enter'); b.click(); b.click(); });
    await page.mouse.click(box.x + 5, box.y + 5); // a further real tap at the same spot
    await new Promise(r => setTimeout(r, 300));
    const es = await entries();
    assert.equal(es.length, 1);
    assert.equal(es[0].status, 'open');
    assert.equal(es[0].journal.instrument, 'EURUSD');
    assert.equal(es[0].journal.direction, 'SELL');
    assert.equal(es[0].journal.result, ''); assert.equal(es[0].journal.exitReason, '');
    await page.screenshot({ path: SHOTS + '/04-entry-open.png', fullPage: true });
  });

  await step('closing with incomplete journal is allowed but not counted; filling it counts', async () => {
    await page.waitForSelector('#btn-close'); await click('#btn-close');
    assert.match(await $text('#count-status'), /ჟურნალს აკლია/);
    await fullJournal();
    assert.match(await $text('#count-status'), /ჩაითვალა/);
    await page.screenshot({ path: SHOTS + '/05-entry-closed-counted.png', fullPage: true });
  });

  await step('entries and progress survive reload', async () => {
    await page.reload();
    await page.goto(URL + '#progress');
    assert.match(await $text('#progress-count'), /^1 \/ 30$/);
    await page.screenshot({ path: SHOTS + '/06-progress.png', fullPage: true });
  });

  await step('skipped trade is recorded and not counted', async () => {
    await page.goto(URL + '#checklist');
    await setup('GBPUSD', 'BUY');
    await click('#btn-skip');
    const es = await entries();
    assert.equal(es.filter(e => e.status === 'skipped').length, 1);
    await page.goto(URL + '#progress');
    assert.match(await $text('#progress-count'), /^1 \/ 30$/);
  });

  await step('29/30: advanced locked; 30th complete entry through UI unlocks it', async () => {
    await page.evaluate(() => {
      const C = window.SDCore; const B = C.CHECKLISTS.beginner;
      let d = C.loadData(localStorage);
      for (let i = 0; i < 28; i++) {
        const r = C.newRun('beginner', { account: 'demo', instrument: 'EURUSD', session: 'აზია', direction: 'BUY' });
        B.items.forEach(it => { r.answers[it.id] = true; });
        const res = C.recordFromRun(d, C.completeRun(r, B, {}), B, 'entered', {});
        d = C.updateEntry(res.data, res.entry.id, { journal: { stop: '1', tps: ['2'], entryReason: 'x', exitReason: 'INV', result: '-5', emotion: 'მშვიდი' } }).data;
        d = C.closeEntry(d, res.entry.id).data;
      }
      C.saveData(localStorage, d); window.SDApp.reload();
    });
    await page.goto(URL + '#progress');
    assert.match(await $text('#progress-count'), /^29 \/ 30$/);
    assert.match(await $text('#advanced-state'), /ჩაკეტილია/);
    await page.goto(URL + '#checklist');
    assert.equal(await page.$eval('[data-action=mode][data-value=advanced]', b => b.disabled), true);
    await setup('USDJPY', 'BUY');
    for (const id of BEG) await checkItem(id);
    await click('#btn-complete'); await page.waitForSelector('#btn-enter'); await click('#btn-enter');
    await page.waitForSelector('#btn-close', { timeout: 5000 }); await click('#btn-close');
    await page.goto(URL + '#progress');
    assert.match(await $text('#progress-count'), /^29 \/ 30$/, 'closed but incomplete must not unlock');
    await page.goBack(); await page.waitForSelector('#j-stop'); await fullJournal();
    await page.goto(URL + '#progress');
    assert.match(await $text('#progress-count'), /^30 \/ 30$/);
    assert.match(await $text('#advanced-state'), /გახსნილია/);
    await page.screenshot({ path: SHOTS + '/07-unlocked.png', fullPage: true });
    await page.goto(URL + '#checklist');
    assert.equal(await page.$eval('[data-action=mode][data-value=advanced]', b => b.disabled), false);
    assert.equal(await page.$eval('[data-action=mode][data-value=beginner]', b => b.disabled), false);
  });

  await step('advanced: only 4 distinct confirmations (big+small arrow = 1) blocks; 5 passes', async () => {
    await click('[data-action=mode][data-value=advanced]');
    await setup('XAUUSD', 'SELL');
    await checkItem('news'); await checkItem('candle_mark'); await checkItem('risk');
    await click('[data-sub="tf.walked"]'); await click('[data-action=sub][data-path="tf.market"][data-value=trend]');
    await click('[data-action=sub][data-path="tf.phase"][data-value=pullback]'); await click('[data-sub="tf.screener"]');
    await click('[data-sub="sniperlator.osc"]'); await click('[data-sub="sniperlator.trendBar"]');
    await click('[data-sub="conf.level.on"]'); await click('[data-sub="conf.pivot.on"]'); await click('[data-sub="conf.bands.on"]');
    await click('[data-sub="conf.arrow.on"]'); await click('[data-sub="conf.arrow.big"]'); await click('[data-sub="conf.arrow.small"]');
    await click('[data-action=sub][data-path="conf.arrow.color"][data-value=red]');
    assert.equal(await $text('#conf-count'), '4 / 5');
    assert.equal(await page.$eval('#btn-complete', b => b.disabled), true);
    await page.$eval('#btn-complete', b => { b.disabled = false; b.click(); });
    assert.equal(await exists('#passed'), false);
    // wrong colour doesn't count
    await click('[data-sub="conf.candle.on"]'); await click('[data-action=sub][data-path="conf.candle.color"][data-value=blue]');
    assert.equal(await $text('#conf-count'), '4 / 5');
    await page.screenshot({ path: SHOTS + '/08-advanced-4.png', fullPage: true });
    await click('[data-action=sub][data-path="conf.candle.color"][data-value=red]');
    await page.$eval('[data-note="conf.candle.note"]', el => { el.value = 'წითელი სანთელი H1-ზე'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    assert.equal(await $text('#conf-count'), '5 / 5');
    await click('#btn-complete');
    assert.match(await $text('#passed'), /გავლილია/);
    await click('#btn-enter'); await page.waitForSelector('#btn-close');
    const e = (await entries()).slice(-1)[0];
    assert.equal(e.mode, 'advanced');
    assert.equal(e.snapshot.confirmations.count, 5);
    assert.equal(e.snapshot.answers.conf.candle.note, 'წითელი სანთელი H1-ზე');
  });

  await step('new checklist version does not change old journal entries', async () => {
    const first = (await entries())[0];
    const oldText = first.snapshot.items[0].text;
    await page.evaluate(() => { const B = window.SDCore.CHECKLISTS.beginner; B.version = 'beginner-v2'; B.items[0].text = 'ახალი ვერსიის ტექსტი'; });
    await page.goto(URL + '#entry/' + encodeURIComponent(first.id));
    await click('#snapshot summary');
    assert.match(await $text('#snapshot summary'), /beginner-v1/);
    assert.equal(await $text('[data-snap-text=news]'), oldText);
    const after = (await entries())[0];
    assert.deepEqual(after.snapshot, first.snapshot);
    await page.screenshot({ path: SHOTS + '/09-snapshot.png', fullPage: true });
  });

  await step('quick instrument buttons (gold, EURUSD, NAS100, GBPJPY) fill the instrument', async () => {
    await page.goto(URL + '#checklist');
    const labels = await page.$$eval('.seg.quick button', els => els.map(e => e.getAttribute('data-value')));
    assert.deepEqual(labels, ['XAUUSD', 'EURUSD', 'NAS100', 'GBPJPY']);
    await click('.seg.quick [data-value=NAS100]');
    assert.equal(await page.$eval('#instrument', el => el.value), 'NAS100');
    assert.equal(await page.$eval('.seg.quick [data-value=NAS100]', el => el.getAttribute('aria-pressed')), 'true');
    await page.screenshot({ path: SHOTS + '/13-quick.png' });
  });

  await step('copy/paste backup restores entries into an empty app', async () => {
    await page.goto(URL + '#progress');
    const before = (await entries()).length;
    const dump = await page.evaluate(() => JSON.stringify({ entries: JSON.parse(localStorage.getItem('sniperDiscipline.data')).entries }));
    await page.evaluate(() => { localStorage.removeItem('sniperDiscipline.data'); window.SDApp.reload(); });
    await page.goto(URL + '#progress');
    assert.match(await $text('#progress-count'), /^0 \//);
    await page.$eval('#paste-backup', (el, v) => { el.value = v; }, dump);
    await click('[data-action=paste-import]');
    assert.equal((await entries()).length, before);
    assert.match(await $text('#progress-count'), /^30 \/ 30$/);
  });

  await step('BUY/SELL are distinguished by text and arrow, not only colour', async () => {
    await page.goto(URL + '#journal');
    const t = await page.$$eval('.badge.buy, .badge.sell', els => els.map(e => e.textContent));
    assert.ok(t.length > 0 && t.every(x => /▲ BUY|▼ SELL/.test(x)));
    await page.screenshot({ path: SHOTS + '/10-journal.png', fullPage: false });
  });

  await step('no horizontal scrolling at 390px on any screen; no JS errors', async () => {
    for (const h of ['#checklist', '#journal', '#progress']) { await page.goto(URL + h); assert.ok(await noHScroll(), h); }
    const id = (await entries())[0].id;
    await page.goto(URL + '#entry/' + encodeURIComponent(id)); assert.ok(await noHScroll(), 'entry');
    await page.setViewport({ width: 320, height: 640, isMobile: true, hasTouch: true });
    await page.goto(URL + '#checklist'); assert.ok(await noHScroll(), '320px');
    await page.screenshot({ path: SHOTS + '/11-320px.png' });
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(URL + '#checklist'); await page.screenshot({ path: SHOTS + '/12-desktop.png' });
    assert.deepEqual(errors, []);
  });

  await step('access code: wrong code rejected; right code (ACCESS_CODE env) unlocks with 0 trades; can be removed', async () => {
    await page.evaluate(() => { localStorage.removeItem('sniperDiscipline.data'); window.SDApp.reload(); });
    await page.goto(URL + '#progress');
    assert.match(await $text('#advanced-state'), /ჩაკეტილია/);
    await page.type('#access-code', 'wrong-code-1');
    await click('[data-action=code-apply]');
    await new Promise(r => setTimeout(r, 1500));
    assert.equal(await exists('#code-state'), false);
    if (process.env.ACCESS_CODE) {
      await page.$eval('#access-code', el => { el.value = ''; });
      await page.type('#access-code', process.env.ACCESS_CODE);
      await click('[data-action=code-apply]');
      await page.waitForSelector('#code-state', { timeout: 10000 });
      assert.match(await $text('#advanced-state'), /გახსნილია/);
      assert.match(await $text('#progress-count'), /^0 \/ 30$/);
      await page.screenshot({ path: SHOTS + '/14-code.png', fullPage: true });
      await page.reload(); await page.waitForSelector('#code-state');
      await page.goto(URL + '#checklist');
      assert.equal(await page.$eval('[data-action=mode][data-value=advanced]', b => b.disabled), false);
      await page.goto(URL + '#progress');
      await click('[data-action=code-remove]');
      // the code can also be entered right on the checklist screen
      await page.goto(URL + '#checklist');
      assert.equal(await page.$eval('[data-action=mode][data-value=advanced]', b => b.disabled), true);
      await page.type('#access-code', process.env.ACCESS_CODE);
      await click('[data-action=code-apply]');
      await page.waitForFunction(() => !document.querySelector('[data-action=mode][data-value=advanced]').disabled, { timeout: 10000 });
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
      await page.goto(URL + '#progress'); await click('[data-action=code-remove]');
      assert.match(await $text('#advanced-state'), /ჩაკეტილია/);
      await page.goto(URL + '#checklist'); await page.screenshot({ path: SHOTS + '/15-code-on-checklist.png' });
    }
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL');
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
