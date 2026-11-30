import { h, icon, clear } from './ui.js';

let seq = 0;

// Interactive answer input for one question. `q` is the public payload from the server (no answers).
export function answerInput(q, draft, onChange) {
  const id = `q${++seq}`;
  const notify = () => onChange?.(api.get());
  let api;

  if (q.type === 'single' || q.type === 'truefalse' || q.type === 'multi') {
    const multi = q.type === 'multi';
    const sel = new Set(draft?.selected || []);
    const fs = h('fieldset', { class: 'opts' },
      h('legend', { class: 'sr-only' }, multi ? 'Selecciona todas las respuestas correctas' : 'Selecciona una respuesta'),
      q.options.map((o, i) => {
        const inp = h('input', { type: multi ? 'checkbox' : 'radio', name: id, value: o.id, id: `${id}-${i}`, checked: sel.has(o.id) || null,
          onchange: () => { if (!multi) sel.clear(); inp.checked ? sel.add(o.id) : sel.delete(o.id); notify(); } });
        return h('label', { class: 'opt', for: `${id}-${i}` }, inp, h('span', null, o.text));
      }));
    api = { el: h('div', null, multi ? h('p', { class: 'callout small', style: { marginBottom: '10px' } },
                    'Puede haber varias respuestas correctas. Marca todas las que lo sean: solo puntúa la selección completa y exacta.') : null, fs),
            get: () => (sel.size ? { selected: [...sel] } : null),
            complete: () => sel.size > 0 };
    return api;
  }

  if (q.type === 'matching') {
    const pairs = { ...(draft?.pairs || {}) };
    const grid = h('div', { class: 'match' });
    q.left.forEach((l, i) => {
      const sid = `${id}-m${i}`;
      const select = h('select', { id: sid, onchange: () => { if (select.value) pairs[l.id] = select.value; else delete pairs[l.id]; notify(); } },
        h('option', { value: '' }, 'Elige…'), q.right.map((r) => h('option', { value: r.id, selected: pairs[l.id] === r.id || null }, r.text)));
      grid.append(h('label', { class: 'l', for: sid }, l.text), select);
    });
    api = { el: h('div', null, h('p', { class: 'callout small', style: { marginBottom: '10px' } },
                  'Relaciona cada elemento de la izquierda con su correspondencia. Puede sobrar alguna opción de la derecha.'), grid),
            get: () => (Object.keys(pairs).length ? { pairs: { ...pairs } } : null),
            complete: () => q.left.every((l) => pairs[l.id]) };
    return api;
  }

  if (q.type === 'ordering') {
    let order = draft?.order && draft.order.length === q.items.length ? [...draft.order] : q.items.map((x) => x.id);
    let touched = Boolean(draft?.order);
    const byId = Object.fromEntries(q.items.map((x) => [x.id, x]));
    const list = h('ol', { class: 'order', 'aria-label': 'Elementos a ordenar' });
    const live = h('p', { class: 'sr-only', 'aria-live': 'polite' });
    const draw = (focusId, dir) => {
      clear(list);
      order.forEach((oid, i) => {
        const up = h('button', { type: 'button', 'aria-label': `Subir: ${byId[oid].text}`, disabled: i === 0 || null, onclick: () => move(i, -1) }, icon('up'));
        const down = h('button', { type: 'button', 'aria-label': `Bajar: ${byId[oid].text}`, disabled: i === order.length - 1 || null, onclick: () => move(i, 1) }, icon('down'));
        list.append(h('li', { dataset: { id: oid } }, h('span', { class: 'n', 'aria-hidden': 'true' }, i + 1), h('span', { class: 't' }, byId[oid].text), up, down));
        if (oid === focusId) setTimeout(() => (dir < 0 ? (i === 0 ? down : up) : (i === order.length - 1 ? up : down)).focus(), 0);
      });
    };
    const move = (i, d) => {
      const j = i + d; if (j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]]; touched = true;
      live.textContent = `${byId[order[j]].text}: posición ${j + 1} de ${order.length}`;
      draw(order[j], d); notify();
    };
    draw();
    api = { el: h('div', null, h('p', { class: 'callout small', style: { marginBottom: '10px' } },
                  'Ordena los elementos con los botones de subir y bajar. Solo puntúa el orden completo correcto.'), list, live),
            get: () => ({ order: [...order] }),
            complete: () => touched || true };
    return api;
  }
  return { el: h('p', null, 'Tipo de pregunta no soportado.'), get: () => null, complete: () => false };
}

