import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, placeholder } from '@codemirror/view';
import { EditorState, Compartment, Prec } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab, toggleComment } from '@codemirror/commands';
import { syntaxHighlighting, HighlightStyle, bracketMatching, indentOnInput } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { sql, MSSQL } from '@codemirror/lang-sql';
import DOMPurify from 'dompurify';
import { call, on, isHost } from './bridge.js';
import { settings, applySettings, openSettings, checkUpdate, notesEl } from './settings.js';
import { openPage, closePage, isPageOpen, refreshSite } from './pages.js';
import { isPracticeOpen, practiceTagForLesson, setPracticeFilter, loadPack } from './practice.js';
import { initSearch } from './search.js';
import { explainError } from './errors.js';
import { CHANGELOG, cmpVer, changesSince } from './changelog.js';

import { $, $$, h, store, toast, modal, closeModal } from './util.js';
export { refreshSite };

function ytId(url) {
  if (!url) return null;
  const m = url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
  return m ? m[1] : null;
}
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} soat ${m % 60} daq` : `${m} daq`);

// ---------------- Holat ----------------
const state = {
  course: null,
  lessons: [],          // tekis ro'yxat
  current: null,        // joriy dars
  done: new Set(store.get('done', [])),
  tabs: store.get('tabs', null),
  activeTab: store.get('activeTab', null),
  running: false,
  conn: null,
  databases: [],
};

// ---------------- Mavzu (tun/kun) ----------------
// Editor ko'rinishi — barcha mavzular CSS o'zgaruvchilari orqali
const editorTheme = EditorView.theme({
  '&': { backgroundColor: 'var(--editor-bg)', color: 'var(--text)' },
  '.cm-content': { caretColor: 'var(--text)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'var(--editor-bg)', color: 'var(--gutter-ink)', border: 'none', borderRight: '1px solid var(--line)' },
  '.cm-activeLine': { backgroundColor: 'var(--active-line)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--active-line)', color: 'var(--text)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--sel-editor) !important' },
  '.cm-matchingBracket': { backgroundColor: 'var(--sel-editor)', outline: '1px solid var(--line-2)' },
  '.cm-selectionMatch': { backgroundColor: 'color-mix(in srgb, var(--sel-editor) 55%, transparent)' },
  '.cm-placeholder': { color: 'var(--gutter-ink)' },
  '.cm-panels': { backgroundColor: 'var(--panel-2)', color: 'var(--text)' },
});
const sqlHighlight = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier], color: 'var(--syn-kw)', fontWeight: '500' },
  { tag: [t.string, t.special(t.string)], color: 'var(--syn-str)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--syn-num)' },
  { tag: [t.lineComment, t.blockComment, t.comment], color: 'var(--syn-com)', fontStyle: 'italic' },
  { tag: [t.typeName, t.standard(t.typeName)], color: 'var(--syn-type)' },
  { tag: [t.standard(t.name), t.function(t.variableName)], color: 'var(--syn-fn)' },
  { tag: [t.operator, t.punctuation, t.bracket], color: 'var(--syn-op)' },
  { tag: [t.special(t.name), t.variableName], color: 'var(--text)' },
]);

// ---------------- Ko'rinish (dars / ikkalasi / SQL) ----------------
function setView(v) {
  if (isPageOpen()) closePage();
  document.body.classList.remove('view-lesson', 'view-split', 'view-sql');
  document.body.classList.add('view-' + v);
  $$('.view-switch button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  store.set('view', v);
  if (v !== 'lesson') requestAnimationFrame(() => editor && editor.requestMeasure());
}
$$('.view-switch button').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
function setSidebar(show) {
  document.body.classList.toggle('no-sidebar', !show);
  const mb = $('#menuBtn');
  if (mb) { mb.classList.toggle('on', !show); mb.title = show ? 'Darslar ro\'yxatini yashirish (Ctrl+B)' : 'Darslar ro\'yxatini ko\'rsatish (Ctrl+B)'; }
  store.set('sidebar', show);
  requestAnimationFrame(() => editor && editor.requestMeasure());
}
function toggleSidebar() {
  const show = document.body.classList.contains('no-sidebar');
  setSidebar(show);
  if (!show && !store.get('sidebarHint', false)) {
    store.set('sidebarHint', true);
    toast('Darslar ro\'yxati yashirildi. Qaytarish: chapdagi "Darslar" yoki Ctrl+B');
  }
}
$('#menuBtn').onclick = () => { if (isPageOpen()) closePage(); toggleSidebar(); };
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && !e.shiftKey) { e.preventDefault(); if (isPageOpen()) closePage(); toggleSidebar(); }
});

// Gorizontal bo'luvchi (dars | SQL)
(function initGutter() {
  const g = $('#gutter');
  const saved = store.get('lessonW', null);
  if (saved) document.documentElement.style.setProperty('--lesson-w', saved);
  g.addEventListener('mousedown', (e) => {
    e.preventDefault();
    g.classList.add('drag');
    const main = $('.main').getBoundingClientRect();
    const sb = $('#sidebar').getBoundingClientRect().width;
    const move = (ev) => {
      const w = Math.max(320, Math.min(ev.clientX - main.left - sb, main.width - sb - 360));
      document.documentElement.style.setProperty('--lesson-w', w + 'px');
    };
    const up = () => {
      g.classList.remove('drag');
      store.set('lessonW', getComputedStyle(document.documentElement).getPropertyValue('--lesson-w').trim());
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
})();
// Vertikal bo'luvchi (editor / natijalar)
(function initHGutter() {
  const g = $('#hgutter');
  const ed = $('#editor');
  const saved = store.get('editorH', null);
  if (saved) ed.style.flex = `0 0 ${saved}px`;
  g.addEventListener('mousedown', (e) => {
    e.preventDefault();
    g.classList.add('drag');
    const box = $('.editor-and-results').getBoundingClientRect();
    const move = (ev) => {
      const hgt = Math.max(80, Math.min(ev.clientY - box.top, box.height - 90));
      ed.style.flex = `0 0 ${hgt}px`;
      store.set('editorH', hgt);
    };
    const up = () => {
      g.classList.remove('drag');
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });
})();

// ---------------- Kurs va darslar ----------------
async function loadCourse(refresh = false) {
  $('#lessonNav').innerHTML = '<div class="empty-note" style="padding:16px">Kurs yuklanmoqda…</div>';
  try {
    const { course, source } = await call('getCourse', { refresh });
    state.course = course;
    state.lessons = [];
    course.sections
      .sort((a, b) => a.order - b.order)
      .forEach((s, si) => {
        s.lessons.sort((a, b) => a.order - b.order);
        s.lessons.forEach((l) => state.lessons.push({ ...l, section: s, sectionIndex: si }));
      });
    renderNav();
    const total = state.lessons.reduce((a, l) => a + (l.duration || 0), 0);
    $('#courseMeta').textContent = `${state.lessons.length} ta dars · ${fmtMin(total)}` + (source === 'cache' ? ' · oflayn nusxa' : source === 'snapshot' ? ' · ichki nusxa' : '');
    state.courseSource = source;
    store.set('courseUpdatedAt', Date.now());
    if (refresh) toast(source === 'network' ? 'Kurs saytdan yangilandi' : 'Internet yo\'q — saqlangan nusxa ko\'rsatildi', source === 'network' ? 'ok' : '');
    const last = store.get('lastLesson', null);
    openLesson(state.lessons.find((l) => l.slug === last) || state.lessons[0], false);
  } catch (e) {
    $('#lessonNav').innerHTML = '';
    $('#lessonNav').append(h('div', { class: 'empty-note', style: 'padding:16px' }, 'Kursni yuklab bo\'lmadi: ' + e.message));
  }
}

function renderNav() {
  const nav = $('#lessonNav');
  nav.innerHTML = '';
  const collapsed = new Set(store.get('collapsed', []));
  // Yangi darslar: oldin ko'rilmagan slug'lar "Yangi" belgisi bilan
  const known = store.get('knownLessons', null);
  const seen = new Set(store.get('seenLessons', []));
  state.newSlugs = new Set(known ? state.lessons.map((l) => l.slug).filter((x) => !known.includes(x) && !seen.has(x)) : []);
  store.set('knownLessons', [...new Set([...(known || []), ...state.lessons.map((l) => l.slug)])].filter((x) => !state.newSlugs.has(x)));
  state.course.sections.forEach((s, i) => {
    const sec = h('div', { class: 'section' + (collapsed.has(s.id) ? ' collapsed' : '') });
    const head = h('button', { class: 'section-head' }, h('span', { class: 'num' }, String(i + 1)), h('span', {}, s.title), h('span', { class: 'caret' }, '▾'));
    head.onclick = () => {
      sec.classList.toggle('collapsed');
      if (sec.classList.contains('collapsed')) collapsed.add(s.id); else collapsed.delete(s.id);
      store.set('collapsed', [...collapsed]);
    };
    const ul = h('ul', { class: 'lessons' });
    s.lessons.forEach((l) => {
      const li = h('li', { class: 'lesson-item', 'data-slug': l.slug, title: l.title },
        h('span', { class: 'check' }, '✓'),
        h('span', { class: 't' }, l.title, state.newSlugs.has(l.slug) ? h('span', { class: 'new-badge' }, 'Yangi') : null),
        h('span', { class: 'd' }, (l.duration || 0) + "'"));
      li.onclick = () => openLesson(state.lessons.find((x) => x.slug === l.slug));
      ul.append(li);
    });
    sec.append(head, ul);
    nav.append(sec);
  });
  updateProgress();
}

function updateProgress() {
  const n = state.lessons.filter((l) => state.done.has(l.slug)).length;
  $('#progressText').textContent = `${n} / ${state.lessons.length}`;
  $('#progressFill').style.width = state.lessons.length ? (n / state.lessons.length) * 100 + '%' : 0;
  $$('.lesson-item').forEach((li) => {
    li.classList.toggle('done', state.done.has(li.dataset.slug));
    li.classList.toggle('active', state.current && li.dataset.slug === state.current.slug);
  });
  if (state.current) {
    const d = state.done.has(state.current.slug);
    $('#doneBtn').classList.toggle('is-done', d);
    $('#doneBtn').textContent = d ? '✓ Tugatilgan' : '✓ Darsni tugatdim';
  }
}

function openLesson(l, scroll = true) {
  if (!l) return;
  if (isPageOpen()) closePage();
  if (state.newSlugs && state.newSlugs.has(l.slug)) {
    state.newSlugs.delete(l.slug);
    store.set('seenLessons', [...new Set([...store.get('seenLessons', []), l.slug])]);
    const b = $(`.lesson-item[data-slug="${CSS.escape(l.slug)}"] .new-badge`);
    if (b) b.remove();
  }
  state.current = l;
  store.set('lastLesson', l.slug);
  const idx = state.lessons.indexOf(l);
  $('#lessonCrumb').textContent = `${l.sectionIndex + 1}-bo'lim · ${l.section.title}`;
  $('#lessonTitle').textContent = `${idx + 1}. ${l.title}`;
  $('#lessonSub').textContent = `${l.duration || 0} daqiqa · ${(l.files || []).length} ta fayl`;
  $('#prevBtn').disabled = idx <= 0;
  $('#nextBtn').disabled = idx >= state.lessons.length - 1;

  // Video
  const vw = $('#videoWrap');
  vw.innerHTML = '';
  const id = ytId(l.youtubeUrl);
  if (id && !isHost) {
    // Brauzerdagi namuna rejimi: YouTube pleyer o'rnida belgi
    vw.append(h('div', { class: 'video-placeholder' }, h('div', {}, h('div', { class: 'play' }, '▶'), h('div', {}, l.title), h('small', {}, 'Dasturda bu yerda YouTube video ochiladi'))));
  } else if (id) {
    vw.append(h('iframe', {
      src: `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1`,
      title: l.title,
      allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
      referrerpolicy: 'strict-origin-when-cross-origin',
      allowfullscreen: true,
    }));
  } else {
    vw.append(h('div', { class: 'video-fallback' }, 'Bu dars uchun video yo\'q'));
  }

  renderContent(l);
  renderPracticeLink(l);
  renderFiles(l);
  renderLinks(l);
  setLessonTab(store.get('lessonTab', 'content'));
  updateProgress();
  if (scroll) $('#lessonScroll').scrollTop = 0;
  const li = $(`.lesson-item[data-slug="${CSS.escape(l.slug)}"]`);
  if (li) {
    li.closest('.section').classList.remove('collapsed');
    li.scrollIntoView({ block: 'nearest' });
  }
}
$('#prevBtn').onclick = () => openLesson(state.lessons[state.lessons.indexOf(state.current) - 1]);
$('#nextBtn').onclick = () => openLesson(state.lessons[state.lessons.indexOf(state.current) + 1]);
$('#doneBtn').onclick = () => {
  const s = state.current.slug;
  if (state.done.has(s)) state.done.delete(s);
  else {
    state.done.add(s);
    if (state.done.size === state.lessons.length) toast('🎉 Tabriklaymiz! Kursni to\'liq tugatdingiz!', 'ok');
  }
  store.set('done', [...state.done]);
  updateProgress();
};

