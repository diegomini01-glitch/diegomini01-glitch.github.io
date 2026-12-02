import { h, append, clear, passTotalPct } from '../ui.js';
import { api } from '../api.js';
import { chapterList } from './chapters.js';

export async function render(el) {
  const d = await api.dashboard();
  append(clear(el), 
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Exámenes'),
      h('p', null, 'Exámenes por capítulo con preguntas nuevas en cada intento. Para desbloquear el siguiente necesitas al menos un 80 % global y un 80 % en las preguntas del capítulo. ',
        `El simulacro final se aprueba con al menos un ${passTotalPct(d.chapters, 'FINAL')} % de aciertos sobre el total de sus preguntas, sin mínimo por capítulo.`))),
    h('div', { class: 'callout', style: { marginBottom: '16px' } },
      'Cada pregunta tiene su propio temporizador, que empieza al mostrarla y sigue corriendo aunque consultes el PDF o cambies de pestaña. ',
      'Puedes guardar y continuar más tarde entre una pregunta y la siguiente, también desde otro dispositivo.'),
    h('section', { class: 'card journey' }, chapterList(d.chapters, { exams: true })));
}
