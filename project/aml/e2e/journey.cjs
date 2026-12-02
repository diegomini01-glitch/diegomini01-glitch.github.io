// Full student journey through the real UI against the local dev API (project/aml/devserver).
const { chromium, devices } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const OUT = process.env.OUT || '/tmp/claude-0/-home-user-diegomini01-glitch-github-io/18f7b0b4-d195-5e5b-ad1d-8a8b991fc2ee/scratchpad/shots';
const BASE = process.env.BASE || 'http://127.0.0.1:8000/blanqueo/';
const CFG = JSON.stringify({ url: 'http://127.0.0.1:54321', key: 'dev-anon-key' });
const RUN = Date.now().toString(36);   // tags this run's report so re-runs on a shared database never pick an old one
const STUDENT = process.env.STUDENT || 'otra@test.local:clave-prueba-2';

async function login(page, email, pw) {
  await page.goto(BASE);
  await page.evaluate((c) => localStorage.setItem('aml-dev-config', c), CFG);
  await page.reload();
  await page.fill('#email', email); await page.fill('#pass', pw);
  await page.click('button[type=submit]');
  await page.waitForSelector('.hero', { timeout: 15000 });
}

async function answerCurrent(page) {
  await page.waitForSelector('.stem');
  if (await page.$('.opts input')) await page.locator('.opts input').first().check();
  for (const sel of await page.$$('.match select')) await sel.selectOption({ index: 1 });
  if (await page.$('.order li')) await page.locator('.order li button').nth(1).click();
  await page.locator('button:has-text("Confirmar respuesta")').click();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const [email, pw] = STUDENT.split(':');
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await login(page, email, pw);
  assert(!(await page.textContent('main')).includes('null'), 'stray null on dashboard');

  // «Repasar mis errores» before any failed question: explained empty state, no start button that cannot work (OPQA-B1)
  await page.goto(BASE + '#/errores'); await page.waitForSelector('h1:has-text("Repasar mis errores")');
  await page.waitForSelector('h2:has-text("Todavía no tienes errores que repasar"), button:has-text("Empezar repaso de errores")');
  const freshMistakes = Boolean(await page.$('h2:has-text("Todavía no tienes errores que repasar")'));
  if (freshMistakes) {
    assert(!(await page.$('button:has-text("Empezar repaso de errores")')), 'start button offered with nothing to review');
    assert(await page.$('main a[href="#/repaso"]:has-text("Repaso inteligente")'), 'empty state links to Repaso inteligente');
    assert(await page.$('main a[href="#/examenes"]:has-text("exámenes")'), 'empty state links to Exámenes');
    await page.screenshot({ path: `${OUT}/05-mistakes-empty.png`, fullPage: true });
  }
  console.log('mistakes page before the exam:', freshMistakes ? 'empty state' : 'start button (account already has mistakes)');

  // locked chapter explains why
  await page.click('a[href="#/examenes"]');
  await page.waitForSelector('text=Aprueba el examen de Capítulo I');

  // complete the Chapter I exam through the UI, pausing once between questions
  await page.click('button:has-text("Empezar examen")');
  for (let i = 0; i < 15; i++) {
    await page.waitForSelector('#reveal-btn');
    await page.click('#reveal-btn');
    await page.waitForSelector('.stem');
    assert(!(await page.$('button:has-text("Guardar y continuar más tarde")')), 'pause offered during an active question');
    if (i === 0) {   // side panel toggle label follows the panel (OPQA B-04)
      await page.click('.pdf-toggle'); await page.waitForSelector('.with-pdf .pdf');
      assert.strictEqual((await page.textContent('.pdf-toggle')).trim(), 'Cerrar PDF', 'PDF toggle label not updated');
      await page.click('.pdf-toggle'); await page.waitForFunction(() => !document.querySelector('.with-pdf'));
      assert.strictEqual((await page.textContent('.pdf-toggle')).trim(), 'Consultar PDF');
    }
    // option identifiers in the DOM are per-attempt random tokens, never the stored ids (a, b, v, f, l1, r2, i3…)
    const ids = await page.$$eval('.opts input, .match select option, .order li', (els) => els.map((e) => (e.tagName === 'LI' ? e.dataset.id : e.value)).filter(Boolean));
    assert(ids.length > 0, 'no option ids found');
    for (const v of ids) assert(/^x[0-9a-f]{16}$/.test(v), `non-opaque option id in the DOM: ${v}`);
    await answerCurrent(page);
    if (i === 5) {
      await page.click('button:has-text("Guardar y continuar más tarde")');
      await page.waitForSelector('text=Continuar donde lo dejaste');
      await page.click('a:has-text("Continuar examen")');
    }
  }
  await page.waitForSelector('text=Corrección detallada', { timeout: 20000 });
  await page.screenshot({ path: `${OUT}/10-result.png`, fullPage: true });
  assert.strictEqual(await page.locator('.review-q').count(), 15, 'review shows 15 questions');
  await page.click('.filters button:text-is("Incorrectas")');
  const wrong = await page.locator('.review-q').count();
  await page.click('.filters button:text-is("Correctas")');
  const right = await page.locator('.review-q').count();
  assert.strictEqual(wrong + right, 15, 'filters partition the questions');
  // report one incorrect question: the admin confirms it and corrects the result at the end of the journey
  await page.click('.filters button:text-is("Incorrectas")');
  const reported = wrong > 0;
  if (reported) {
    await page.locator('.review-q button:has-text("Informar de un problema")').first().click();
    await page.fill('dialog textarea', `Parece que hay dos opciones correctas (prueba e2e ${RUN})`);
    await page.click('dialog button:has-text("Enviar")');
    await page.waitForSelector('.review-q button:has-text("Informe enviado")');
  }
  const resultHash = new URL(page.url()).hash;
  await page.click('.filters button:text-is("Todas las preguntas")');
  const link = await page.locator('.review-q a[href^="#/pdf/"]').first().getAttribute('href');
  assert(/^#\/pdf\/\d+$/.test(link));
  await page.click(`a[href="${link}"]`);
  await page.waitForSelector('.pdf-page canvas', { timeout: 20000 });
  await page.waitForTimeout(1500);
  const shown = await page.inputValue('.pdf-tools input[type=number]');
  assert.strictEqual(shown, link.split('/').pop(), `PDF opened at page ${shown} instead of ${link}`);
  await page.fill('.pdf-tools input[type=search]', 'titular real');
  await page.press('.pdf-tools input[type=search]', 'Enter');
  await page.waitForSelector('.pdf-page .hl', { timeout: 30000 });
  await page.screenshot({ path: `${OUT}/11-pdf-search.png` });

  // with failed questions «Repasar mis errores» offers a session that really starts
  if (wrong > 0) {
    await page.goto(BASE + '#/errores'); await page.waitForSelector('button:has-text("Empezar repaso de errores")');
    assert(/preguntas? disponibles? sobre \d+ conceptos?/.test(await page.textContent('main')), 'mistakes count shown');
    await page.click('button:has-text("Empezar repaso de errores")');
    await page.waitForSelector('#reveal-btn');
    assert(!(await page.$('.callout.bad')), 'error box on mistakes session');
  }

  // practice with immediate feedback
  await page.goto(BASE + '#/repaso');
  await page.click('button:has-text("Empezar repaso")');
  await page.waitForSelector('#reveal-btn');
  await page.click('#reveal-btn');
  await answerCurrent(page);
  await page.waitForSelector('.fb');
  await page.screenshot({ path: `${OUT}/12-practice-feedback.png` });

  for (const r of ['#/resultados', '#/temario', '#/practica', '#/resumen', '#/examenes']) {
    await page.goto(BASE + r); await page.waitForSelector('h1'); await page.waitForTimeout(500);
    assert(!(await page.$('.callout.bad')), `error box on ${r}`);
  }
  await page.goto(BASE + '#/'); await page.waitForSelector('.hero');
  await page.waitForSelector('text=Capítulo II por secciones');
  await page.screenshot({ path: `${OUT}/13-dashboard-after.png`, fullPage: true });
  // nothing useful in browser storage: only the session and per-question request ids
  const store = await page.evaluate(() => [...Object.entries(localStorage), ...Object.entries(sessionStorage)]);
  console.log('storage keys:', JSON.stringify(store.map(([k]) => k.replace(/[0-9a-f-]{36}/g, '<uuid>'))));
  for (const [k, v] of store) {
    assert(/^(aml-auth.*|aml-dev-config|aml-req-[0-9a-f-]{36}-\d+)$/.test(k), `unexpected storage key ${k}`);
    assert(!/"(selected|pairs|order|correct|explanation|option_explanations|id_map)"|\bx[0-9a-f]{16}\b/.test(v), `answer data in storage key ${k}`);
  }

  // mobile
  const m = await browser.newContext({ ...devices['iPhone 13'] });
  const mp = await m.newPage();
  mp.on('pageerror', (e) => errors.push('MOBILE ' + e.message));
  await login(mp, email, pw);
  await mp.screenshot({ path: `${OUT}/20-mobile-dashboard.png` });
  assert(!(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'horizontal overflow on mobile dashboard');
  await mp.goto(BASE + '#/examenes'); await mp.waitForSelector('.journey');
  await mp.locator('.journey button:has-text("Empezar examen"), .journey button:has-text("Repetir examen"), .journey button:has-text("Reintentar examen")').first().click();
  await mp.waitForSelector('#reveal-btn'); await mp.click('#reveal-btn'); await mp.waitForSelector('.stem');
  await mp.screenshot({ path: `${OUT}/21-mobile-question.png` });
  await mp.click('button:has-text("Consultar PDF")'); await mp.waitForSelector('.pdf-overlay .pdf-page canvas', { timeout: 20000 });
  assert(/\d\d:\d\d/.test(await mp.locator('.pdf-overlay .timer').textContent()), 'remaining time hidden by the PDF overlay (OPQA B-05)');
  await mp.screenshot({ path: `${OUT}/22-mobile-pdf-overlay.png` });
  assert(!(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'horizontal overflow on mobile exam');

  // admin page
  const a = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  a.on('pageerror', (e) => errors.push('ADMIN ' + e.message));
  await login(a, 'admin@test.local', 'clave-admin-1');
  await a.goto(BASE + '#/admin'); await a.waitForSelector('text=Cobertura del banco');
  await a.waitForSelector('#h-corr');
  // every section renders, including the last two (OPQA B-02)
  for (const t of ['Cuentas autorizadas', 'Cobertura del banco', 'Informes de estudiantes', 'Corrección de resultados', 'Desactivar o reactivar una pregunta',
    'Estudiantes y adaptaciones de tiempo', 'Umbrales de aprobado', 'Preguntas con peor rendimiento', 'Errores técnicos del motor de exámenes']) {
    assert.strictEqual(await a.locator(`main h2:has-text("${t}")`).count(), 1, `admin section missing: ${t}`);
  }
  assert(!/[{}"]/.test(await a.locator('section:has(#h-cov) table').textContent()), 'raw JSON in the coverage table (OPQA B-20)');
  await a.screenshot({ path: `${OUT}/30-admin.png`, fullPage: true });
  if (reported) {
    // confirm the student's report, open the affected attempts, correct with a mandatory reason, check the history
    await a.locator(`.item:has-text("prueba e2e ${RUN}") button:has-text("Error confirmado")`).click();
    await a.click('dialog button:has-text("Confirmar error")');
    // this run's report only (re-runnable on a shared database)
    const mine = a.locator(`.item:has-text("prueba e2e ${RUN}"):has(button:has-text("Ver intentos afectados"))`);
    await mine.waitFor();
    await mine.locator('button:has-text("Ver intentos afectados")').click();
    const myRow = a.locator(`tr:has(td:has-text("${email}")):has(button:has-text("Corregir"))`).first();
    await myRow.waitFor();
    await myRow.locator('button:has-text("Corregir")').click();
    await a.fill('dialog textarea', 'corto');
    await a.click('dialog button:has-text("Continuar")');
    await a.waitForSelector('.toast:has-text("al menos 10 caracteres")');            // reason is mandatory
    assert.strictEqual(await myRow.locator('button:has-text("Corregir")').count(), 1, 'corrected without a valid reason');
    await myRow.locator('button:has-text("Corregir")').click();
    await a.fill('dialog textarea', 'Error confirmado en la prueba e2e: dos opciones correctas');
    await a.click('dialog button:has-text("Continuar")');
    await a.click('dialog button:has-text("Aplicar corrección")');
    await a.waitForSelector('.toast:has-text("Corrección aplicada")');
    await a.waitForSelector('td .badge:has-text("Corregida")');
    await a.waitForSelector('table td:has-text("Error confirmado en la prueba e2e")');
    assert(await a.locator('table td:has-text("admin@test.local")').count() > 0, 'history shows who corrected');
    await a.screenshot({ path: `${OUT}/31-admin-correction.png`, fullPage: true });
    // the student sees the correction note on the result
    await page.goto(BASE + resultHash);
    await page.waitForSelector('text=Resultado corregido');
    await page.waitForSelector('.review-q .badge:has-text("Correcta tras corrección")');
    await page.screenshot({ path: `${OUT}/14-result-corrected.png`, fullPage: true });
  }

  console.log('errors:', JSON.stringify(errors));
  assert.strictEqual(errors.length, 0, 'console/page errors');
  console.log('JOURNEY OK');
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