// Dars → Mashqlar havolasi (masalan JOIN darsi oxirida)
async function renderPracticeLink(l) {
  const r = await practiceTagForLesson(l.title);
  if (!r || state.current !== l) return;
  // Dars matnining oxirida
  const box = h('div', { class: 'practice-link' });
  $('#tab-content').append(box);
  box.append(h('span', {}, '🎯 ', h('b', {}, r.tag), ` mavzusi bo'yicha ${r.count} ta mashq bor — o'zingizni sinab ko'ring.`),
    h('button', { class: 'btn small primary', onclick: () => { setPracticeFilter(r.tag); go('practice'); } }, 'Mashqlarga o\'tish →'));
}

function setLessonTab(t) {
  $$('#lessonTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  ['content', 'files', 'links'].forEach((x) => $('#tab-' + x).classList.toggle('hidden', x !== t));
  store.set('lessonTab', t);
}
$$('#lessonTabs button').forEach((b) => (b.onclick = () => setLessonTab(b.dataset.tab)));

function renderContent(l) {
  const el = $('#tab-content');
  const clean = DOMPurify.sanitize(l.content || '<p>Matn yo\'q.</p>', { ADD_ATTR: ['target'] });
  el.innerHTML = clean;
  // Kod bloklariga tugmalar
  $$('pre', el).forEach((pre) => {
    const wrap = h('div', { class: 'code-block' });
    pre.replaceWith(wrap);
    wrap.append(pre);
    const code = () => pre.innerText.replace(/ /g, ' ').trimEnd();
    wrap.append(h('div', { class: 'code-actions' },
      h('button', { onclick: async () => { await navigator.clipboard.writeText(code()); toast('Nusxa olindi'); } }, 'Nusxa'),
      h('button', { class: 'to-editor', onclick: () => insertIntoEditor(code()) }, '→ Editorga')));
  });
  $$('a', el).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); call('openExternal', { url: a.href }); }));
}

