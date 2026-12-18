// Global qidiruv (Ctrl+K): darslar va mashqlar bo'yicha, natijalar guruhlarga ajratilgan.
import { $, h } from './util.js';

const LEVEL = { oson: 'Oson', orta: "O'rtacha", qiyin: 'Qiyin' };

// O'zbekcha apostroflar (o', o‘, oʻ, o`) va katta-kichik harf farqi bir xil hisoblanadi
const norm = (s) => String(s || '').toLowerCase().replace(/[ʻʼ‘’`´]/g, "'").replace(/\s+/g, ' ');
const textOf = (html) => {
  const d = document.createElement('div');
  d.innerHTML = String(html || '').replace(/<\/(p|h\d|li|div|pre|tr|td|th|blockquote)>|<br\s*\/?>/gi, ' $&');
  return (d.textContent || '').replace(/\s+/g, ' ').trim();
};

let ctx = null;
let lessonIndex = null;
let active = -1;
let items = [];

/**
 * ctx: { lessons(): dars ro'yxati, pack(): Promise<mashqlar paketi | null>,
 *        openLesson(l), openProblem(id) }
 */
export function initSearch(c) {
  ctx = c;
  const input = $('#searchInput');
  const panel = $('#searchPanel');
  let timer = null;
  input.addEventListener('input', () => { $('#searchClear').classList.toggle('hidden', !input.value); clearTimeout(timer); timer = setTimeout(run, 120); });
  input.addEventListener('focus', () => { if (input.value.trim()) run(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[active]) items[active].go(); else if (items[0]) items[0].go(); }
    else if (e.key === 'Escape') { close(); input.blur(); }
  });
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('.search')) close(); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.focus(); input.select(); }
  }, true);
  $('#searchClear').onclick = () => { input.value = ''; close(); input.focus(); };

  function close() { panel.classList.add('hidden'); active = -1; }
  function move(d) {
    if (!items.length) return;
    active = (active + d + items.length) % items.length;
    items.forEach((it, i) => it.el.classList.toggle('active', i === active));
    items[active].el.scrollIntoView({ block: 'nearest' });
  }

  async function run() {
    const q = norm(input.value.trim());
    $('#searchClear').classList.toggle('hidden', !q);
    if (q.length < 2) { close(); return; }
    const words = q.split(' ').filter(Boolean);
    const lessons = searchLessons(words);
    let problems = [];
    let packErr = false;
    try { const p = await ctx.pack(); problems = p ? searchProblems(p, words) : []; } catch { packErr = true; }
    if (norm(input.value.trim()) !== q) return; // foydalanuvchi yozishda davom etdi

    panel.innerHTML = '';
    items = [];
    active = -1;
    const mark = (text) => highlight(text, words);

    const group = (title, list, render, empty) => {
      const col = h('div', { class: 'sr-col' });
      panel.append(col);
      col.append(h('div', { class: 'sr-head' }, title, h('span', { class: 'cnt' }, String(list.length))));
      if (!list.length) { col.append(h('div', { class: 'sr-empty' }, empty)); return; }
      list.forEach((x) => {
        const it = render(x);
        const el = h('button', { class: 'sr-item', onclick: () => it.go() }, it.body);
        el.addEventListener('mousemove', () => { if (active !== items.indexOf(it)) { active = items.indexOf(it); items.forEach((o, i) => o.el.classList.toggle('active', i === active)); } });
        it.el = el;
        items.push(it);
        col.append(el);
      });
    };

    group('Darslar', lessons, (r) => ({
      body: [h('span', { class: 'sr-ico' }, '📘'), h('span', { class: 'sr-main' },
        h('span', { class: 'sr-title' }, mark(`${r.no}. ${r.l.title}`)),
        h('span', { class: 'sr-sub' }, r.snippet ? mark(r.snippet) : r.l.section.title))],
      go: () => { close(); input.blur(); ctx.openLesson(r.l); },
    }), 'Darslarda topilmadi');

    group('Mashqlar', problems, (r) => ({
      body: [h('span', { class: 'sr-ico' }, '🎯'), h('span', { class: 'sr-main' },
        h('span', { class: 'sr-title' }, mark(`#${r.p.no}. ${r.p.title}`), r.done ? h('span', { class: 'sr-done' }, ' ✓') : null),
        h('span', { class: 'sr-sub' }, h('span', { class: 'lvl lvl-' + r.p.level }, LEVEL[r.p.level] || r.p.level), ' · ', mark(r.p.tags.join(', '))))],
      go: () => { close(); input.blur(); ctx.openProblem(r.p.id); },
    }), packErr ? 'Mashqlarni yuklab bo\'lmadi' : 'Mashqlarda topilmadi');

    panel.classList.remove('hidden');
    placePanel();
  }
  // Oyna tor bo'lsa, panel ekrandan chiqib ketmasin
  function placePanel() {
    panel.style.left = '0px';
    const box = panel.parentElement.getBoundingClientRect();
    const r = panel.getBoundingClientRect();
    const over = r.right - (innerWidth - 12);
    if (over > 0) panel.style.left = Math.max(-box.left + 12, -over) + 'px';
  }
  addEventListener('resize', () => { if (!panel.classList.contains('hidden')) placePanel(); });
}

