import { h, append, clear } from '../ui.js';
import { createViewer } from '../pdfviewer.js';
import { onCleanup } from '../app.js';

export async function render(el, { params }) {
  const v = createViewer({ page: Number(params[0]) || 1 });
  onCleanup(() => v.destroy());
  append(clear(el), 
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Documento PDF'),
      h('p', null, 'Ley 10/2010 · texto consolidado del BOE actualizado a 25 de noviembre de 2026 (documento original sin modificar).')),
      h('a', { class: 'btn sm', href: 'assets/Blanqueado.pdf', download: 'Blanqueado.pdf' }, 'Descargar PDF')),
    v.el);
}