function extOf(name) { return (name.split('.').pop() || '').toLowerCase(); }

function renderFiles(l) {
  const box = $('#tab-files');
  box.innerHTML = '';
  const files = l.files || [];
  $('#filesCount').textContent = files.length;
  if (!files.length) {
    box.append(h('div', { class: 'empty-note' }, 'Bu darsga fayl biriktirilmagan.'));
    return;
  }
  files.forEach((f) => {
    const ext = extOf(f.name);
    const btns = h('div', { class: 'file-btns' });
    if (ext === 'sql') {
      btns.append(h('button', { class: 'btn small primary', onclick: () => openSqlFile(f) }, 'Editorda ochish'));
    } else if (ext === 'bak') {
      btns.append(h('button', { class: 'btn small primary', onclick: (e) => restoreBak(f, e.currentTarget) }, 'Bazaga tiklash'));
    } else {
      btns.append(h('button', { class: 'btn small', onclick: () => call('openFile', { url: f.url, name: f.name }).catch((e) => toast(e.message, 'err')) }, 'Ochish'));
    }
    btns.append(h('button', { class: 'btn small ghost', onclick: () => saveFile(f) }, 'Saqlash'));
    box.append(h('div', { class: 'file-row' },
      h('div', { class: 'file-ico ' + ext }, ext.toUpperCase()),
      h('div', { class: 'file-info' }, h('strong', {}, f.name), h('span', {}, f.size || '')),
      btns));
  });
  const hasBak = files.some((f) => extOf(f.name) === 'bak');
  if (hasBak) {
    box.append(h('p', { class: 'empty-note' }, '"Bazaga tiklash" .bak faylni yuklab, SQL Server\'ga avtomatik restore qiladi — SSMS kerak emas.'));
  }
}

function renderLinks(l) {
  const box = $('#tab-links');
  box.innerHTML = '';
  const links = l.links || [];
  $('#linksCount').textContent = links.length;
  if (!links.length) {
    box.append(h('div', { class: 'empty-note' }, 'Bu darsda havolalar yo\'q.'));
    return;
  }
  links.forEach((k) => {
    box.append(h('div', { class: 'link-row' },
      h('div', { class: 'file-ico' }, '↗'),
      h('div', { class: 'file-info' }, h('strong', {}, k.title), h('span', {}, k.url)),
      h('button', { class: 'btn small', onclick: () => call('openExternal', { url: k.url }) }, 'Ochish')));
  });
}

