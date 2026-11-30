import { h, append, clear, icon, pct, CHAPTER_LABEL } from '../ui.js';
import { api } from '../api.js';
import { pdfIndex } from '../pdfviewer.js';

const RANGES = { CH1: [1, 2], CH2: [3, 16], CH3: [17, 25], CH4: [26, 33], CH5: [34, 37], CH6: [38, 43], CH7: [44, 49], CH8: [50, 65] };

export async function render(el) {
  const [d, ix] = await Promise.all([api.dashboard(), pdfIndex()]);
  const artNum = (id) => parseInt(id, 10);
  append(clear(el), 
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Temario'),
      h('p', null, `Toda la Ley 10/2010 está disponible desde el principio. ${d.source?.version || ''}`)),
      h('a', { class: 'btn', href: '#/pdf/1' }, icon('file'), 'Abrir el documento completo')),
    h('div', { class: 'grid' }, d.chapters.filter((c) => c.id !== 'FINAL').map((c) => {
      const arts = c.id === 'COMP' ? ix.articles.filter((a) => /^D/.test(a.id))
        : ix.articles.filter((a) => !/^D/.test(a.id) && artNum(a.id) >= RANGES[c.id][0] && artNum(a.id) <= RANGES[c.id][1]);
      return h('details', { class: 'card tight' },
        h('summary', { class: 'row', style: { cursor: 'pointer', listStyle: 'none' } },
          h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { class: 'title', style: { fontWeight: 600 } }, `${CHAPTER_LABEL[c.id]} · ${c.title}`),
            h('div', { class: 'small muted' }, `${c.article_range} · pág. ${c.pdf_page_start} · `,
              c.concepts_evaluated ? `dominio ${pct(c.mastery, 0)} (${c.concepts_evaluated}/${c.concepts_total} conceptos evaluados)` : 'sin evaluar todavía')),
          h('span', { class: `badge ${c.status === 'Aprobado' ? 'ok' : c.status === 'Bloqueado' ? '' : 'info'}` }, c.status)),
        h('div', { class: 'list', style: { marginTop: '10px' } },
          c.id === 'COMP' ? h('a', { class: 'item', href: '#/pdf/6' }, h('div', { class: 'body' }, h('div', { class: 'small' }, 'Preámbulo')), h('span', { class: 'xs muted' }, 'pág. 6')) : null,
          arts.map((a) => h('a', { class: 'item', href: `#/pdf/${a.page}`, style: { textDecoration: 'none' } },
            h('div', { class: 'body' }, h('div', { class: 'small' }, a.label)), h('span', { class: 'xs muted' }, `pág. ${a.page}`)))),
        h('div', { class: 'row', style: { marginTop: '12px' } },
          h('a', { class: 'btn sm', href: `#/pdf/${c.pdf_page_start}` }, icon('file'), 'Leer el capítulo'),
          c.unlocked ? h('a', { class: 'btn sm', href: `#/practica?c=${c.id}` }, icon('target'), 'Practicar este capítulo') : null));
    })));
}