// Human-readable rendering of an answer or of the correct answer (corrections only)
export function describe(q, value) {
  if (!value) return 'Sin respuesta';
  if (q.type === 'matching') {
    const pairs = value.pairs || value;
    const r = Object.fromEntries((q.right || []).map((x) => [x.id, x.text]));
    return (q.left || []).map((l) => `${l.text} → ${pairs[l.id] ? r[pairs[l.id]] : '—'}`);
  }
  if (q.type === 'ordering') {
    const order = value.order || value;
    const t = Object.fromEntries((q.items || []).map((x) => [x.id, x.text]));
    return order.map((id, i) => `${i + 1}. ${t[id]}`);
  }
  const ids = Array.isArray(value) ? value : value.selected || [];
  const t = Object.fromEntries((q.options || []).map((o) => [o.id, o.text]));
  return ids.map((id) => t[id] ?? id);
}

export function describeEl(q, value) {
  const d = describe(q, value);
  if (Array.isArray(d)) return d.length > 1 ? h('ul', { class: 'why' }, d.map((x) => h('li', null, x))) : h('span', null, d[0] ?? 'Sin respuesta');
  return h('span', null, d);
}

// Options annotated with correct / chosen marks, plus the per-option explanations
export function annotatedOptions(q, answer, correction) {
  if (!['single', 'multi', 'truefalse'].includes(q.type)) return null;
  const chosen = new Set(answer?.selected || []);
  const right = new Set(correction.correct || []);
  return h('div', { class: 'opts', role: 'list' }, q.options.map((o) => {
    const isRight = right.has(o.id); const isChosen = chosen.has(o.id);
    const cls = isRight ? 'opt correct' : isChosen ? 'opt wrong' : 'opt';
    const mark = isRight ? h('span', { class: 'badge ok' }, icon('check'), 'Correcta')
      : isChosen ? h('span', { class: 'badge bad' }, icon('x'), 'Tu elección') : null;
    const expl = correction.option_explanations?.[o.id];
    return h('div', { class: cls, role: 'listitem' }, h('div', { style: { flex: 1 } },
      h('div', { class: 'row' }, h('span', { style: { flex: 1 } }, o.text), mark,
        isChosen && isRight ? h('span', { class: 'badge info' }, 'Tu elección') : null),
      expl ? h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, expl) : null));
  }));
}

// Student's matching/ordering answer with a per-line correct/incorrect mark (text + icon, never colour only)
export function describeMarked(q, value, correct) {
  if (!value || !['matching', 'ordering'].includes(q.type)) return describeEl(q, value);
  const lines = describe(q, value);
  let ok;
  if (q.type === 'matching') {
    const pairs = value.pairs || value, cp = correct.pairs || correct;
    ok = (q.left || []).map((l) => pairs[l.id] !== undefined && pairs[l.id] === cp[l.id]);
  } else {
    const order = value.order || value, co = correct.order || correct;
    ok = order.map((id, i) => id === co[i]);
  }
  return h('ul', { class: 'why marked' }, lines.map((t, i) => h('li', null,
    h('span', { class: `badge ${ok[i] ? 'ok' : 'bad'}`, style: { marginRight: '8px' } }, icon(ok[i] ? 'check' : 'x'), ok[i] ? 'correcto' : 'incorrecto'), t)));
}
