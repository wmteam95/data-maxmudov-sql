// Sozlamalar: mavzular, shriftlar, masshtab, versiya.
import { $, h, store, toast, modal } from './util.js';
import { call } from './bridge.js';

export const THEMES = [
  { id: 'light', name: "Yorug'", note: 'Kunduzi' },
  { id: 'dark', name: 'Tun', note: 'Kechqurun' },
  { id: 'sepia', name: 'Kitob', note: "Uzoq o'qish" },
  { id: 'ocean', name: 'Okean', note: "To'q ko'k" },
  { id: 'graphite', name: 'Grafit', note: 'Juda to\'q' },
  { id: 'contrast', name: 'Yuqori kontrast', note: 'Aniq chegaralar' },
  { id: 'system', name: 'Tizim', note: 'Windows bo\'yicha' },
];

const LESSON_FONTS = [
  { id: 'segoe', name: 'Segoe UI (Windows)', css: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif' },
  { id: 'inter', name: 'Inter', css: 'Inter, "Segoe UI", sans-serif' },
  { id: 'serif', name: 'Noto Serif (kitobiy)', css: '"Noto Serif", Georgia, serif' },
];
const EDITOR_FONTS = [
  { id: 'cascadia', name: 'Cascadia Mono', css: '"Cascadia Mono", "Cascadia Code", Consolas, "JetBrains Mono", monospace' },
  { id: 'consolas', name: 'Consolas (SSMS kabi)', css: 'Consolas, "Cascadia Mono", "JetBrains Mono", monospace' },
  { id: 'jetbrains', name: 'JetBrains Mono', css: '"JetBrains Mono", Consolas, monospace' },
];
const SCALES = [0.9, 1, 1.1, 1.25];

const DEFAULTS = { theme: 'light', scale: 1, lessonFont: 'segoe', lessonSize: 15, editorFont: 'cascadia', editorSize: 14, autoUpdate: true };
export const settings = { ...DEFAULTS, ...store.get('settings', {}) };
// Eski versiyadagi tun rejimi sozlamasini ko'chirish
if (store.get('dark', null) === true && !store.get('settings', null)) settings.theme = 'dark';

const sysDark = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = [];
export function onSettingsChange(fn) { listeners.push(fn); }

export function resolvedTheme() {
  return settings.theme === 'system' ? (sysDark.matches ? 'dark' : 'light') : settings.theme;
}

export function applySettings() {
  const root = document.documentElement;
  root.dataset.theme = resolvedTheme();
  root.style.setProperty('--lesson-font', (LESSON_FONTS.find((f) => f.id === settings.lessonFont) || LESSON_FONTS[0]).css);
  root.style.setProperty('--lesson-size', settings.lessonSize + 'px');
  root.style.setProperty('--mono', (EDITOR_FONTS.find((f) => f.id === settings.editorFont) || EDITOR_FONTS[0]).css);
  root.style.setProperty('--editor-size', settings.editorSize + 'px');
  call('setZoom', { factor: settings.scale }).catch(() => {});
  store.set('settings', settings);
  listeners.forEach((fn) => fn(settings));
}
sysDark.addEventListener('change', () => { if (settings.theme === 'system') applySettings(); });

function set(k, v) { settings[k] = v; applySettings(); }

// Ctrl + g'ildirak / Ctrl + +/- bilan masshtab
window.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  const i = SCALES.indexOf(settings.scale);
  const next = SCALES[Math.max(0, Math.min(SCALES.length - 1, (i < 0 ? 1 : i) + (e.deltaY < 0 ? 1 : -1)))];
  if (next !== settings.scale) { set('scale', next); toast(`Masshtab: ${Math.round(next * 100)}%`); }
}, { passive: false });