async function saveFile(f) {
  try {
    const r = await call('saveFile', { url: f.url, name: f.name });
    if (r && r.path) toast('Saqlandi: ' + r.path, 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

async function openSqlFile(f) {
  try {
    const text = await call('getFileText', { url: f.url, name: f.name });
    newTab(f.name, text);
    if (document.body.classList.contains('view-lesson')) setView('split');
    toast(`${f.name} ochildi. F5 — bajarish`);
  } catch (e) { toast('Faylni ochib bo\'lmadi: ' + e.message, 'err'); }
}

async function restoreBak(f, btn) {
  if (!state.conn || !state.conn.connected) { showConnDialog(); return; }
  const old = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Tiklanmoqda…';
  try {
    let r = await call('restoreBak', { url: f.url, name: f.name });
    if (r.exists) {
      if (!confirm(`"${r.database}" bazasi allaqachon bor. Uni backup'dagi asl holatiga qaytaraymi?\n(Bazaga kiritgan o'zgarishlaringiz o'chadi)`)) return;
      r = await call('restoreBak', { url: f.url, name: f.name, overwrite: true });
    }
    toast(`"${r.database}" bazasi tayyor!`, 'ok');
    await refreshDatabases();
    await setDatabase(r.database);
  } catch (e) {
    toast('Restore xatosi: ' + e.message, 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

// ---------------- SQL editor ----------------
let editor = null;
const tabStates = new Map(); // id -> EditorState
const completionComp = new Compartment();
let schemaForCompletion = {};
const sqlLang = () => sql({ dialect: MSSQL, upperCaseKeywords: true, schema: schemaForCompletion });
function updateCompletion(tables) {
  const ns = {};
  state.databases.forEach((d) => { ns[d] = {}; });
  const dbo = {};
  (tables || []).forEach((tb) => { const cols = tb.columns.map((c) => c.name); ns[tb.name] = cols; dbo[tb.name] = cols; });
  ns.dbo = dbo;
  const cur = $('#dbSelect').value;
  if (cur) ns[cur] = { dbo };
  schemaForCompletion = ns;
  const comp = sqlLang();
  editor.dispatch({ effects: completionComp.reconfigure(comp) });
  for (const id of tabStates.keys()) if (id !== state.activeTab) tabStates.set(id, tabStates.get(id).update({ effects: completionComp.reconfigure(comp) }).state);
}

function makeState(doc) {
  return EditorState.create({
    doc,
    extensions: [
      lineNumbers({ domEventHandlers: { mousedown: gutterSelect } }),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      highlightSelectionMatches(),
      autocompletion(),
      syntaxHighlighting(sqlHighlight),
      editorTheme,
      completionComp.of(sqlLang()),
      placeholder('-- SQL kodini shu yerga yozing.\n-- F5 yoki Ctrl+Enter — bajarish (belgilangan qism yoki hammasi)'),
      Prec.highest(keymap.of([
        { key: 'F5', run: () => { runSql(); return true; } },
        { key: 'Mod-Enter', run: () => { runSql(); return true; } },
        { key: 'Mod-e', run: () => { runSql(); return true; } },
        { key: 'Mod-/', run: toggleComment },
        { key: 'Mod-k', run: toggleComment },
      ])),
      keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) { saveTabsSoon(); refreshDirtySoon(); }
        if (u.selectionSet || u.docChanged || u.focusChanged) updateSelectionInfo(u.view);
      }),
    ],
  });
}

function initEditor() {
  if (!state.tabs || !state.tabs.length) {
    state.tabs = [{ id: 't' + Date.now(), title: 'Query 1', doc: '' }];
  }
  state.tabs.forEach((t) => tabStates.set(t.id, makeState(t.doc || '')));
  if (!state.tabs.find((t) => t.id === state.activeTab)) state.activeTab = state.tabs[0].id;
  editor = new EditorView({ state: tabStates.get(state.activeTab), parent: $('#editor') });
  renderTabs();
}

// ---------------- Belgilash (SSMS kabi) ----------------
// Qator raqamlari ustida bosib-tortib butun qatorlarni belgilash mumkin.
function gutterSelect(view, line, event) {
  if (event.button !== 0) return false;
  const doc = view.state.doc;
  const startLine = doc.lineAt(line.from).number;
  const select = (n) => {
    const a = doc.line(Math.min(startLine, n));
    const b = doc.line(Math.max(startLine, n));
    const to = b.number < doc.lines ? doc.line(b.number + 1).from : b.to;
    // Yuqoridan pastga tortilsa — kursor pastda, aksincha — tepada
    view.dispatch({ selection: n >= startLine ? { anchor: a.from, head: to } : { anchor: to, head: a.from } });
  };
  select(startLine);
  const move = (e) => {
    const rect = view.contentDOM.getBoundingClientRect();
    const y = Math.max(rect.top + 1, Math.min(e.clientY, rect.bottom - 1));
    const pos = view.posAtCoords({ x: rect.left + 4, y }, false);
    select(doc.lineAt(pos).number);
  };
  const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
  view.focus();
  event.preventDefault();
  return true;
}

// Belgilangan qism bo'lsa: tugma yozuvi va holat satri buni ko'rsatadi
function updateSelectionInfo(view) {
  const sel = view.state.selection.main;
  const has = !sel.empty && view.state.sliceDoc(sel.from, sel.to).trim().length > 0;
  view.dom.classList.toggle('has-sel', !sel.empty);
  $('#runBtn').innerHTML = has
    ? '▶ <span class="run-lbl"><span class="long">Belgilanganni bajarish</span><span class="short">Belgilangan</span></span>'
    : '▶ <span class="run-lbl">Bajarish</span>';
  $('#runBtn').classList.toggle('sel', has);
  const n = has ? view.state.doc.lineAt(sel.to).number - view.state.doc.lineAt(sel.from).number + (sel.to === view.state.doc.lineAt(sel.to).from && sel.to > sel.from ? 0 : 1) : 0;
  $('#sbSel').textContent = has ? `Belgilangan: ${n} qator` : '';
}

let saveTimer = null;
let dirtyTimer = null;
function refreshDirtySoon() {
  clearTimeout(dirtyTimer);
  dirtyTimer = setTimeout(() => {
    const t = state.tabs.find((x) => x.id === state.activeTab);
    const el = $('#editorTabs .etab.active');
    if (!t || !el || !t.path) return;
    const want = isDirty(t);
    const has = !!el.querySelector('.dirty');
    if (want !== has) renderTabs();
  }, 250);
}
function saveTabsSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveTabs, 400);
}
function saveTabs() {
  tabStates.set(state.activeTab, editor.state);
  store.set('tabs', state.tabs.map((t) => ({ ...t, doc: tabStates.get(t.id).doc.toString() })));
  store.set('activeTab', state.activeTab);
}

function renderTabs() {
  const bar = $('#editorTabs');
  bar.innerHTML = '';
  state.tabs.forEach((t) => {
    const el = h('div', { class: 'etab' + (t.id === state.activeTab ? ' active' : ''), title: t.path || t.title },
      h('span', { class: 'name' }, t.title),
      isDirty(t) ? h('span', { class: 'dirty', title: 'Saqlanmagan o\'zgarishlar bor' }, '●') : null,
      h('button', { class: 'x', title: 'Yopish', onclick: (e) => { e.stopPropagation(); closeTab(t.id); } }, '×'));
    el.onclick = () => switchTab(t.id);
    el.ondblclick = () => {
      const n = prompt('Tab nomi:', t.title);
      if (n) { t.title = n; renderTabs(); saveTabs(); }
    };
    bar.append(el);
  });
  bar.append(h('button', { class: 'etab-add', title: 'Yangi query (Ctrl+N)', onclick: () => newTab() }, '+'));
  const cur = state.tabs.find((t) => t.id === state.activeTab);
  if (cur && cur.db && state.databases.includes(cur.db)) $('#dbSelect').value = cur.db;
  $('#sbDb').textContent = cur && cur.db ? 'Baza: ' + cur.db : '';
}

// ---------------- Fayllar: ochish va saqlash (.sql) ----------------
function tabDoc(t) { return (t.id === state.activeTab ? editor.state : tabStates.get(t.id)).doc.toString(); }
function isDirty(t) { return t.path ? tabDoc(t) !== (t.savedDoc ?? '') : false; }

async function openFromDisk() {
  try {
    const f = await call('openSqlFile');
    if (!f) return;
    const open = state.tabs.find((t) => t.path && t.path === f.path);
    if (open) { switchTab(open.id); toast('Bu fayl allaqachon ochiq'); return; }
    const cur = state.tabs.find((t) => t.id === state.activeTab);
    if (cur && !cur.path && !tabDoc(cur).trim()) {
      // Bo'sh tab o'rniga ochamiz
      cur.title = f.name; cur.path = f.path; cur.savedDoc = f.text;
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: f.text } });
      renderTabs(); saveTabs();
    } else {
      newTab(f.name, f.text);
      const t = state.tabs.find((x) => x.id === state.activeTab);
      t.path = f.path; t.savedDoc = f.text;
      renderTabs(); saveTabs();
    }
    if (document.body.classList.contains('view-lesson')) setView('split');
  } catch (e) { toast('Faylni ochib bo\'lmadi: ' + e.message, 'err'); }
}

