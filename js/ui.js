// Pembantu DOM. Semua teks masuk lewat textContent / text node, tidak pernah lewat HTML.

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  if (tag === 'select' && attrs && attrs.value !== undefined) el.value = attrs.value;
  return el;
}

// replaceChildren yang membuang nilai kosong
export const fill = (el, ...children) => el.replaceChildren(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));

export const button = (label, onclick, cls = '', attrs = {}) => h('button', { type: 'button', class: 'btn ' + cls, onclick, ...attrs }, label);
export const link = (label, href, cls = '') => h('a', { href, class: 'btn ' + cls }, label);
export const hint = (...c) => h('p', { class: 'hint' }, ...c);
export const actions = (...c) => h('div', { class: 'actions' }, ...c);
export const pageHead = (title, ...extra) => h('div', { class: 'pagehead' }, h('h1', {}, title), ...extra);
export const section = (title, ...c) => h('section', { class: 'block' }, title ? h('h2', {}, title) : null, ...c);

let fieldNo = 0;
export function field(label, input, note) {
  input.id ||= `f${(fieldNo += 1)}`;
  if (note) input.setAttribute('aria-describedby', input.id + 'h');
  return h('div', { class: 'field' }, h('label', { for: input.id }, label), input, note ? h('p', { class: 'hint', id: input.id + 'h' }, note) : null);
}
export const textInput = (value, oninput, attrs = {}) => h('input', { type: 'text', autocomplete: 'off', value, oninput: (e) => oninput(e.target.value, e.target), ...attrs });
export const textArea = (value, oninput, attrs = {}) => h('textarea', { value, oninput: (e) => oninput(e.target.value, e.target), ...attrs });
export const select = (value, options, onchange) => h('select', { value: String(value), onchange: (e) => onchange(e.target.value, e.target) },
  options.map(([v, label]) => h('option', { value: String(v) }, label)));
export function fileInput(label, accept, onfiles, attrs = {}) {
  const input = h('input', {
    type: 'file', accept, ...attrs,
    onchange: () => { const files = [...input.files]; input.value = ''; if (files.length) onfiles(files); },
  });
  return field(label, input);
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4500);
}

export function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export const download = (name, text, type) => downloadBlob(name, new Blob([text], { type }));

export function confirmDialog(title, content, submit, onYes) {
  const dlg = document.getElementById('dlg');
  if (dlg.open) dlg.close();
  fill(dlg, h('h2', {}, title), typeof content === 'string' ? h('p', {}, content) : content, actions(
    button('Batal', () => dlg.close()),
    button(submit, () => { dlg.close(); onYes(); }, 'btn--primary')));
  dlg.showModal();
}
