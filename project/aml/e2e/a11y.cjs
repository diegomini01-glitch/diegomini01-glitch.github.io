// Accessibility audit (axe-core, WCAG 2.1 A/AA rules) of the main views, light and dark mode.
// Needs project/aml/e2e/.axe.min.js (npm pack axe-core; not committed) and the local dev servers.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://127.0.0.1:8000/blanqueo/';
const CFG = JSON.stringify({ url: 'http://127.0.0.1:54321', key: 'dev-anon-key' });
const STUDENT = process.env.STUDENT || 'e2e3@test.local:clave-e2e-3';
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
    await page.waitForSelector('text=Mi preparación');
    for (const r of ['#/', '#/examenes', '#/temario', '#/repaso', '#/practica', '#/resultados', '#/pdf/7']) {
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
  }
  const total = Object.values(report).reduce((a, v) => a + v.length, 0);
  for (const [k, v] of Object.entries(report)) if (v.length) console.log(k, JSON.stringify(v));
  console.log('violation groups:', total);
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
