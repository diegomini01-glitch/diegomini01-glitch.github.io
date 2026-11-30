// Integrated viewer for the original PDF (unchanged file). Lazy page rendering, text layer, search,
// zoom, full screen, chapter/article navigation and direct page links.
import { h, clear, icon } from './ui.js';

const PDF_URL = new URL('../assets/Blanqueado.pdf', import.meta.url).href;
let libPromise, docPromise, indexPromise;

function lib() {
  if (!libPromise) {
    libPromise = import('../vendor/pdfjs/pdf-6.4.299.min.js').then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker-6.4.299.min.js', import.meta.url).href;
      return m;
    });
  }
  return libPromise;
}
function doc() { if (!docPromise) docPromise = lib().then((m) => m.getDocument({ url: PDF_URL, isEvalSupported: false }).promise); return docPromise; }
export function pdfIndex() { if (!indexPromise) indexPromise = fetch(new URL('../assets/pdf-index.json', import.meta.url)).then((r) => r.json()); return indexPromise; }

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function createViewer({ page = 1, compact = false, onClose } = {}) {
  let scale = 1, fitWidth = true, pdf, pagesEl, numPages = 64, current = page, observer, textCache = new Map();
  let results = [], resultIdx = -1, query = '';
  const rendered = new Map();
  const pageInput = h('input', { type: 'number', min: 1, max: 64, value: page, 'aria-label': 'Página' });
  const total = h('span', { class: 'small muted' }, '/ 64');
  const search = h('input', { type: 'search', placeholder: 'Buscar en el documento', 'aria-label': 'Buscar en el documento' });
  const status = h('span', { class: 'xs muted', 'aria-live': 'polite' });
  const chapterSel = h('select', { 'aria-label': 'Ir a capítulo' }, h('option', { value: '' }, 'Capítulo…'));
  const articleSel = h('select', { 'aria-label': 'Ir a artículo' }, h('option', { value: '' }, 'Artículo…'));
  const body = h('div', { class: 'pdf-body', tabindex: '0', 'aria-label': 'Contenido del PDF' });
  const root = h('section', { class: `pdf ${compact ? 'side-panel' : ''}`, 'aria-label': 'Documento PDF: Ley 10/2010' },
    h('div', { class: 'pdf-tools' },
      h('button', { class: 'btn sm', 'aria-label': 'Página anterior', onclick: () => goTo(current - 1) }, icon('arrowL')),
      pageInput, total,
      h('button', { class: 'btn sm', 'aria-label': 'Página siguiente', onclick: () => goTo(current + 1) }, icon('arrowR')),
      h('button', { class: 'btn sm', 'aria-label': 'Reducir', onclick: () => zoom(-0.15) }, icon('minus')),
      h('button', { class: 'btn sm', 'aria-label': 'Ampliar', onclick: () => zoom(0.15) }, icon('plus')),
      h('button', { class: 'btn sm', 'aria-label': 'Pantalla completa', onclick: fullscreen }, icon('expand')),
      chapterSel, articleSel,
      h('form', { class: 'row', style: { gap: '6px' }, onsubmit: (e) => { e.preventDefault(); runSearch(search.value); } },
        search, h('button', { class: 'btn sm', type: 'submit', 'aria-label': 'Buscar' }, icon('search')),
        h('button', { class: 'btn sm', type: 'button', 'aria-label': 'Resultado anterior', onclick: () => step(-1) }, icon('up')),
        h('button', { class: 'btn sm', type: 'button', 'aria-label': 'Resultado siguiente', onclick: () => step(1) }, icon('down'))),
      status,
      onClose ? h('button', { class: 'btn sm', onclick: onClose, style: { marginLeft: 'auto' } }, icon('x'), 'Cerrar') : null),
    body);

  pageInput.addEventListener('change', () => goTo(Number(pageInput.value)));
  let scrollRaf = 0;
  body.addEventListener('scroll', () => {
    cancelAnimationFrame(scrollRaf);
    scrollRaf = requestAnimationFrame(() => {
      const top = body.scrollTop + body.clientHeight * 0.3;
      let n = 1;
      for (const box of body.querySelectorAll('.pdf-page')) { if (box.offsetTop - body.offsetTop <= top) n = Number(box.dataset.page); else break; }
      if (n !== current) { current = n; pageInput.value = n; }
    });
  });
  chapterSel.addEventListener('change', () => { if (chapterSel.value) goTo(Number(chapterSel.value)); chapterSel.value = ''; });
  articleSel.addEventListener('change', () => { if (articleSel.value) goTo(Number(articleSel.value)); articleSel.value = ''; });
  window.addEventListener('resize', onResize);

  function onResize() { if (fitWidth) relayout(); }
  function widthScale(viewport) { const w = Math.max(240, body.clientWidth - 24); return w / viewport.width; }

  async function init() {
    body.append(h('p', { class: 'muted small' }, 'Cargando documento…'));
    try {
      pdf = await doc();
    } catch (e) {
      clear(body).append(h('div', { class: 'callout bad' }, 'No se pudo cargar el PDF. ',
        h('a', { href: PDF_URL, target: '_blank', rel: 'noopener' }, 'Abrir el archivo directamente')));
      return;
    }
    numPages = pdf.numPages; total.textContent = `/ ${numPages}`; pageInput.max = numPages;
    pdfIndex().then((ix) => {
      ix.chapters.forEach((c) => chapterSel.append(h('option', { value: c.page }, c.label)));
      ix.articles.forEach((a) => articleSel.append(h('option', { value: a.page }, a.label.length > 70 ? a.label.slice(0, 68) + '…' : a.label)));
    }).catch(() => {});
    await relayout();
    goTo(current, true);
  }

  async function relayout() {
    if (!pdf) return;
    const first = await pdf.getPage(1);
    const base = first.getViewport({ scale: 1 });
    if (fitWidth) scale = widthScale(base);
    clear(body); rendered.clear();
    observer?.disconnect();
    observer = new IntersectionObserver((entries) => {
      for (const en of entries) {
        const n = Number(en.target.dataset.page);
        if (en.isIntersecting) renderPage(n);
      }
    }, { root: body, rootMargin: '400px 0px', threshold: [0, 0.3, 0.6] });
    for (let n = 1; n <= numPages; n++) {
      const box = h('div', { class: 'pdf-page', dataset: { page: n }, id: `pdfp-${n}`, 'aria-label': `Página ${n}`, role: 'region' });
      box.style.width = Math.floor(base.width * scale) + 'px';
      box.style.height = Math.floor(base.height * scale) + 'px';
      body.append(box); observer.observe(box);
    }
  }

  async function renderPage(n) {
    if (rendered.has(n)) return rendered.get(n);
    const p = (async () => {
      const m = await lib();
      const page = await pdf.getPage(n);
      const vp = page.getViewport({ scale });
      const box = body.querySelector(`[data-page="${n}"]`); if (!box) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = h('canvas', { 'aria-hidden': 'true' });
      canvas.width = Math.floor(vp.width * ratio); canvas.height = Math.floor(vp.height * ratio);
      canvas.style.width = Math.floor(vp.width) + 'px'; canvas.style.height = Math.floor(vp.height) + 'px';
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vp, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null }).promise;
      const tl = h('div', { class: 'tl textLayer' });
      tl.style.setProperty('--scale-factor', vp.scale);
      clear(box).append(canvas, tl);
      try {
        const layer = new m.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: vp });
        await layer.render();
      } catch { /* text layer is optional */ }
      if (query) highlight(box);
    })();
    rendered.set(n, p);
    return p;
  }

  function goTo(n, instant) {
    n = Math.max(1, Math.min(numPages, Number(n) || 1));
    current = n; pageInput.value = n;
    const el = body.querySelector(`[data-page="${n}"]`);
    if (el) body.scrollTo({ top: el.offsetTop - body.offsetTop - 8, behavior: instant ? 'auto' : 'smooth' });
  }

  function zoom(d) { fitWidth = false; scale = Math.max(0.5, Math.min(3, scale + d)); const keep = current; relayout().then(() => goTo(keep, true)); }

  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else root.requestFullscreen?.().then(() => { if (fitWidth) setTimeout(relayout, 150); });
  }

  async function pageText(n) {
    if (textCache.has(n)) return textCache.get(n);
    const page = await pdf.getPage(n);
    const tc = await page.getTextContent();
    const t = norm(tc.items.map((i) => i.str).join(' '));
    textCache.set(n, t); return t;
  }

  async function runSearch(q) {
    query = norm(q.trim()); results = []; resultIdx = -1;
    body.querySelectorAll('.hl').forEach((e) => e.classList.remove('hl'));
    if (query.length < 2) { status.textContent = ''; return; }
    status.textContent = 'Buscando…';
    for (let n = 1; n <= numPages; n++) {
      const t = await pageText(n);
      let i = t.indexOf(query); let c = 0;
      while (i !== -1) { c++; i = t.indexOf(query, i + query.length); }
      if (c) results.push({ page: n, count: c });
    }
    const totalHits = results.reduce((a, r) => a + r.count, 0);
    status.textContent = totalHits ? `${totalHits} resultados en ${results.length} páginas` : 'Sin resultados';
    body.querySelectorAll('.pdf-page').forEach((b) => highlight(b));
    if (results.length) step(1);
  }
  function highlight(box) {
    if (!query) return;
    box.querySelectorAll('.tl span').forEach((sp) => { if (norm(sp.textContent).includes(query)) sp.classList.add('hl'); });
  }
  function step(d) {
    if (!results.length) return;
    resultIdx = (resultIdx + d + results.length) % results.length;
    goTo(results[resultIdx].page);
    status.textContent = `Página ${results[resultIdx].page} · ${resultIdx + 1}/${results.length} páginas con resultados`;
  }

  init();
  return { el: root, goTo, destroy() { observer?.disconnect(); window.removeEventListener('resize', onResize); } };
}

export const pdfHref = (page) => `#/pdf/${page}`;
