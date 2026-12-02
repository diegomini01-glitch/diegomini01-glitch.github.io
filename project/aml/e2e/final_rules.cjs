// Checks for the fixes of OPERATIONAL_QA_REPORT.md section 11 (F-1..F-5, F-7) against the local dev API.
// Needs a FRESH student (no attempts, CH1 not passed) and the local database name (seeds CH1–CH8 as passed and lowers the COMP threshold
// to 1/1 for the duration of the COMP exam only, so the FINAL can be reached without knowing any answer; LOCAL DB ONLY).
//   DB=aml_e2e STUDENT=s11@test.local:clave-s11 node final_rules.cjs
const { chromium } = require('playwright');
const assert = require('assert');
const { execFileSync } = require('child_process');
const BASE = process.env.BASE || 'http://127.0.0.1:8000/blanqueo/';
const CFG = JSON.stringify({ url: 'http://127.0.0.1:54321', key: 'dev-anon-key' });
const DSN = `host=localhost user=tester password=tester dbname=${process.env.DB || 'aml_e2e'}`;
const [SE, SP] = (process.env.STUDENT || 's11@test.local:clave-s11').split(':');
const OUT = process.env.OUT || require('os').tmpdir();
const AXE_FILE = __dirname + '/.axe.min.js';   // optional (npm pack axe-core; not committed): 0 violations on the changed screens
const axe = async (page, where) => {
  if (!require('fs').existsSync(AXE_FILE)) return console.log('SKIP axe', where);
  await page.addScriptTag({ content: require('fs').readFileSync(AXE_FILE, 'utf8') });
  const v = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map((x) => x.id));
  assert.deepStrictEqual(v, [], `axe violations on ${where}: ${v}`);
  console.log('PASS axe 0 violations:', where);
};
const ok = (name) => console.log('PASS', name);

