// Regression checks for the operational audit of 2026-12-02 (OPERATIONAL_QA_REPORT.md, bugs B-02..B-21) against the local
// dev API. Needs a student with no open exam (STUDENT) and the admin. Each check prints one line; any failure exits 1.
const { chromium, devices } = require('playwright');
const assert = require('assert');
const BASE = process.env.BASE || 'http://127.0.0.1:8000/blanqueo/';
const CFG = JSON.stringify({ url: 'http://127.0.0.1:54321', key: 'dev-anon-key' });
const [SE, SP] = (process.env.STUDENT || 'opqa@test.local:clave-opqa').split(':');
const [AE, AP] = (process.env.ADMIN || 'admin@test.local:clave-admin-1').split(':');
const rpcName = (url) => (url.match(/\/rest\/v1\/rpc\/(aml_[a-z_]+)/) || [])[1];

async function login(p, e, pw) {
  await p.goto(BASE); await p.evaluate((c) => localStorage.setItem('aml-dev-config', c), CFG); await p.reload();
  await p.fill('#email', e); await p.fill('#pass', pw); await p.click('button[type=submit]'); await p.waitForSelector('.hero');
}
const ok = (name) => console.log('PASS', name);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const watch = (p, tag) => { p.on('pageerror', (e) => errors.push(`${tag} PAGEERROR ${e.message}`)); };

  // ---- B-13 legal pages: no CSP violation (inline style moved to the stylesheet), spacing kept
  {
    const p = await (await browser.newContext()).newPage();
    const cons = []; p.on('console', (m) => { if (m.type() === 'error') cons.push(m.text()); });
    for (const page of ['privacidad/', 'terminos/']) {
      await p.goto(BASE + page); await p.waitForSelector('h1');
      const mt = await p.$eval('.legal-foot', (e) => getComputedStyle(e).marginTop);
      assert.strictEqual(mt, '32px', `${page} footer spacing ${mt}`);
      assert(!(await p.$('[style]')), `${page} still has an inline style attribute`);
    }
    assert.deepStrictEqual(cons, [], 'console errors on legal pages: ' + cons.join(' | '));
    ok('B-13 legal pages without CSP errors');
  }

  // ---- B-16 one render per page load; B-19 not-found page offers a way back instead of «Reintentar»
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(); watch(page, 'DESKTOP');
  await login(page, SE, SP);
  {
    for (const [route, fn] of [['#/', 'aml_dashboard'], ['#/resultados', 'aml_results_history']]) {
      const calls = [];
      const on = (r) => { const n = rpcName(r.url()); if (n) calls.push(n); };
      await page.goto(BASE + route); await page.waitForSelector('main h1');
      page.on('request', on);
      await page.reload(); await page.waitForSelector('main h1'); await page.waitForTimeout(1500);
      page.off('request', on);
      const count = (n) => calls.filter((c) => c === n).length;
      assert.strictEqual(count('aml_whoami'), 1, `aml_whoami ×${count('aml_whoami')} on reload of ${route}: ${calls}`);
      assert.strictEqual(count(fn), 1, `${fn} ×${count(fn)} on reload of ${route}: ${calls}`);
      assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.routes), '1', 'route() ran more than once');
    }
    // in-app navigation still renders exactly once per hash change
    await page.click('a[href="#/examenes"]'); await page.waitForSelector('h1:has-text("Exámenes")');
    assert.strictEqual(await page.evaluate(() => document.documentElement.dataset.routes), '2');
    ok('B-16 single route run per load (whoami ×1, view RPC ×1)');

    await page.goto(BASE + '#/resultado/00000000-0000-4000-8000-000000000000');
    await page.waitForSelector('.callout:has-text("No se ha encontrado")');
    assert(await page.$('.callout a[href="#/"]:has-text("Inicio")'), 'not-found has no link to Inicio');
    assert(!(await page.$('.callout button:has-text("Reintentar")')), 'not-found still offers «Reintentar»');
    ok('B-19 not-found offers «Ir a Inicio»');
  }

  // ---- B-04 PDF toggle label, B-06 offline submit message + idempotent retry, B-18 no draft after confirm
  {
    await page.goto(BASE + '#/examenes'); await page.waitForSelector('.journey');
    if (await page.$('.journey button:has-text("Reiniciar")')) {          // re-runs: start from a fresh attempt
      await page.click('.journey button:has-text("Reiniciar")'); await page.click('dialog button:has-text("Reiniciar examen")');
      await page.waitForSelector('#reveal-btn');
      await page.goto(BASE + '#/examenes'); await page.waitForSelector('.journey');
    }
    const start = page.locator('.journey button:has-text("Empezar examen"), .journey button:has-text("Reintentar examen"), .journey button:has-text("Repetir examen"), .journey a:has-text("Continuar examen")').first();
    await start.click();
    await page.waitForSelector('#reveal-btn'); await page.click('#reveal-btn'); await page.waitForSelector('.stem');

    const toggle = page.locator('.pdf-toggle');
    assert.strictEqual((await toggle.textContent()).trim(), 'Consultar PDF');
    await toggle.click();
    await page.waitForSelector('.with-pdf .pdf');
    assert.strictEqual((await toggle.textContent()).trim(), 'Cerrar PDF', 'label did not switch to «Cerrar PDF»');
    assert.strictEqual(await toggle.getAttribute('aria-expanded'), 'true');
    await toggle.click();
    await page.waitForFunction(() => !document.querySelector('.with-pdf'));
    assert.strictEqual((await toggle.textContent()).trim(), 'Consultar PDF', 'label did not switch back');
    ok('B-04 PDF toggle label «Consultar PDF» / «Cerrar PDF»');

    const submits = [], drafts = [];
    page.on('requestfinished', async (r) => {
      const n = rpcName(r.url()); if (!n) return;
      const res = await r.response();
      if (n === 'aml_submit_answer') submits.push(res?.status());
      if (n === 'aml_save_draft') drafts.push(Date.now());
    });
    if (await page.$('.opts input')) await page.locator('.opts input').first().check();
    for (const sel of await page.$$('.match select')) await sel.selectOption({ index: 1 });
    if (await page.$('.order li')) await page.locator('.order li button').nth(1).click();
    await ctx.setOffline(true);
    await page.click('button:has-text("Confirmar respuesta")');
    const t = await page.waitForSelector('.toast:has-text("Sin conexión")', { timeout: 15000 });
    const msg = await t.textContent();
    assert(/Sin conexión con el servidor/.test(msg) && /no se duplicará/.test(msg), msg);
    assert(!/Ha ocurrido un error/.test(msg), msg);
    await ctx.setOffline(false);
    await page.click('button:has-text("Confirmar respuesta")');
    await page.waitForSelector('#reveal-btn', { timeout: 15000 });
    assert.deepStrictEqual(submits, [200], `submit reached the server ${submits.length} times: ${submits}`);
    ok('B-06 offline submit shows «Sin conexión…»; retry stored once');

    // next question: answer and confirm right away; no draft may be sent after the confirmation
    await page.click('#reveal-btn'); await page.waitForSelector('.stem');
    if (await page.$('.opts input')) await page.locator('.opts input').first().check();
    for (const sel of await page.$$('.match select')) await sel.selectOption({ index: 1 });
    if (await page.$('.order li')) await page.locator('.order li button').nth(1).click();
    const confirmedAt = Date.now();
    await page.click('button:has-text("Confirmar respuesta")');
    await page.waitForSelector('#reveal-btn', { timeout: 15000 });
    await page.waitForTimeout(2000);
    assert.strictEqual(drafts.filter((d) => d >= confirmedAt).length, 0, 'a draft was saved after the confirmed answer');
    ok('B-18 no draft save after a confirmed answer');
  }

  // ---- B-07 offline navigation to a view that is not loaded yet: Spanish message + working «Reintentar»
  {
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await c2.newPage(); watch(p, 'OFFLINE-VIEW');
    await login(p, SE, SP);
    await c2.setOffline(true);
    await p.click('aside a[href="#/resultados"]');
    const box = await p.waitForSelector('.callout.bad', { timeout: 15000 });
    const text = await box.textContent();
    assert(/Sin conexión/.test(text) && !/Failed|fetch|module|import/i.test(text), text);
    await c2.setOffline(false);
    await p.click('.callout.bad button:has-text("Reintentar")');
    await p.waitForSelector('h1:has-text("Mis resultados")', { timeout: 15000 });
    ok('B-07 offline view load: Spanish message, «Reintentar» works');
    await c2.close();
  }

  // ---- B-15 invalid / expired session returns to the login page WITH an explanation
  {
    const c3 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await c3.newPage();
    await login(p, SE, SP);
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('aml-auth')); s.access_token = 'corrupt.' + s.access_token.slice(8); localStorage.setItem('aml-auth', JSON.stringify(s)); });
    await p.reload();
    await p.waitForSelector('[role=alert]:has-text("Tu sesión ha caducado. Vuelve a iniciar sesión.")', { timeout: 15000 });
    assert(await p.$('#email'), 'not on the login page');
    await p.fill('#email', SE); await p.fill('#pass', SP); await p.click('button[type=submit]'); await p.waitForSelector('.hero');
    // expired access token + invalid refresh token
    await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('aml-auth')); s.expires_at = Math.floor(Date.now() / 1000) - 3600; s.refresh_token = 'invalid'; localStorage.setItem('aml-auth', JSON.stringify(s)); });
    await p.reload();
    await p.waitForSelector('[role=alert]:has-text("Tu sesión ha caducado")', { timeout: 15000 });
    // after an explicit sign-out the login page shows no expiry message
    await p.fill('#email', SE); await p.fill('#pass', SP); await p.click('button[type=submit]'); await p.waitForSelector('.hero');
    await p.click('aside button:has-text("Cerrar sesión")');
    await p.waitForSelector('#email');
    await p.waitForTimeout(800);
    assert(!(await p.$('[role=alert]:has-text("Tu sesión ha caducado")')), 'expiry message after a normal sign-out');
    ok('B-15 expired/invalid session -> login with «Tu sesión ha caducado…»');
    await c3.close();
  }

  // ---- B-14 mobile menu keyboard behaviour; B-05 timer visible over the phone PDF overlay
  {
    const m = await browser.newContext({ ...devices['iPhone 13'] });
    const p = await m.newPage(); watch(p, 'MOBILE');
    await login(p, SE, SP);
    const btn = p.locator('header.topbar button[aria-label="Abrir menú"]');
    assert.strictEqual(await btn.getAttribute('aria-expanded'), 'false');
    await btn.click();
    await p.waitForSelector('#menu-sheet');
    assert.strictEqual(await btn.getAttribute('aria-expanded'), 'true');
    assert(await p.evaluate(() => document.getElementById('menu-sheet').contains(document.activeElement)), 'focus not moved into the menu');
    for (let i = 0; i < 12; i++) await p.keyboard.press('Tab');
    assert(await p.evaluate(() => document.getElementById('menu-sheet').contains(document.activeElement)), 'Tab left the open menu');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.getElementById('menu-sheet'));
    assert.strictEqual(await btn.getAttribute('aria-expanded'), 'false');
    assert(await p.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Abrir menú'), 'focus not returned to the toggle');
    await btn.click(); await p.waitForSelector('#menu-sheet');
    await p.click('#menu-sheet a[href="#/resultados"]');
    await p.waitForSelector('h1:has-text("Mis resultados")');
    assert(!(await p.$('#menu-sheet')) && await btn.count() === 1, 'menu still open after navigating');
    ok('B-14 mobile menu: Escape, focus in/out, aria-expanded');

    await p.goto(BASE + '#/examenes'); await p.waitForSelector('.journey');
    await p.locator('.journey a:has-text("Continuar examen"), .journey button:has-text("Empezar examen")').first().click();
    await p.waitForSelector('#reveal-btn, .stem');
    if (await p.$('#reveal-btn')) await p.click('#reveal-btn');
    await p.waitForSelector('.stem');
    await p.click('button:has-text("Consultar PDF")');
    await p.waitForSelector('.pdf-overlay');
    const t1 = await p.locator('.pdf-overlay .timer').textContent();
    assert(await p.locator('.pdf-overlay .timer').isVisible(), 'timer hidden over the PDF overlay');
    assert(/\d\d:\d\d/.test(t1), t1);
    await p.waitForTimeout(2200);
    const t2 = await p.locator('.pdf-overlay .timer').textContent();
    assert.notStrictEqual(t1, t2, 'overlay timer does not tick');
    await p.click('.pdf-overlay button:has-text("Cerrar")');
    await p.waitForFunction(() => !document.querySelector('.pdf-overlay'));
    assert.strictEqual((await p.locator('.pdf-toggle').textContent()).trim(), 'Consultar PDF');
    ok(`B-05 phone PDF overlay shows the remaining time (${t1.trim()} -> ${t2.trim()})`);
    await m.close();
  }

  // ---- B-02 all admin sections, B-20 readable coverage, B-08/B-09/B-10 Spanish validation messages, B-21 dialog text
  {
    const a = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); watch(a, 'ADMIN');
    await login(a, AE, AP);
    await a.goto(BASE + '#/admin'); await a.waitForSelector('#h-corr');
    for (const t of ['Cuentas autorizadas', 'Cobertura del banco', 'Informes de estudiantes', 'Corrección de resultados',
      'Desactivar o reactivar una pregunta', 'Importar preguntas validadas', 'Estudiantes y adaptaciones de tiempo', 'Umbrales de aprobado',
      'Preguntas con peor rendimiento', 'Errores técnicos del motor de exámenes']) {
      assert(await a.locator(`main h2:has-text("${t}")`).count() === 1, `admin section missing: ${t}`);
    }
    const engine = await a.locator('section:has(#h-engine)').textContent();
    assert(/Sin errores registrados|·/.test(engine), engine);
    const cov = await a.locator('section:has(#h-cov) table').textContent();
    assert(!/[{}"]/.test(cov), 'raw JSON in the coverage table');
    assert(/aprobadas: \d+/.test(cov) && /Nivel \d: \d+/.test(cov) && /Teórica: \d+/.test(cov), cov.slice(0, 300));
    ok('B-02 every admin section rendered; B-20 coverage formatted');

    const toastText = async () => (await a.waitForSelector('.toast')).textContent();
    // thresholds: text and out-of-range values are rejected with a Spanish explanation, nothing is sent
    let sent = 0; a.on('request', (r) => { if (/aml_admin_set_(chapter_thresholds|student)/.test(r.url())) sent++; });
    for (const v of ['ochenta', '200/80', '0/0', '80,5/80']) {
      await a.locator('button[aria-label^="Editar umbral"]').first().click();
      await a.fill('dialog textarea', v); await a.click('dialog button:has-text("Guardar")');
      assert(/Valor no válido.*entre 1 y 100/.test(await toastText()), v);
      await a.evaluate(() => document.querySelector('.toast')?.remove());
    }
    // time factor: 5, 0,5 and abc rejected with the range explained
    const first = a.locator('section:has-text("Estudiantes y adaptaciones de tiempo") .item button:has-text("Cambiar")').first();
    for (const v of ['5', '0,5', 'abc']) {
      await first.click();
      assert(/entre 1,00 .*y 3,00/.test(await a.textContent('dialog')), 'time factor dialog does not explain the range');
      await a.fill('dialog textarea', v); await a.click('dialog button:has-text("Guardar")');
      assert(/entre 1,00 y 3,00/.test(await toastText()), v);
      await a.evaluate(() => document.querySelector('.toast')?.remove());
    }
    assert.strictEqual(sent, 0, 'invalid values were sent to the server');
    // import of a malformed JSON file
    await a.setInputFiles('input[type=file]', { name: 'roto.json', mimeType: 'application/json', buffer: Buffer.from('{bad json') });
    await a.click('button:has-text("Importar")');
    const imp = await toastText();
    assert(/no es un JSON válido/.test(imp) && !/Expected|position|Unexpected/.test(imp), imp);
    ok('B-08/B-09/B-10 Spanish validation messages, nothing sent');

    // B-21: reactivating a question with a confirmed error is refused with an explanation (only if one exists locally)
    const cand = a.locator('#h-corr ~ .list .item .title').first();
    if (await cand.count()) {
      const qid = (await cand.textContent()).split(' ')[0];
      await a.fill('input[aria-label="Identificador de la pregunta"]', qid);
      await a.evaluate(() => document.querySelector('.toast')?.remove());
      await a.click('button:text-is("Reactivar")');
      const refused = await toastText();
      assert(/error confirmado.*versión corregida/i.test(refused), 'reactivation of a confirmed error not refused: ' + refused);
      ok(`B-21 reactivation of ${qid} refused until a corrected version is imported`);
    } else console.log('SKIP B-21 UI check (no confirmed error in this database; covered by pytest)');
  }

  console.log('errors:', JSON.stringify(errors));
  assert.strictEqual(errors.length, 0, 'page errors');
  console.log('OPQA CHECKS OK');
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