async function saveToDisk(saveAs = false) {
  const t = state.tabs.find((x) => x.id === state.activeTab);
  if (!t) return;
  const text = editor.state.doc.toString();
  try {
    const r = await call('saveSqlFile', { path: saveAs ? null : (t.path || null), name: t.title, text });
    if (!r) return; // bekor qilindi
    t.path = r.path; t.title = r.name; t.savedDoc = text;
    renderTabs(); saveTabs();
    toast('Saqlandi: ' + r.path, 'ok');
  } catch (e) { toast('Saqlab bo\'lmadi: ' + e.message, 'err'); }
}
$('#openBtn').onclick = openFromDisk;
$('#saveBtn').onclick = () => saveToDisk(false);
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || isPracticeOpen()) return;
  const k = e.key.toLowerCase();
  if (k === 's') { e.preventDefault(); saveToDisk(e.shiftKey); }
  else if (k === 'o') { e.preventDefault(); openFromDisk(); }
}, true);

function switchTab(id) {
  if (id === state.activeTab) return;
  tabStates.set(state.activeTab, editor.state);
  state.activeTab = id;
  editor.setState(tabStates.get(id));
  renderTabs();
  saveTabs();
  editor.focus();
}

function newTab(title, doc = '') {
  const n = state.tabs.length + 1;
  const t = { id: 't' + Date.now() + Math.random().toString(36).slice(2, 6), title: title || `Query ${n}`, doc };
  state.tabs.push(t);
  tabStates.set(t.id, makeState(doc));
  switchTab(t.id);
  // Yangi tab yangi sessiya — bazani tanlanganga o'rnatamiz
  const db = $('#dbSelect').value;
  if (db) setDatabase(db);
}

function closeTab(id) {
  const t = state.tabs.find((x) => x.id === id);
  const doc = (id === state.activeTab ? editor.state : tabStates.get(id)).doc.toString();
  if (t.path ? isDirty(t) && !confirm(`"${t.title}" faylidagi o'zgarishlar saqlanmagan. Baribir yopilsinmi?`)
    : doc.trim() && !confirm(`"${t.title}" yopilsinmi? Ichidagi kod o'chadi.\nSaqlash uchun avval Ctrl+S bosing.`)) return;
  call('sqlCloseSession', { sessionId: id }).catch(() => {});
  const i = state.tabs.indexOf(t);
  state.tabs.splice(i, 1);
  tabStates.delete(id);
  if (!state.tabs.length) {
    const nt = { id: 't' + Date.now(), title: 'Query 1', doc: '' };
    state.tabs.push(nt);
    tabStates.set(nt.id, makeState(''));
  }
  if (id === state.activeTab) {
    state.activeTab = state.tabs[Math.max(0, i - 1)].id;
    editor.setState(tabStates.get(state.activeTab));
  }
  renderTabs();
  saveTabs();
}

function insertIntoEditor(text) {
  if (document.body.classList.contains('view-lesson')) setView('split');
  const { state: st } = editor;
  const end = st.doc.length;
  const prefix = end && !st.doc.toString().endsWith('\n\n') ? (st.doc.toString().endsWith('\n') ? '\n' : '\n\n') : '';
  editor.dispatch({ changes: { from: end, insert: prefix + text + '\n' }, selection: { anchor: end + prefix.length, head: end + prefix.length + text.length }, scrollIntoView: true });
  editor.focus();
  toast('Kod editorga qo\'shildi — belgilangan qism F5 bilan bajariladi');
}

document.addEventListener('keydown', (e) => {
  if (isPracticeOpen()) { if (e.key === 'F5') e.preventDefault(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); newTab(); }
  if (e.key === 'F5') { e.preventDefault(); runSql(); }
});

// ---------------- Bajarish ----------------
async function runSql() {
  if (state.running) return;
  if (!state.conn || !state.conn.connected) { showConnDialog(); return; }
  const sel = editor.state.selection.main;
  const doc = editor.state.doc;
  let script = doc.sliceString(sel.from, sel.to);
  let lineOffset = 0;
  if (!script.trim()) { script = doc.toString(); } else { lineOffset = doc.lineAt(sel.from).number - 1; }
  if (!script.trim()) { toast('Avval SQL kod yozing'); return; }

  const tabId = state.activeTab;
  state.running = true;
  $('#runBtn').disabled = true;
  $('#stopBtn').disabled = false;
  $('#execInfo').className = 'exec-info';
  $('#execInfo').innerHTML = '<span class="spinner"></span> Bajarilmoqda…';
  try {
    const r = await call('sqlExecute', { sessionId: tabId, script, database: $('#dbSelect').value || null });
    renderResults(r, lineOffset);
    const t = state.tabs.find((x) => x.id === tabId);
    if (t && r.database) { t.db = r.database; saveTabs(); }
    if (/\b(create|drop|alter)\s+(database|table|view|proc|procedure|function)\b|\brestore\b/i.test(script)) {
      await refreshDatabases();
      loadObjects();
    }
    if (r.database) {
      if (!state.databases.includes(r.database)) await refreshDatabases();
      $('#dbSelect').value = r.database;
      $('#sbDb').textContent = 'Baza: ' + r.database;
    }
  } catch (e) {
    renderResults({ resultSets: [], messages: [{ kind: 'error', text: e.message }], elapsedMs: 0 }, 0);
  } finally {
    state.running = false;
    $('#runBtn').disabled = false;
    $('#stopBtn').disabled = true;
  }
}
$('#runBtn').onclick = runSql;
$('#stopBtn').onclick = () => call('sqlCancel', { sessionId: state.activeTab });

