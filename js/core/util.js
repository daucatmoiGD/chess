// Small DOM and helper utilities shared by all views.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
export const clear = (el) => { el.replaceChildren(); return el; };

export function toast(msg, kind = '') {
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
  const t = h('div', { class: `toast ${kind}` }, msg);
  box.append(t);
  setTimeout(() => t.remove(), 4500);
}

export function modal(title, body, actions = []) {
  const close = () => back.remove();
  const back = h('div', { class: 'modal-back', onclick: (e) => e.target === back && close() },
    h('div', { class: 'modal', role: 'dialog', 'aria-label': title },
      h('h3', {}, title), body,
      h('div', { class: 'row end' }, actions.map((a) =>
        h('button', { class: `btn ${a.class || ''}`, onclick: async () => { if ((await a.onClick?.()) !== false) close(); } }, a.label)))));
  document.body.append(back);
  return close;
}
export const confirmBox = (title, text, okLabel = 'Confirm') => new Promise((resolve) => {
  modal(title, h('p', {}, text), [
    { label: 'Cancel', onClick: () => resolve(false) },
    { label: okLabel, class: 'danger', onClick: () => resolve(true) },
  ]);
});

export function download(name, text, type = 'text/plain') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export const pickFile = (accept) => new Promise((resolve) => {
  const input = h('input', { type: 'file', accept });
  input.addEventListener('change', async () => resolve(input.files[0] ? await input.files[0].text() : null));
  input.click();
});

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const field = (label, control, hint) =>
  h('label', { class: 'field' }, h('span', {}, label), control, hint ? h('small', {}, hint) : null);
export function select(options, value, onchange) {
  const s = h('select', { onchange: (e) => onchange(e.target.value) },
    options.map(([v, l]) => h('option', { value: v }, l)));
  s.value = String(value);
  return s;
}
export const numberInput = (value, min, max, onchange, step = 1) =>
  h('input', { type: 'number', value, min, max, step, onchange: (e) => {
    const n = Math.min(max, Math.max(min, Number(e.target.value) || min));
    e.target.value = n; onchange(n);
  } });
export const toggle = (label, checked, onchange) =>
  h('label', { class: 'check' }, h('input', { type: 'checkbox', checked, onchange: (e) => onchange(e.target.checked) }), h('span', {}, label));
/** Appends children, skipping null/false (native append would print "null"). */
export const add = (el, ...kids) => { el.append(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false)); return el; };
export const fill = (el, ...kids) => add(clear(el), ...kids);