function buildLessonIndex() {
  lessonIndex = ctx.lessons().map((l, i) => ({ l, no: i + 1, title: norm(l.title), section: norm(l.section.title), body: textOf(l.content) }));
}

function searchLessons(words) {
  if (!lessonIndex || lessonIndex.length !== ctx.lessons().length) buildLessonIndex();
  const out = [];
  for (const x of lessonIndex) {
    const body = norm(x.body);
    let score = 0;
    let ok = true;
    for (const w of words) {
      if (x.title.includes(w)) score += 10;
      else if (x.section.includes(w)) score += 4;
      else if (body.includes(w)) score += 1 + Math.min(body.split(w).length - 2, 4);
      else { ok = false; break; }
    }
    if (!ok) continue;
    // Matndagi birinchi moslik atrofidan parcha
    let snippet = '';
    const w0 = words.find((w) => !x.title.includes(w) && body.includes(w)) || (body.includes(words[0]) ? words[0] : null);
    if (w0) {
      const i = body.indexOf(w0);
      const from = Math.max(0, i - 50);
      snippet = (from > 0 ? '…' : '') + x.body.slice(from, i + w0.length + 70).trim() + '…';
    }
    out.push({ l: x.l, no: x.no, score, snippet });
  }
  return out.sort((a, b) => b.score - a.score || a.no - b.no);
}

function searchProblems(pack, words) {
  const done = (() => { try { return JSON.parse(localStorage.getItem('sqlkurs.practice.done') || '{}'); } catch { return {}; } })();
  const out = [];
  for (const p of pack.problems) {
    const title = norm(`#${p.no} ${p.title}`);
    const tags = norm(p.tags.join(' '));
    const text = norm(p.text) + ' ' + norm(Object.keys(p.tables).join(' '));
    let score = 0;
    let ok = true;
    for (const w of words) {
      if (tags.includes(w)) score += 10;
      else if (title.includes(w)) score += 8;
      else if (text.includes(w)) score += 2;
      else { ok = false; break; }
    }
    if (ok) out.push({ p, score, done: !!done[p.id] });
  }
  return out.sort((a, b) => b.score - a.score || a.p.no - b.p.no);
}

function highlight(text, words) {
  const s = String(text);
  const n = norm(s);
  const marks = [];
  for (const w of words) {
    let i = n.indexOf(w);
    while (i >= 0) { marks.push([i, i + w.length]); i = n.indexOf(w, i + w.length); }
  }
  if (!marks.length) return s;
  marks.sort((a, b) => a[0] - b[0]);
  const frag = document.createDocumentFragment();
  let pos = 0;
  for (const [a, b] of marks) {
    if (a < pos) continue;
    frag.append(s.slice(pos, a), h('mark', {}, s.slice(a, b)));
    pos = b;
  }
  frag.append(s.slice(pos));
  return frag;
}