// ---------------- Mavzu kartochkasi (kichik ko'rinish) ----------------
function preview(themeId) {
  const prev = (t) => h('div', { class: 'tc-prev', 'data-theme': t },
    h('div', { class: 'tc-side' }, h('i', { class: 'a' }), h('i'), h('i', { style: 'width:80%' }), h('i', { style: 'width:60%' }), h('i')),
    (() => {
      const ed = h('div', { class: 'tc-ed' });
      ed.innerHTML = '<span class="k">SELECT</span> name, score\n<span class="k">FROM</span> customers\n<span class="k">WHERE</span> country = <span class="s">\'USA\'</span>\n  <span class="k">AND</span> score &gt; <span class="n">500</span>;\n<span class="c">-- 2 qator</span>';
      return ed;
    })());
  if (themeId === 'system') return h('div', { class: 'tc-sys' }, prev('light'), prev('dark'));
  return prev(themeId);
}

function seg(options, value, onPick, fmt = (x) => x) {
  const box = h('div', { class: 'seg' });
  options.forEach((o) => {
    const b = h('button', { class: o === value ? 'on' : '' }, fmt(o));
    b.onclick = () => { onPick(o); [...box.children].forEach((x) => x.classList.toggle('on', x === b)); };
    box.append(b);
  });
  return box;
}

function select(list, value, onPick) {
  const s = h('select', {}, list.map((f) => h('option', { value: f.id }, f.name)));
  s.value = value;
  s.onchange = () => onPick(s.value);
  return s;
}

// ---------------- Yangilanish ----------------
export async function checkUpdate(silent) {
  try {
    const r = await call('checkUpdate');
    store.set('lastUpdateCheck', Date.now());
    if (r.hasUpdate) showUpdateBanner(r);
    else if (!silent) toast('Sizda eng so\'nggi versiya: ' + r.current, 'ok');
    return r;
  } catch (e) {
    if (!silent) toast('Tekshirib bo\'lmadi: ' + e.message, 'err');
    return null;
  }
}

export function showUpdateBanner(r) {
  const b = $('#updateBanner');
  b.innerHTML = '';
  const btn = h('button', { class: 'btn small primary' }, 'Yangilash');
  btn.onclick = () => installUpdate(r, btn);
  b.append(
    h('span', {}, '🎉 Yangi versiya: ', h('strong', {}, r.latest), ` (sizda ${r.current})`),
    r.notes ? h('button', { class: 'link-btn', onclick: () => modal(`Nima yangi — ${r.latest}`, notesEl(r.notes)) }, 'Nima yangi?') : null,
    h('span', { class: 'spacer' }),
    btn,
    h('button', { class: 'icon-btn small', title: 'Keyinroq', onclick: () => b.classList.add('hidden') }, '✕'));
  b.classList.remove('hidden');
}

async function installUpdate(r, btn) {
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Yuklanmoqda…';
  try {
    await call('installUpdate', { url: r.url, version: r.latest });
    btn.textContent = 'O\'rnatilmoqda…';
  } catch (e) {
    toast('Yangilab bo\'lmadi: ' + e.message, 'err');
    btn.disabled = false;
    btn.textContent = 'Qayta urinish';
  }
}