function setResultsTab(t) {
  $$('.results-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.rtab === t));
  $('#rgrid').classList.toggle('hidden', t !== 'grid');
  $('#rmsg').classList.toggle('hidden', t !== 'msg');
}
$$('.results-tabs button').forEach((b) => (b.onclick = () => setResultsTab(b.dataset.rtab)));

function renderResults(r, lineOffset) {
  const grid = $('#rgrid');
  const msg = $('#rmsg');
  grid.innerHTML = '';
  msg.innerHTML = '';
  const errors = (r.messages || []).filter((m) => m.kind === 'error');

  (r.resultSets || []).forEach((rs, i) => {
    const table = h('table', { class: 'grid' });
    const thead = h('tr', {}, h('th', { class: 'rn' }, ''), rs.columns.map((c) => h('th', { title: c.type || '' }, c.name || '(No column name)')));
    table.append(h('thead', {}, thead));
    const tb = h('tbody');
    const frag = document.createDocumentFragment();
    rs.rows.forEach((row, ri) => {
      const tr = document.createElement('tr');
      const rn = document.createElement('td');
      rn.className = 'rn';
      rn.textContent = ri + 1;
      tr.append(rn);
      row.forEach((v, ci) => {
        const td = document.createElement('td');
        if (v === null) { td.className = 'null'; td.textContent = 'NULL'; }
        else {
          td.textContent = String(v);
          if (rs.columns[ci].numeric) td.className = 'num';
          if (String(v).length > 60) td.title = String(v);
        }
        tr.append(td);
      });
      frag.append(tr);
    });
    tb.append(frag);
    table.append(tb);
    const copyBtn = settings.copyButton ? h('button', { onclick: () => copyResult(rs) }, 'Nusxa (Excel uchun)') : null;
    grid.append(h('div', { class: 'rset' },
      h('div', { class: 'rset-head' }, h('span', {}, `Natija ${i + 1} · ${rs.rowCount} qator`), copyBtn),
      h('div', { class: 'grid-wrap' }, table),
      rs.truncated ? h('div', { class: 'trunc-note' }, `Faqat birinchi ${rs.rows.length} qator ko'rsatildi (jami ${rs.rowCount}).`) : null));
  });

  (r.messages || []).forEach((m) => {
    let text = m.text;
    let line = m.line;
    if (line && lineOffset) {
      line += lineOffset;
      text = text.replace(/Line \d+/, 'Line ' + line);
    }
    const el = h('div', { class: 'msg ' + (m.kind === 'error' ? 'error' : m.kind === 'ok' ? 'ok' : 'muted') }, text);
    if (m.kind === 'error' && line) {
      el.title = 'Xato qatoriga o\'tish';
      el.onclick = () => gotoLine(line);
    }
    msg.append(el);
    if (m.kind === 'error' && settings.errorHelp) {
      const ex = explainError(m.text);
      if (ex) msg.append(h('div', { class: 'msg-explain' }, h('b', {}, 'Tushuntirish: '), ex));
    }
  });
  $('#msgCount').textContent = (r.messages || []).length;

  if (!(r.resultSets || []).length) {
    grid.append(h('div', { class: 'empty' }, errors.length ? 'Xato yuz berdi — "Xabarlar" bo\'limiga qarang.' : 'Buyruq bajarildi. Qaytarilgan jadval yo\'q.'));
  }
  const rows = (r.resultSets || []).reduce((a, x) => a + x.rowCount, 0);
  $('#sbRows').textContent = (r.resultSets || []).length ? `${rows} qator` : '';
  const info = $('#execInfo');
  if (r.cancelled) { info.className = 'exec-info err'; info.textContent = 'To\'xtatildi'; }
  else if (errors.length) { info.className = 'exec-info err'; info.textContent = `✕ ${errors.length} ta xato · ${r.elapsedMs} ms`; }
  else { info.className = 'exec-info'; info.textContent = `✓ Bajarildi · ${r.elapsedMs} ms`; }
  setResultsTab(errors.length || !(r.resultSets || []).length ? 'msg' : 'grid');
  if (errors.length && (r.resultSets || []).length) setResultsTab('grid');
}

function gotoLine(n) {
  const doc = editor.state.doc;
  if (n < 1 || n > doc.lines) return;
  const line = doc.line(n);
  editor.dispatch({ selection: { anchor: line.from, head: line.to }, scrollIntoView: true });
  editor.focus();
}

function copyResult(rs) {
  const esc = (v) => (v === null ? '' : String(v).replace(/\t|\r?\n/g, ' '));
  const tsv = [rs.columns.map((c) => c.name).join('\t'), ...rs.rows.map((r) => r.map(esc).join('\t'))].join('\r\n');
  navigator.clipboard.writeText(tsv).then(() => toast('Natija nusxalandi — Excel\'ga Ctrl+V qiling'));
}

// ---------------- Bazalar va obyektlar ----------------
async function refreshDatabases() {
  try {
    state.databases = await call('listDatabases');
  } catch { state.databases = []; }
  const sel = $('#dbSelect');
  const cur = sel.value;
  sel.innerHTML = '';
  state.databases.forEach((d) => sel.append(h('option', { value: d }, d)));
  const tab = state.tabs.find((t) => t.id === state.activeTab);
  const want = (tab && tab.db) || cur || 'master';
  if (state.databases.includes(want)) sel.value = want;
}
async function setDatabase(db) {
  try {
    await call('setDatabase', { sessionId: state.activeTab, database: db });
    const t = state.tabs.find((x) => x.id === state.activeTab);
    if (t) { t.db = db; saveTabs(); }
    if (state.databases.includes(db)) $('#dbSelect').value = db;
    $('#sbDb').textContent = 'Baza: ' + db;
    loadObjects();
  } catch (e) { toast(e.message, 'err'); }
}
$('#dbSelect').onchange = (e) => setDatabase(e.target.value);

$('#objBtn').onclick = () => {
  const o = $('#objects');
  o.classList.toggle('hidden');
  store.set('objOpen', !o.classList.contains('hidden'));
  if (!o.classList.contains('hidden')) loadObjects();
};
$('#objRefresh').onclick = () => loadObjects();

async function loadObjects() {
  const db = $('#dbSelect').value;
  $('#objDbName').textContent = db || 'Obyektlar';
  const tree = $('#objTree');
  if (!db || !state.conn || !state.conn.connected) return;
  const visible = !$('#objects').classList.contains('hidden');
  if (visible) tree.innerHTML = '<div class="empty-note" style="padding:8px">Yuklanmoqda…</div>';
  try {
    const o = await call('listObjects', { database: db });
    // Avtoto'ldirish uchun sxema (panel yopiq bo'lsa ham)
    updateCompletion(o.tables);
    if (!visible) return;
    tree.innerHTML = '';

    const group = (title, items, render) => {
      const g = h('div', { class: 'obj-group' }, h('div', { class: 'og-head' }, `${title} (${items.length})`));
      items.forEach((it) => g.append(render(it)));
      tree.append(g);
    };
    group('Jadvallar', o.tables, (t) => {
      const full = t.schema === 'dbo' ? t.name : `${t.schema}.${t.name}`;
      const colNames = t.columns.map((c) => c.name);
      const cols = h('div', { class: 'obj-cols hidden' }, t.columns.map((c) =>
        h('div', { class: 'obj-col', title: 'Editorga qo\'shish', onclick: () => insertAtCursor(c.name) }, c.name, ' ', h('em', {}, c.type))));
      const tw = h('span', { class: 'tw' }, '▸');
      const item = h('div', { class: 'obj-item', title: 'Bosing: ustunlar · 2 marta: SELECT TOP 100 · O\'ng tugma: boshqa amallar' }, tw, '▦ ', full);
      item.onclick = () => { cols.classList.toggle('hidden'); tw.textContent = cols.classList.contains('hidden') ? '▸' : '▾'; };
      item.ondblclick = () => { insertAtCursor(`SELECT TOP (100) * FROM ${full};`); runSelectionLater(); };
      item.oncontextmenu = (e) => objMenu(e, [
        ['▶', 'Birinchi 100 qatorni ko\'rish', () => { insertAtCursor(`SELECT TOP (100) * FROM ${full};`); runSelectionLater(); }],
        ['⎘', 'SELECT (barcha ustunlar bilan)', () => insertAtCursor(`SELECT\n    ${colNames.join(',\n    ')}\nFROM ${full};`)],
        ['≡', 'Ustun nomlarini qo\'yish', () => insertAtCursor(colNames.join(', '))],
        null,
        ['{ }', 'CREATE skriptini ko\'rish', () => showScript(db, t.schema, t.name, 'jadval')],
        ['⧉', 'Nomini nusxalash', () => copyText(full)],
      ]);
      return h('div', {}, item, cols);
    });
    group('View\'lar', o.views, (v) => {
      const full = `${v.schema}.${v.name}`;
      const el = h('div', { class: 'obj-item', ondblclick: () => insertAtCursor(`SELECT * FROM ${full};`) }, h('span', { class: 'tw' }, ''), '◫ ', full);
      el.oncontextmenu = (e) => objMenu(e, [
        ['▶', 'Birinchi 100 qatorni ko\'rish', () => { insertAtCursor(`SELECT TOP (100) * FROM ${full};`); runSelectionLater(); }],
        null,
        ['{ }', 'CREATE skriptini ko\'rish', () => showScript(db, v.schema, v.name, 'view')],
        ['⧉', 'Nomini nusxalash', () => copyText(full)],
      ]);
      return el;
    });
    group('Procedure\'lar', o.procedures, (p) => {
      const full = `${p.schema}.${p.name}`;
      const el = h('div', { class: 'obj-item', ondblclick: () => insertAtCursor(`EXEC ${full};`) }, h('span', { class: 'tw' }, ''), 'ƒ ', full);
      el.oncontextmenu = (e) => objMenu(e, [
        ['⎘', 'EXEC qo\'yish', () => insertAtCursor(`EXEC ${full};`)],
        null,
        ['{ }', 'CREATE skriptini ko\'rish', () => showScript(db, p.schema, p.name, 'procedure')],
        ['⧉', 'Nomini nusxalash', () => copyText(full)],
      ]);
      return el;
    });
  } catch (e) {
    tree.innerHTML = '';
    tree.append(h('div', { class: 'empty-note', style: 'padding:8px' }, e.message));
  }
}
// ---------------- Obyektlar: o'ng tugma menyusi ----------------
function closeObjMenu() { document.querySelector('.ctx-menu')?.remove(); }
function objMenu(e, items) {
  e.preventDefault();
  closeObjMenu();
  const m = h('div', { class: 'ctx-menu' }, items.map((it) => it
    ? h('button', { onclick: () => { closeObjMenu(); it[2](); } }, h('span', { class: 'ci' }, it[0]), it[1])
    : h('div', { class: 'sep' })));
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(e.clientX, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(e.clientY, innerHeight - r.height - 8) + 'px';
}
document.addEventListener('mousedown', (e) => { if (!e.target.closest('.ctx-menu')) closeObjMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeObjMenu(); });
window.addEventListener('blur', closeObjMenu);

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Nusxalandi: ' + text, 'ok'); }
  catch { toast('Nusxalab bo\'lmadi', 'err'); }
}

async function showScript(db, schema, name, kind) {
  try {
    const sql = await call('scriptObject', { database: db, schema, name });
    const head = `-- ${schema}.${name} (${kind}) qanday yaratilganini ko'rsatadi.\n`
      + `-- Faqat o'rganish uchun: obyekt allaqachon mavjud, bu skriptni qayta bajarish shart emas.\n\n`;
    newTab(`${name} — CREATE`, head + sql.replace(/\r\n/g, '\n'));
  } catch (e) { toast('Skriptni olib bo\'lmadi: ' + e.message, 'err'); }
}

function insertAtCursor(text) {
  const sel = editor.state.selection.main;
  editor.dispatch({ changes: { from: sel.from, to: sel.to, insert: text }, selection: { anchor: sel.from, head: sel.from + text.length } });
  editor.focus();
}
function runSelectionLater() { setTimeout(runSql, 0); }

// ---------------- Ulanish ----------------
async function checkConnection(server) {
  const pill = $('#connPill');
  pill.className = 'conn-pill';
  $('.conn-text', pill).textContent = 'Ulanmoqda…';
  try {
    state.conn = await call(server ? 'sqlConnect' : 'sqlStatus', server ? { server } : {});
  } catch (e) {
    state.conn = { connected: false, error: e.message };
  }
  const c = state.conn;
  if (c.connected) {
    pill.classList.add('ok');
    $('.conn-text', pill).textContent = c.server.replace('(localdb)\\MSSQLLocalDB', 'LocalDB');
    $('#sbServer').textContent = c.server + (c.version ? ' · ' + c.version : '');
    await refreshDatabases();
    const t = state.tabs.find((x) => x.id === state.activeTab);
    if (t && t.db) setDatabase(t.db);
  } else {
    pill.classList.add('err');
    $('.conn-text', pill).textContent = 'SQL Server topilmadi';
    $('#sbServer').textContent = 'Ulanmagan';
  }
  return c;
}
$('#connPill').onclick = showConnDialog;

function showConnDialog() {
  const c = state.conn || {};
  const body = h('div');
  if (c.connected) {
    body.append(h('div', { class: 'status-box ok' }, `✓ Ulangan: ${c.server}`), h('div', { class: 'muted' }, c.version || ''));
  } else {
    body.append(h('div', { class: 'status-box err' }, 'SQL Server\'ga ulanib bo\'lmadi.'),
      c.error ? h('div', { class: 'muted', style: 'margin-bottom:10px' }, c.error) : null);
    if (!c.localDbInstalled) {
      const btn = h('button', { class: 'btn primary' }, 'LocalDB\'ni o\'rnatish');
      btn.onclick = async () => {
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span> O\'rnatilmoqda… (Windows ruxsat so\'rashi mumkin)';
        try {
          await call('installLocalDb');
          toast('LocalDB o\'rnatildi', 'ok');
          closeModal();
          await checkConnection();
        } catch (e) {
          toast(e.message, 'err');
          btn.disabled = false;
          btn.textContent = 'Qayta urinish';
        }
      };
      body.append(h('p', {}, 'Dastur ichidagi SQL Server (LocalDB) hali o\'rnatilmagan. Uni bitta tugma bilan o\'rnatish mumkin (~60 MB, admin ruxsati kerak):'), btn);
    }
  }
  if (c.instances && c.instances.length) {
    body.append(h('h3', { style: 'font-size:14px;margin:18px 0 4px' }, 'Kompyuterda topilgan serverlar'));
    c.instances.forEach((s) => body.append(h('div', { class: 'inst' },
      h('code', {}, s), h('span', { class: 'spacer' }),
      h('button', { class: 'btn small', onclick: async () => { closeModal(); await checkConnection(s); } }, 'Ulanish'))));
  }
  const inp = h('input', { placeholder: 'Masalan: .\\SQLEXPRESS yoki localhost', value: c.server || '' });
  body.append(h('h3', { style: 'font-size:14px;margin:18px 0 4px' }, 'Boshqa server'),
    h('div', { class: 'field' }, inp, h('button', { class: 'btn', onclick: async () => { closeModal(); await checkConnection(inp.value.trim()); } }, 'Ulanish')),
    h('div', { class: 'muted' }, 'Windows Authentication ishlatiladi.'));
  modal('SQL Server ulanishi', body);
}

$('#fmtHint').onclick = () => {
  const rows = [
    ['F5 / Ctrl+Enter', 'Bajarish (belgilangan qism yoki hammasi)'],
    ['Ctrl+N', 'Yangi query tab'],
    ['Ctrl+O', '.sql faylni ochish'],
    ['Ctrl+S', 'Faylga saqlash (Ctrl+Shift+S — boshqa nom bilan)'],
    ['Ctrl+/ yoki Ctrl+K', 'Izohga olish / olib tashlash'],
    ['Ctrl+F', 'Qidirish'],
    ['Ctrl+Space', 'Avtoto\'ldirish'],
    ['Tab nomiga 2 marta bosish', 'Tab nomini o\'zgartirish'],
    ['Jadvalga 2 marta bosish', 'SELECT TOP (100) * …'],
  ];
  modal('Klaviatura yorliqlari', h('table', {}, rows.map(([k, v]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, v)))));
};