function sql(q, ...args) {
  return execFileSync('python3', ['-I', '-c',
    'import sys, psycopg\nwith psycopg.connect(sys.argv[1], autocommit=True) as c: c.execute(sys.argv[2], sys.argv[3:] or None)', DSN, q, ...args]);
}
async function login(p, e, pw) {
  await p.goto(BASE); await p.evaluate((c) => localStorage.setItem('aml-dev-config', c), CFG); await p.reload();
  await p.fill('#email', e); await p.fill('#pass', pw); await p.click('button[type=submit]'); await p.waitForSelector('.hero');
}
async function answerCurrent(page) {
  await page.waitForSelector('.stem');
  const opts = page.locator('.opts input');
  if (await opts.count()) await opts.nth(Math.floor(Math.random() * (await opts.count()))).check();
  for (const sel of await page.$$('.match select')) await sel.selectOption({ index: 1 });
  if (await page.$('.order li')) await page.locator('.order li button').nth(1).click();
  await page.locator('button:has-text("Confirmar respuesta")').click();
}
async function runExam(page) {
  for (;;) {
    await page.waitForSelector('#reveal-btn, #h-rev', { timeout: 30000 });
    if (await page.$('#h-rev')) return;
    await page.click('#reveal-btn');
    await answerCurrent(page);
  }
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true })).newPage();
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await login(page, SE, SP);   // creates the student row
  // F-3: AML_LOCKED for the FINAL names the nine modules (the UI offers no start button; reached through the API layer)
  await page.goto(BASE + '#/examenes'); await page.waitForSelector('.journey');
  const lockedMsg = await page.evaluate(async () => {
    const { api } = await import('./js/api.js');
    try { await api.startExam('FINAL'); return 'started'; } catch (e) { return `${e.code}|${e.message}`; }
  });
  assert(/^AML_LOCKED\|.*nueve módulos/.test(lockedMsg), `FINAL locked message: ${lockedMsg}`);
  const chLocked = await page.evaluate(async () => {
    const { api } = await import('./js/api.js');
    try { await api.startExam('CH2'); return 'not locked'; } catch (e) { return `${e.code}|${e.message}`; }
  });
  assert.strictEqual(chLocked, 'AML_LOCKED|Este examen todavía está bloqueado. Aprueba antes el capítulo anterior.', 'chapter message unchanged');
  ok('F-3 locked FINAL explains that all nine modules must be passed');
  errors.length = 0;   // the two refused calls above log «400 (Bad Request)» on purpose

  const uid = '(select id from auth.users where lower(email) = lower(%s))';
  sql(`insert into aml.student_progress (user_id, chapter_id, unlocked_at, passed_at, best_pct, last_pct)
       select ${uid}, id, now(), now(), 100, 100 from aml.chapters where id ~ '^CH'
       on conflict (user_id, chapter_id) do update set passed_at = excluded.passed_at, best_pct = 100, last_pct = 100,
         unlocked_at = coalesce(aml.student_progress.unlocked_at, excluded.unlocked_at)`, SE);
  sql(`insert into aml.student_progress (user_id, chapter_id, unlocked_at) select ${uid}, 'COMP', now() on conflict do nothing`, SE);

  await page.reload(); await page.waitForSelector('.journey .item:has-text("Simulacro final") .final-rule');

  // F-2: the FINAL card and the #/examenes header state the 85 % rule (configured pass_total_pct)
  const finalCard = page.locator('.journey .item:has-text("Simulacro final")');
  const rule = (await finalCard.locator('.final-rule').textContent()).trim();
  assert.strictEqual(rule, 'Para aprobar el simulacro necesitas al menos un 85 % de aciertos sobre las 60 preguntas; no hay mínimo por capítulo.', rule);
  assert((await page.textContent('.page-head p')).includes('El simulacro final se aprueba con al menos un 85 % de aciertos sobre el total'), 'header rule');
  ok('F-2 FINAL card and #/examenes header state the 85 % rule');
  sql(`update aml.chapters set pass_total_pct = 90 where id = 'FINAL'`);
  try {
    await page.reload(); await page.waitForSelector('.journey .item:has-text("Simulacro final") .final-rule');
    assert((await finalCard.locator('.final-rule').textContent()).includes('al menos un 90 %'), 'rule not taken from the configuration');
  } finally { sql(`update aml.chapters set pass_total_pct = 85 where id = 'FINAL'`); }
  await page.reload(); await page.waitForSelector('.journey .item:has-text("Simulacro final") .final-rule');
  await axe(page, '#/examenes (FINAL card with rule)');
  ok('F-2 the stated threshold follows aml.chapters.pass_total_pct (90 while configured, back to 85)');

  // COMP exam (threshold 1/1 only while it is generated: grading_config is frozen per attempt)
  // (random answers; retried while 0 of 15 are correct)
  for (let n = 0; ; n++) {
    sql(`update aml.chapters set pass_total_pct = 1, pass_chapter_pct = 1 where id = 'COMP'`);
    try {
      await page.locator(n ? 'button:has-text("Reintentar examen")'
        : '.journey .item:has-text("Disposiciones complementarias") button:has-text("Empezar examen")').click();
      await page.waitForSelector('#reveal-btn');
    } finally { sql(`update aml.chapters set pass_total_pct = 80, pass_chapter_pct = 80 where id = 'COMP'`); }
    await runExam(page);
    if (await page.$('#h-sum ~ .row .badge.ok')) break;
    assert(n < 4, 'COMP not passed with the 1 % threshold');
  }
  // F-5: the COMP result leads to the FINAL with an explicit label
  assert(!(await page.$('button:has-text("Continuar al siguiente capítulo")')), 'COMP result still says «siguiente capítulo»');
  await axe(page, 'COMP result');
  await page.click('button:has-text("Ir al Simulacro final")');
  ok('F-5 COMP result button reads «Ir al Simulacro final»');

  // F-2: FINAL ready screen states the rule before the first question
  await page.waitForSelector('#reveal-btn');
  assert((await page.textContent('.exam')).includes('Simulacro final'));
  const ready = (await page.textContent('.final-rule')).trim();
  assert.strictEqual(ready, 'Para aprobar el simulacro necesitas al menos un 85 % de aciertos sobre las 60 preguntas; no hay mínimo por capítulo.', ready);
  await axe(page, 'FINAL ready screen');
  await page.click('#reveal-btn'); await page.waitForSelector('.stem');
  assert(!(await page.$('.final-rule')), 'rule hidden while a question is shown');
  ok('F-2 FINAL ready screen states the 85 % rule before the first question');
  await answerCurrent(page);
  await runExam(page);

  // F-7: failed FINAL explains the overall 85 % rule only
  const pass = await page.textContent('#h-sum ~ p.small');
  if (await page.$('#h-sum ~ .row .badge.bad')) {
    assert(!pass.includes('preguntas del capítulo'), `failed FINAL mentions the chapter part: ${pass}`);
    assert(/al menos un 85% de aciertos sobre el total de las 60 preguntas \(no hay mínimo por capítulo\)/.test(pass), pass);
    ok('F-7 failed FINAL explains the overall 85 % rule only');
  } else console.log('SKIP F-7 (FINAL passed with random answers)');

  // F-1: one link per cited page, accessible names, each opens its own page
  const multi = page.locator('.review-q .pdf-links:has(a + a)').first();
  await multi.waitFor();
  const links = await multi.locator('a').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.getAttribute('aria-label'), a.textContent]));
  assert(/^Ver en el PDF: pág\. \d+( · \d+)+$/.test((await multi.textContent()).trim()), await multi.textContent());
  for (const [href, label, text] of links) {
    assert.strictEqual(href, `#/pdf/${text}`); assert.strictEqual(label, `Abrir el PDF en la página ${text}`);
  }
  await axe(page, 'FINAL result with per-page PDF links');
  const resultHash = new URL(page.url()).hash;
  const [lastHref, , lastPage] = links[links.length - 1];
  await multi.locator(`a[href="${lastHref}"]`).click();
  await page.waitForSelector('.pdf-page canvas', { timeout: 20000 }); await page.waitForTimeout(1500);
  assert.strictEqual(await page.inputValue('.pdf-tools input[type=number]'), lastPage, 'PDF opened at another page');
  ok(`F-1 correction lists ${links.length} page links (${links.map((l) => l[2]).join(', ')}); the last one opens page ${lastPage}`);

  // F-4: history chart threshold per module; FINAL best grade with one decimal like the history table
  await page.goto(BASE + '#/resultados'); await page.waitForSelector('main h1');
  const legend = await page.textContent('section:has(h2:text-is("Notas de examen")) .legend');
  assert(legend.includes('umbral de aprobado de cada examen (80% en los capítulos; 85% en el simulacro final)'), legend);
  assert(await page.$('section:has(h2:text-is("Notas de examen")) path.thr'), 'stepped threshold line');
  const rowPct = (await page.locator('tr:has(td:text-is("Simulacro final")) td:nth-child(4) b').first().textContent()).trim();
  const meter = (await page.locator('section:has(h2:text-is("Mejor nota por capítulo")) .meter:has-text("Simulacro final") b').textContent()).trim();
  assert.strictEqual(meter, rowPct, `best grade ${meter} vs history ${rowPct}`);
  const compRow = (await page.locator('tr:has(td:text-is("Disposiciones complementarias")) td:nth-child(4) b').first().textContent()).trim();
  const compMeter = (await page.locator('section:has(h2:text-is("Mejor nota por capítulo")) .meter:has-text("Disposiciones complementarias") b').textContent()).trim();
  assert.strictEqual(compMeter, compRow, `COMP best grade ${compMeter} vs history ${compRow}`);
  await page.screenshot({ path: `${OUT}/s11-history.png`, fullPage: true });
  await axe(page, '#/resultados (stepped threshold line)');
  ok(`F-4 chart legend «${await page.textContent('section:has(h2:text-is("Notas de examen")) .legend span')}»; best grades FINAL ${meter} = ${rowPct}, COMP ${compMeter} = ${compRow}`);

  // F-1 in practice feedback (runner)
  await page.goto(BASE + '#/repaso'); await page.click('button:has-text("Empezar repaso")');
  await page.waitForSelector('#reveal-btn'); await page.click('#reveal-btn'); await answerCurrent(page);
  await page.waitForSelector('.fb .pdf-links a');
  const fbLinks = await page.locator('.fb .pdf-links a').evaluateAll((as) => as.map((a) => a.getAttribute('aria-label')));
  assert(fbLinks.length >= 1 && fbLinks.every((l) => /^Abrir el PDF en la página \d+$/.test(l)), JSON.stringify(fbLinks));
  await axe(page, 'practice feedback');
  ok(`F-1 practice feedback shows ${fbLinks.length} page link(s)`);

  console.log('errors:', JSON.stringify(errors), 'result', resultHash);
  assert.strictEqual(errors.length, 0, 'console/page errors');
  console.log('FINAL RULES OK');
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
