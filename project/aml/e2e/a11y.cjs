// Accessibility audit (axe-core, WCAG 2.1 A/AA rules) of the main views, light and dark mode.
// Needs project/aml/e2e/.axe.min.js (npm pack axe-core; not committed) and the local dev servers.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://127.0.0.1:8000/blanqueo/';
const CFG = JSON.stringify({ url: 'http://127.0.0.1:54321', key: 'dev-anon-key' });
const STUDENT = process.env.STUDENT || 'e2e3@test.local:clave-e2e-3';
const ADMIN = process.env.ADMIN || 'admin@test.local:clave-admin-1';
const audit = (page) => page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations
  .map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, target: v.nodes.slice(0, 2).map((x) => x.target.join(' ')) })));
const AXE = fs.readFileSync(__dirname + '/.axe.min.js', 'utf8');

(async () => {
  const browser = await chromium.launch();
  const [email, pw] = STUDENT.split(':');
  const report = {};
  for (const scheme of ['light', 'dark']) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: scheme, bypassCSP: true })).newPage();
    await page.goto(BASE);
    await page.evaluate((c) => localStorage.setItem('aml-dev-config', c), CFG);
    await page.reload();
    await page.addScriptTag({ content: AXE });
    report[`${scheme}:login`] = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations
      .map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, target: v.nodes.slice(0, 2).map((x) => x.target.join(' ')) })));
    await page.fill('#email', email); await page.fill('#pass', pw); await page.click('button[type=submit]');
    await page.waitForSelector('.hero');
    for (const r of ['#/', '#/examenes', '#/temario', '#/repaso', '#/errores', '#/practica', '#/resultados', '#/resumen', '#/pdf/7']) {
      await page.goto(BASE + r); await page.waitForSelector('h1'); await page.waitForTimeout(1200);
      await page.addScriptTag({ content: AXE });
      report[`${scheme}:${r}`] = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations
        .map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, target: v.nodes.slice(0, 2).map((x) => x.target.join(' ')) })));
    }
    // exam question screen
    await page.goto(BASE + '#/examenes'); await page.waitForSelector('.journey');
    const btn = page.locator('.journey button:has-text("Repetir examen"), .journey button:has-text("Empezar examen"), .journey a:has-text("Continuar examen"), .journey button:has-text("Reintentar examen")').first();
    await btn.click();
    await page.waitForSelector('#reveal-btn, .stem');
    if (await page.$('#reveal-btn')) await page.click('#reveal-btn');
    await page.waitForSelector('.stem');
    await page.addScriptTag({ content: AXE });
    report[`${scheme}:exam-question`] = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations
      .map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, target: v.nodes.slice(0, 2).map((x) => x.target.join(' ')) })));
    // administration page, including the result-correction section with an affected-attempts table when available
    const ap = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: scheme, bypassCSP: true })).newPage();
    await ap.goto(BASE);
    await ap.evaluate((c) => localStorage.setItem('aml-dev-config', c), CFG);
    await ap.reload();
    const [aEmail, aPw] = ADMIN.split(':');
    await ap.fill('#email', aEmail); await ap.fill('#pass', aPw); await ap.click('button[type=submit]');
    await ap.waitForSelector('.hero');
    await ap.goto(BASE + '#/admin'); await ap.waitForSelector('#h-corr'); await ap.waitForTimeout(800);
    const more = ap.locator('button:has-text("Ver intentos afectados")');
    if (await more.count()) { await more.first().click(); await ap.waitForSelector('#h-corr ~ div table, #h-corr ~ div .empty'); }
    else { await ap.fill('#corr-q', 'Q-CH1-0001'); await ap.click('button:has-text("Buscar intentos")'); await ap.waitForSelector('text=Intentos con Q-CH1-0001'); }
    await ap.addScriptTag({ content: AXE });
    report[`${scheme}:#/admin`] = await audit(ap);
    // phone: open mobile menu (modal sheet, OPQA B-14)
    const mp = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: scheme, bypassCSP: true })).newPage();
    await mp.goto(BASE);
    await mp.evaluate((c) => localStorage.setItem('aml-dev-config', c), CFG);
    await mp.reload();
    await mp.fill('#email', email); await mp.fill('#pass', pw); await mp.click('button[type=submit]');
    await mp.waitForSelector('.hero');
    await mp.click('header.topbar button[aria-label="Abrir menú"]'); await mp.waitForSelector('#menu-sheet');
    await mp.addScriptTag({ content: AXE });
    report[`${scheme}:mobile-menu`] = await audit(mp);
  }
  const total = Object.values(report).reduce((a, v) => a + v.length, 0);
  for (const [k, v] of Object.entries(report)) if (v.length) console.log(k, JSON.stringify(v));
  console.log('pages audited:', Object.keys(report).length, JSON.stringify(Object.keys(report)));
  console.log('violation groups:', total);
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
