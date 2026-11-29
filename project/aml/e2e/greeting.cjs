// Greeting by local time (live, without reload), focus-ring behaviour and desktop centering.
// Uses the local dev API; the test account "celia@test.local" carries the Google-style name "Celia Prueba".
const { chromium } = require('playwright');
const assert = require('assert');
const BASE = 'http://127.0.0.1:8000/blanqueo/';
const CFG = JSON.stringify({ url: 'http://127.0.0.1:54321', key: 'dev-anon-key' });

// Fake clock close to real time (so auth tokens stay valid) + a whole-hour Etc/GMT zone so that
// the local time is HH:59:40, twenty seconds before a greeting boundary.
function plan(targetHour) {
  const now = Date.now();
  const t = new Date(now); t.setUTCMinutes(59, 40, 0);
  if (t.getTime() < now) t.setTime(t.getTime() + 3600e3);
  let off = (targetHour - t.getUTCHours() + 24) % 24; if (off > 14) off -= 24;   // UTC+off, within -10..+14
  const tz = off === 0 ? 'Etc/GMT' : `Etc/GMT${off > 0 ? '-' : '+'}${Math.abs(off)}`;  // Etc/GMT-2 == UTC+2
  return { time: t, tz };
}

async function session(browser, opts) {
  const ctx = await browser.newContext(opts);
  const p = await ctx.newPage();
  return { ctx, p };
}

(async () => {
  const browser = await chromium.launch();
  for (const [hour, before, after] of [[11, 'Buenos días', 'Buenas tardes'], [19, 'Buenas tardes', 'Buenas noches'], [4, 'Buenas noches', 'Buenos días']]) {
    const { time, tz } = plan(hour);
    const { ctx, p } = await session(browser, { timezoneId: tz, viewport: { width: 1440, height: 900 } });
    await p.clock.install({ time });
    await p.goto(BASE);
    await p.evaluate((c) => localStorage.setItem('aml-dev-config', c), CFG);
    await p.reload();
    await p.fill('#email', 'celia@test.local'); await p.fill('#pass', 'clave-celia'); await p.click('button[type=submit]');
    await p.waitForSelector('.hero h1');
    const local = await p.evaluate(() => new Date().toTimeString().slice(0, 8));
    const h1 = await p.textContent('.hero h1');
    assert.strictEqual(h1, `${before}, Celia`, `at ${local} expected "${before}, Celia", got "${h1}"`);
    await p.clock.fastForward(35000);                        // cross the boundary while the page stays open
    await p.waitForFunction((t) => document.querySelector('.hero h1')?.textContent === t, `${after}, Celia`, { timeout: 5000 });
    console.log(`${local} ${tz}: "${h1}" -> "${after}, Celia" (no reload)  OK`);
    await ctx.close();
  }

  // Focus: clicking must not leave a ring on <main>; keyboard focus still shows rings on controls
  const { p } = await session(browser, { viewport: { width: 1920, height: 1080 } });
  await p.goto(BASE); await p.evaluate((c) => localStorage.setItem('aml-dev-config', c), CFG); await p.reload();
  await p.fill('#email', 'celia@test.local'); await p.fill('#pass', 'clave-celia'); await p.click('button[type=submit]');
  await p.waitForSelector('.hero');
  await p.click('a[href="#/temario"]'); await p.waitForSelector('h1:has-text("Temario")');
  await p.mouse.click(1700, 600);
  const mainOutline = await p.evaluate(() => { const m = document.getElementById('main'); return { focused: document.activeElement === m, style: getComputedStyle(m).outlineStyle }; });
  assert(!(mainOutline.focused && mainOutline.style !== 'none'), `main shows an outline when focused: ${JSON.stringify(mainOutline)}`);
  await p.keyboard.press('Tab');
  const ring = await p.evaluate(() => { const a = document.activeElement; return { tag: a.tagName, outline: getComputedStyle(a).outlineStyle, width: getComputedStyle(a).outlineWidth }; });
  assert(ring.outline !== 'none' && ring.width !== '0px', `keyboard focus ring missing: ${JSON.stringify(ring)}`);
  console.log('focus: no ring on <main> after click; keyboard focus ring on', ring.tag, ring.outline, ring.width, ' OK');

  // Centering at common desktop widths
  for (const w of [1440, 1920, 2560]) {
    await p.setViewportSize({ width: w, height: 1000 });
    await p.goto(BASE + '#/'); await p.waitForSelector('.hero'); await p.waitForTimeout(200);
    const r = await p.evaluate(() => {
      const side = document.querySelector('.side').getBoundingClientRect();
      const m = document.querySelector('.main').getBoundingClientRect();
      return { left: Math.round(m.left - side.right), right: Math.round(innerWidth - m.right - (innerWidth - document.documentElement.clientWidth)), width: Math.round(m.width) };
    });
    assert(Math.abs(r.left - r.right) <= 2, `not centered at ${w}px: ${JSON.stringify(r)}`);
    console.log(`centering ${w}px: main ${r.width}px, margins ${r.left}/${r.right}  OK`);
    await p.screenshot({ path: `/tmp/claude-0/-home-user-diegomini01-glitch-github-io/18f7b0b4-d195-5e5b-ad1d-8a8b991fc2ee/scratchpad/shots/70-center-${w}.png` });
  }
  console.log('GREETING/FOCUS/CENTER OK');
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