function notesEl(md) {
  const box = h('div', { class: 'prose', style: 'font-size:14px' });
  (md || '').split('\n').forEach((line) => {
    const t = line.trim();
    if (!t) return;
    if (t.startsWith('- ') || t.startsWith('* ')) box.append(h('div', {}, '• ' + t.slice(2)));
    else if (t.startsWith('#')) box.append(h('h3', { style: 'margin:10px 0 4px' }, t.replace(/^#+\s*/, '')));
    else box.append(h('p', {}, t));
  });
  return box;
}
export { notesEl };

// ---------------- Sozlamalar oynasi ----------------
export async function openSettings(extra = {}) {
  const body = h('div');

  // Mavzu
  const grid = h('div', { class: 'theme-grid' });
  THEMES.forEach((t) => {
    const card = h('button', { class: 'theme-card' + (settings.theme === t.id ? ' active' : '') },
      preview(t.id),
      h('div', { class: 'tc-name' }, t.name, h('small', {}, t.note)));
    card.onclick = () => {
      set('theme', t.id);
      [...grid.children].forEach((c) => c.classList.toggle('active', c === card));
    };
    grid.append(card);
  });
  body.append(h('div', { class: 'set-sec' }, h('h3', {}, 'Mavzu'), grid));

  // Shrift va o'lcham
  const fp = h('div', { class: 'font-preview' }, 'Dars matni shunday ko\'rinadi. ', h('code', {}, 'SELECT * FROM customers;'));
  body.append(h('div', { class: 'set-sec' }, h('h3', {}, 'Shrift va o\'lcham'),
    h('div', { class: 'set-row' }, h('label', {}, 'Interfeys masshtabi'),
      h('div', { class: 'ctl' }, seg(SCALES, settings.scale, (v) => set('scale', v), (v) => Math.round(v * 100) + '%'),
        h('span', { class: 'upd-status' }, 'yoki Ctrl + g\'ildirak'))),
    h('div', { class: 'set-row' }, h('label', {}, 'Dars matni shrifti'),
      h('div', { class: 'ctl' }, select(LESSON_FONTS, settings.lessonFont, (v) => set('lessonFont', v)),
        seg([14, 15, 16, 18, 20], settings.lessonSize, (v) => set('lessonSize', v), (v) => v + 'px'))),
    h('div', { class: 'set-row' }, h('label', {}, 'SQL editor shrifti'),
      h('div', { class: 'ctl' }, select(EDITOR_FONTS, settings.editorFont, (v) => set('editorFont', v)),
        seg([12, 13, 14, 16, 18, 20], settings.editorSize, (v) => set('editorSize', v), (v) => v + 'px'))),
    fp));

  // Dastur haqida va yangilanish
  let info = { version: '—' };
  try { info = await call('appInfo'); } catch { /* */ }
  const status = h('span', { class: 'upd-status' }, '');
  const chk = h('button', { class: 'btn small' }, 'Yangilanishni tekshirish');
  chk.onclick = async () => {
    chk.disabled = true;
    status.className = 'upd-status';
    status.textContent = 'Tekshirilmoqda…';
    const r = await checkUpdate(true);
    chk.disabled = false;
    if (!r) { status.textContent = 'Internetga ulanib bo\'lmadi'; return; }
    if (r.hasUpdate) { status.className = 'upd-status new'; status.textContent = `Yangi versiya bor: ${r.latest}`; }
    else { status.className = 'upd-status ok'; status.textContent = '✓ Eng so\'nggi versiya o\'rnatilgan'; }
  };
  const auto = h('input', { type: 'checkbox' });
  auto.checked = settings.autoUpdate;
  auto.onchange = () => set('autoUpdate', auto.checked);
  body.append(h('div', { class: 'set-sec' }, h('h3', {}, 'Dastur haqida'),
    h('div', { class: 'set-row wide-left' },
      h('div', { class: 'about-app' }, h('span', { class: 'brand-mark dm' }, 'DM'),
        h('div', {}, h('strong', {}, 'Data Maxmudov — SQL'), h('div', { class: 'upd-status' }, 'Versiya ' + info.version))),
      h('div', { class: 'ctl' }, chk, status)),
    h('div', { class: 'set-row' }, h('label', {}, 'Avtomatik tekshirish'),
      h('label', { class: 'ctl', style: 'font-size:13px' }, auto, 'Dastur ochilganda yangi versiyani tekshirish (kuniga 1 marta)')),
    h('div', { class: 'set-row' }, h('label', {}, 'Boshqa'),
      h('div', { class: 'ctl' },
        h('button', { class: 'btn small ghost', onclick: () => extra.whatsNew && extra.whatsNew() }, 'Nima yangi'),
        h('button', { class: 'btn small ghost', onclick: () => extra.connection && extra.connection() }, 'SQL Server ulanishi'),
        h('button', { class: 'btn small ghost', onclick: () => call('openExternal', { url: 'https://github.com/wmteam95/data-maxmudov-sql' }) }, 'Manba kodi (GitHub)')))));

  modal('Sozlamalar', body, true);
}
