// Horizontal overflow check at phone widths for every view (audit M-1). Needs a student with a finished exam + the admin.
const { chromium } = require('playwright');
const assert = require('assert');
const BASE = 'http://127.0.0.1:8000/blanqueo/';
const CFG = JSON.stringify({ url: 'http://127.0.0.1:54321', key: 'dev-anon-key' });
const [SE, SP] = (process.env.STUDENT || 'r2a@test.local:clave-r2-a').split(':');
async function login(p, e, pw) {
  await p.goto(BASE); await p.evaluate((c) => localStorage.setItem('aml-dev-config', c), CFG); await p.reload();
  await p.fill('#email', e); await p.fill('#pass', pw); await p.click('button[type=submit]'); await p.waitForSelector('.hero');
}
async function check(p, view, w) {
  await p.goto(BASE + view); await p.waitForSelector('main h1'); await p.waitForTimeout(700);
  const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(`${w}px ${view}: overflow ${o}px`); return o;
}
(async () => {
  const b = await chromium.launch(); let bad = [];
  for (const w of [360, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 800 } })).newPage();
    await login(p, SE, SP);
    await p.goto(BASE + '#/resultados'); await p.waitForSelector('main h1'); await p.waitForTimeout(500);
    const res = await p.evaluate(() => [...document.querySelectorAll('main a[href^="#/resultado/"]')].map((a) => a.getAttribute('href'))[0]);
    assert(res, 'student has no finished exam');
    for (const v of ['#/', '#/examenes', '#/temario', '#/repaso', '#/practica', '#/resultados', '#/resumen', '#/pdf/7', res])
      if (await check(p, v, w) > 0) bad.push(`${w} ${v}`);
    const a = await (await b.newContext({ viewport: { width: w, height: 800 } })).newPage();
    await login(a, 'admin@test.local', 'clave-admin-1');
    if (await check(a, '#/admin', w) > 0) bad.push(`${w} #/admin`);
  }
  await b.close();
  assert(!bad.length, 'overflow: ' + bad.join(', '));
  console.log('OVERFLOW OK');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