// C# dan kelgan voqealar
on('status', (s) => { if (s && s.text) toast(s.text, s.kind || ''); });

// ---------------- Ishga tushirish ----------------
applySettings();
setView(store.get('view', 'split'));

// ---------------- Sahifalar, sozlamalar, yangilanish ----------------
function go(where, extra = {}) {
  if (where === 'settings') { openSettings({ whatsNew: showWhatsNew, connection: showConnDialog, refreshCourse: () => loadCourse(true) }); return; }
  if (where === 'lessons') {
    // Darslar ochiq turganda yana bosilsa — ro'yxatni yashirish / ko'rsatish
    if (!isPageOpen()) { toggleSidebar(); return; }
    closePage();
    requestAnimationFrame(() => editor && editor.requestMeasure());
    return;
  }
  openPage(where, {
    course: state.course, go, goLessons: () => go('lessons'), makeEditor: makePracticeEditor,
    explain: (t) => (settings.errorHelp ? explainError(t) : null),
    isConnected: () => !!(state.conn && state.conn.connected), showConn: showConnDialog,
    ...extra,
  });
}

// Mashqlar uchun alohida editor (Query tablariga aralashmaydi)
function makePracticeEditor(parent, doc, { schema, onRun, onCheck, onChange }) {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(), highlightActiveLineGutter(), highlightActiveLine(), history(), drawSelection(),
        indentOnInput(), bracketMatching(), closeBrackets(), highlightSelectionMatches(), autocompletion(),
        syntaxHighlighting(sqlHighlight), editorTheme,
        sql({ dialect: MSSQL, upperCaseKeywords: true, schema }),
        Prec.highest(keymap.of([
          { key: 'F5', run: () => { onRun(); return true; } },
          { key: 'Mod-Enter', run: () => { onCheck(); return true; } },
          { key: 'Mod-/', run: toggleComment },
        ])),
        keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap, indentWithTab]),
        EditorView.updateListener.of((u) => { if (u.docChanged) onChange(u.state.doc.toString()); }),
      ],
    }),
  });
}
$$('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
$('#settingsBtn').onclick = () => go('settings');

// Navigatsiya joylashuvi: A = yuqori tablar, B = chap panel
document.body.dataset.layout = 'rail';

let appVersion = null;
// list berilmasa — butun tarix (Sozlamalardagi tugma uchun)
function showWhatsNew(list) {
  const items = list && list.length ? list : CHANGELOG.filter((c) => !appVersion || cmpVer(c.v, appVersion) <= 0);
  const box = h('div');
  items.forEach((c) => box.append(h('h3', { style: 'margin:4px 0 6px' }, 'Versiya ' + c.v), notesEl(c.notes)));
  modal('Nima yangi', box);
}
call('appInfo').then((info) => {
  appVersion = info.version;
  const last = store.get('lastVersion', null);
  if (last && cmpVer(info.version, last) > 0) {
    const list = changesSince(last, info.version);
    if (list.length) setTimeout(() => showWhatsNew(list), 1200);
  }
  store.set('lastVersion', info.version);
}).catch(() => {});
if (settings.autoUpdate && Date.now() - store.get('lastUpdateCheck', 0) > 20 * 3600 * 1000) {
  setTimeout(() => checkUpdate(true), 4000);
}
initSearch({
  lessons: () => state.lessons,
  pack: () => loadPack().catch(() => null),
  openLesson: (l) => { openLesson(l); if (document.body.classList.contains('view-sql')) setView('split'); },
  openProblem: (id) => go('practice', { openId: id }),
});
setSidebar(store.get('sidebar', true));
initEditor();
if (store.get('objOpen', false)) $('#objects').classList.remove('hidden');
loadCourse(false);
checkConnection().then(() => loadObjects());
if (!isHost) console.info('Mock rejim: C# host yo\'q');
