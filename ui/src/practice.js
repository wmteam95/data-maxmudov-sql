// Mashqlar bo'limi: mavzu va daraja bo'yicha masalalar (LeetCode uslubida).
// Har bir masalaning o'z kichik jadvallari bor; natija darhol tekshiriladi.
import { call } from './bridge.js';
import { $, h, store, toast } from './util.js';
import { compareResults } from './practice-check.js';

const LEVELS = [
  { id: 'oson', name: 'Oson' },
  { id: 'orta', name: "O'rtacha" },
  { id: 'qiyin', name: 'Qiyin' },
];
const levelName = (id) => (LEVELS.find((l) => l.id === id) || {}).name || id;

let pack = null;
let ctx = null;
let root = null;
let pEditor = null;
const filter = store.get('practice.filter', { tag: '', level: '' });

const done = () => store.get('practice.done', {});
const tries = () => store.get('practice.tries', {});

let packPromise = null;
export function loadPack() {
  if (pack) return Promise.resolve(pack);
  if (!packPromise) packPromise = call('practicePack').then((p) => (pack = p)).catch((e) => { packPromise = null; throw e; });
  return packPromise;
}

/** Dars nomiga mos mavzu (masalan "JOIN") — dars sahifasidagi havola uchun. Paket yo'q bo'lsa null. */
export async function practiceTagForLesson(title) {
  try {
    const p = await loadPack();
    const link = (p.lessonLinks || []).find((x) => title.toLowerCase().includes(x.match.toLowerCase()));
    if (!link) return null;
    const count = p.problems.filter((x) => x.tags.includes(link.tag)).length;
    return count ? { tag: link.tag, count } : null;
  } catch { return null; }
}
export function setPracticeFilter(tag) { filter.tag = tag; filter.level = ''; store.set('practice.filter', filter); }

export function isPracticeOpen() { return document.body.classList.contains('practice-open'); }
export function leavePractice() {
  document.body.classList.remove('practice-open');
  $('#pageView').classList.remove('practice-mode');
  if (pEditor) { pEditor.destroy(); pEditor = null; }
}

export async function renderPractice(page, c, openId) {
  ctx = c;
  root = page;
  $('#pageView').classList.add('practice-mode');
  page.innerHTML = '<div class="empty-note">Masalalar yuklanmoqda…</div>';
  try {
    await loadPack();
  } catch (e) {
    page.innerHTML = '';
    page.append(h('div', { class: 'empty-note' }, 'Masalalarni yuklab bo\'lmadi: ' + e.message));
    return;
  }
  if (openId) {
    if (!filtered().some((x) => x.id === openId)) { filter.tag = ''; filter.level = ''; store.set('practice.filter', filter); }
    openProblem(openId);
  } else renderList();
}

// ---------------- 1-oyna: ro'yxat ----------------
function filtered() {
  return pack.problems.filter((p) => (!filter.tag || p.tags.includes(filter.tag)) && (!filter.level || p.level === filter.level));
}

function renderList() {
  leaveProblemMode();
  root.innerHTML = '';
  const d = done();
  const total = pack.problems.length;
  const solved = pack.problems.filter((p) => d[p.id]).length;

  const chip = (label, active, onclick, count, extra = '') =>
    h('button', { class: 'chip' + (active ? ' active' : '') + extra, onclick }, label, count != null ? h('span', { class: 'cnt' }, String(count)) : null);

  const tagCount = (t) => pack.problems.filter((p) => (!t || p.tags.includes(t)) && (!filter.level || p.level === filter.level)).length;
  const lvlCount = (l) => pack.problems.filter((p) => (!filter.tag || p.tags.includes(filter.tag)) && (!l || p.level === l)).length;
  const setF = (k, v) => { filter[k] = v; store.set('practice.filter', filter); renderList(); };

  const list = filtered();
  root.append(
    h('div', { class: 'pr-list' },
      h('div', { class: 'pr-head' },
        h('div', {},
          h('h1', {}, 'Mashqlar'),
          h('p', { class: 'lead' }, 'Mavzu va darajani tanlang. Har bir masalada o\'z kichik jadvallari bor — natija darhol tekshiriladi. Uy ishlaridan alohida.')),
        h('div', { class: 'pr-score' }, h('b', {}, `${solved} / ${total}`), h('span', {}, 'yechildi'),
          h('div', { class: 'bar' }, h('i', { style: `width:${total ? (solved / total) * 100 : 0}%` })))),
      h('div', { class: 'pr-filters' },
        h('div', { class: 'frow' }, h('span', { class: 'flabel' }, 'Mavzu'),
          chip('Barchasi', !filter.tag, () => setF('tag', ''), tagCount('')),
          pack.tags.map((t) => chip(t, filter.tag === t, () => setF('tag', t), tagCount(t)))),
        h('div', { class: 'frow' }, h('span', { class: 'flabel' }, 'Daraja'),
          chip('Barchasi', !filter.level, () => setF('level', ''), lvlCount('')),
          LEVELS.map((l) => chip(l.name, filter.level === l.id, () => setF('level', l.id), lvlCount(l.id), ' lvl-' + l.id)))),
      list.length
        ? h('div', { class: 'pr-items' }, list.map((p) =>
          h('button', { class: 'pr-item' + (d[p.id] ? ' done' : ''), onclick: () => openProblem(p.id) },
            h('span', { class: 'st', title: d[p.id] ? 'Yechilgan' : 'Yechilmagan' }, d[p.id] ? '✓' : ''),
            h('span', { class: 'no' }, '#' + p.no),
            h('span', { class: 'ttl' }, p.title),
            h('span', { class: 'tags' }, p.tags.map((t) => h('span', { class: 'tag' }, t))),
            h('span', { class: 'lvl lvl-' + p.level }, levelName(p.level)))))
        : h('div', { class: 'empty-note' }, 'Bu mavzu va darajada hozircha masala yo\'q.'),
      h('p', { class: 'pr-foot' }, `Masalalar to'plami: ${pack.version}. Yangi masalalar qo'shilsa, dasturni yangilamasdan shu yerda paydo bo'ladi.`)));
}

// ---------------- 2-oyna: masala ----------------
function leaveProblemMode() {
  document.body.classList.remove('practice-open');
  if (pEditor) { pEditor.destroy(); pEditor = null; }
}

function mdLite(text) {
  const box = h('div', { class: 'pr-text' });
  text.split(/\n\n+/).forEach((para) => {
    const p = h('p');
    para.split(/(\*\*[^*]+\*\*|`[^`]+`)/).forEach((part) => {
      if (/^\*\*.+\*\*$/.test(part)) p.append(h('b', {}, part.slice(2, -2)));
      else if (/^`.+`$/.test(part)) p.append(h('code', {}, part.slice(1, -1)));
      else if (part) p.append(part);
    });
    box.append(p);
  });
  return box;
}

function dataTable(columns, rows, numeric = []) {
  return h('div', { class: 'grid-wrap pr-grid' },
    h('table', { class: 'grid' },
      h('thead', {}, h('tr', {}, columns.map((c) => h('th', {}, c)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, r.map((v, i) => v === null
        ? h('td', { class: 'null' }, 'NULL')
        : h('td', { class: typeof v === 'number' || numeric[i] ? 'num' : '' }, String(v))))))));
}

function openProblem(id) {
  const list = filtered();
  const p = pack.problems.find((x) => x.id === id);
  if (!p) { renderList(); return; }
  const idx = list.findIndex((x) => x.id === id);
  const prev = idx > 0 ? list[idx - 1] : null;
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;

  document.body.classList.add('practice-open');
  if (pEditor) { pEditor.destroy(); pEditor = null; }
  root.innerHTML = '';
  $('#pageView').scrollTop = 0;

  const isDone = () => !!done()[p.id];
  const hintBox = h('div', { class: 'pr-hint hidden' }, h('b', {}, '💡 Yordam: '), p.hint || '');
  const solBox = h('div', { class: 'pr-sol hidden' });
  const solBtn = h('button', { class: 'btn small ghost', title: 'Namuna yechimni ko\'rsatish', onclick: () => (solBox.classList.contains('hidden') ? showSolution() : solBox.classList.add('hidden')) }, '👁 Yechim');
  const updateSolBtn = () => {};
  function showSolution() {
    solBox.innerHTML = '';
    solBox.append(h('div', { class: 'pr-sol-head' }, 'Namuna yechim', h('button', { class: 'link-btn', onclick: () => setCode(p.solution) }, 'Editorga qo\'yish')),
      h('pre', {}, p.solution),
      h('div', { class: 'muted small' }, 'Bu yagona yechim emas — boshqacha yozilgan so\'rov ham natijasi to\'g\'ri bo\'lsa qabul qilinadi.'));
    solBox.classList.remove('hidden');
  }

  const expBox = h('div');
  const fillExpected = async () => {
    expBox.innerHTML = '';
    if (p.expected) { expBox.append(dataTable(p.expected.columns.map((c) => c.name), p.expected.rows)); return; }
    if (ctx.isConnected && !ctx.isConnected()) {
      expBox.append(h('div', { class: 'muted small' }, 'Kutilgan natijani ko\'rish uchun SQL Server\'ga ulaning. ',
        h('button', { class: 'link-btn', onclick: () => ctx.showConn() }, 'Ulanish')));
      return;
    }
    expBox.append(h('div', { class: 'muted small' }, 'Hisoblanmoqda…'));
    try {
      p.expected = await call('practiceExpected', { id: p.id });
      fillExpected();
    } catch (e) { expBox.innerHTML = ''; expBox.append(h('div', { class: 'muted small' }, 'Kutilgan natijani hisoblab bo\'lmadi: ' + e.message)); }
  };
  fillExpected();

  // --- chap: topshiriq (bo'limlar ingichka chiziq bilan ajratilgan) ---
  const task = h('div', { class: 'pr-task' },
    h('section', { class: 'pr-sec pr-sec-head' },
      h('div', { class: 'pr-meta' }, h('span', { class: 'lvl lvl-' + p.level }, levelName(p.level)), p.tags.map((t) => h('span', { class: 'tag' }, t)),
        isDone() ? h('span', { class: 'pr-done-badge' }, '✓ Yechilgan') : null),
      h('h2', {}, `#${p.no}. ${p.title}`)),
    h('section', { class: 'pr-sec' }, mdLite(p.text)),
    h('section', { class: 'pr-sec' },
      h('h3', {}, 'Jadvallar'),
      Object.entries(p.tables).map(([name, t]) => h('div', { class: 'pr-table' },
        h('div', { class: 'pr-tname' }, name, h('span', { class: 'muted' }, ' · ' + t.columns.map(([c, ty]) => `${c} ${ty}`).join(', '))),
        dataTable(t.columns.map((c) => c[0]), t.rows)))),
    h('section', { class: 'pr-sec' },
      h('h3', {}, 'Kutilgan natija', p.orderMatters ? h('span', { class: 'muted small' }, ' · tartib muhim') : h('span', { class: 'muted small' }, ' · tartib muhim emas')),
      expBox),
    h('section', { class: 'pr-sec' },
      h('div', { class: 'pr-help' },
        h('button', { class: 'btn small ghost', onclick: () => hintBox.classList.toggle('hidden') }, '💡 Yordam'),
        solBtn),
      hintBox, solBox));
  updateSolBtn();

  // --- o'ng: editor + natija ---
  const verdict = h('div', { class: 'pr-verdict hidden' });
  const results = h('div', { class: 'pr-results' }, h('div', { class: 'empty' }, h('span', {}, 'So\'rov yozing: '), h('kbd', {}, 'F5'), ' — bajarish, ', h('kbd', {}, 'Ctrl+Enter'), ' — tekshirish.'));
  const edHost = h('div', { class: 'editor pr-editor' });
  const runBtn = h('button', { class: 'btn ghost', title: 'Natijani ko\'rish (F5)', onclick: () => exec(false) }, '▶ Bajarish');
  const checkBtn = h('button', { class: 'btn run', title: 'Javobni tekshirish (Ctrl+Enter)', onclick: () => exec(true) }, '✓ Tekshirish');
  const resetBtn = h('button', { class: 'btn ghost icon-only', title: 'Kodni boshlang\'ich holatga qaytarish', onclick: () => { if (confirm('Yozgan kodingiz o\'chadi. Davom etilsinmi?')) setCode(starter()); } }, '↺');

  const work = h('div', { class: 'pr-work' },
    h('div', { class: 'pr-toolbar' }, checkBtn, runBtn, h('div', { class: 'spacer' }), h('span', { class: 'muted small pr-db' }, 'Baza: dm_mashq'), resetBtn),
    edHost, verdict, results);

  root.append(
    h('div', { class: 'pr-top' },
      h('button', { class: 'btn ghost small', onclick: () => renderList() }, '← Mashqlar'),
      h('div', { class: 'pr-top-title' }, `#${p.no}. ${p.title}`),
      h('span', { class: 'muted small' }, idx >= 0 ? `${idx + 1} / ${list.length}` : ''),
      h('button', { class: 'btn ghost small', disabled: !prev, onclick: () => prev && openProblem(prev.id) }, '◀ Oldingi'),
      h('button', { class: 'btn ghost small', disabled: !next, onclick: () => next && openProblem(next.id) }, 'Keyingi ▶')),
    h('div', { class: 'pr-split' }, task, work));

  const starter = () => `-- #${p.no}. ${p.title}\n-- Yechimingizni shu yerga yozing\n\n`;
  const codeKey = 'practice.code.' + p.id;
  const schema = Object.fromEntries(Object.entries(p.tables).map(([n, t]) => [n, t.columns.map((c) => c[0])]));
  pEditor = ctx.makeEditor(edHost, store.get(codeKey, starter()), {
    schema,
    onRun: () => exec(false),
    onCheck: () => exec(true),
    onChange: (doc) => store.set(codeKey, doc),
  });
  pEditor.focus();
  const end = pEditor.state.doc.length;
  pEditor.dispatch({ selection: { anchor: end } });

  function setCode(text) {
    pEditor.dispatch({ changes: { from: 0, to: pEditor.state.doc.length, insert: text } });
    pEditor.focus();
  }

  let busy = false;
  async function exec(check) {
    if (busy) return;
    const code = pEditor.state.doc.toString();
    if (!code.replace(/--[^\n]*/g, '').trim()) { toast('Avval SQL so\'rov yozing'); return; }
    if (ctx.isConnected && !ctx.isConnected()) { ctx.showConn(); return; }
    busy = true; runBtn.disabled = checkBtn.disabled = true;
    verdict.className = 'pr-verdict'; verdict.innerHTML = '<span class="spinner"></span> ' + (check ? 'Tekshirilmoqda…' : 'Bajarilmoqda…');
    try {
      const r = await call('practiceRun', { id: p.id, sql: code, check });
      if (check && !r.verdict && !(r.messages || []).some((m) => m.kind === 'error')) r.verdict = verdictOf(r, p);
      if (r.check && r.check.expected && !p.expected) { p.expected = r.check.expected; fillExpected(); }
      showResults(r);
      const err = (r.messages || []).find((m) => m.kind === 'error');
      if (err) {
        verdict.className = 'pr-verdict bad';
        verdict.innerHTML = '';
        const ex = ctx.explain && ctx.explain(err.text);
        verdict.append(h('b', {}, '✕ SQL xato'), h('div', {}, err.text));
        if (ex) verdict.append(h('div', { class: 'small' }, h('b', {}, 'Tushuntirish: '), ex));
        if (check) bumpTries();
      } else if (!check) {
        verdict.className = 'pr-verdict info';
        verdict.textContent = 'Natija pastda. Javobni tekshirish uchun "✓ Tekshirish" ni bosing.';
      } else if (r.verdict && r.verdict.ok) {
        const d = done(); const first = !d[p.id]; d[p.id] = new Date().toISOString(); store.set('practice.done', d);
        verdict.className = 'pr-verdict ok';
        verdict.innerHTML = '';
        verdict.append(h('b', {}, '✓ To\'g\'ri!'), h('div', {}, 'Natija namunada ham, yashirin testda ham mos keldi.' + (first ? ' Masala yechilganlar ro\'yxatiga qo\'shildi.' : '')),
          next ? h('button', { class: 'btn small primary', onclick: () => openProblem(next.id) }, `Keyingi masala: #${next.no} →`) : h('button', { class: 'btn small', onclick: () => renderList() }, 'Ro\'yxatga qaytish'));
        // yuqoridagi "Yechilgan" belgisi
        const meta = root.querySelector('.pr-meta');
        if (meta && !meta.querySelector('.pr-done-badge')) meta.append(h('span', { class: 'pr-done-badge' }, '✓ Yechilgan'));
        updateSolBtn();
      } else {
        bumpTries();
        verdict.className = 'pr-verdict bad';
        verdict.innerHTML = '';
        const n = tries()[p.id] || 0;
        verdict.append(h('b', {}, r.verdict && r.verdict.stage === 'hidden' ? '✕ Yashirin testdan o\'tmadi' : '✕ Hali to\'g\'ri emas'),
          h('div', {}, (r.verdict && r.verdict.reason) || 'Natija mos kelmadi.'),
          h('div', { class: 'small muted' }, `Urinish: ${n}`));
      }
    } catch (e) {
      verdict.className = 'pr-verdict bad'; verdict.textContent = e.message;
    } finally {
      busy = false; runBtn.disabled = checkBtn.disabled = false;
    }
  }
  function bumpTries() { const t = tries(); t[p.id] = (t[p.id] || 0) + 1; store.set('practice.tries', t); updateSolBtn(); }

  function showResults(r) {
    results.innerHTML = '';
    (r.resultSets || []).forEach((rs) => {
      results.append(h('div', { class: 'rset-head' }, `Sizning natijangiz · ${rs.rowCount} qator · ${r.elapsedMs} ms`),
        dataTable(rs.columns.map((c) => c.name || '(No column name)'), rs.rows, rs.columns.map((c) => c.numeric)));
    });
    if (!(r.resultSets || []).length && !(r.messages || []).some((m) => m.kind === 'error')) results.append(h('div', { class: 'empty' }, 'So\'rov jadval qaytarmadi.'));
  }
}

// Haqiqiy dastur: C# natijalarni qaytaradi, solishtirish shu yerda (prototip bilan bir xil qoida)
function verdictOf(r, p) {
  const got = (r.resultSets || [])[0];
  if (!got) return { ok: false, stage: 'sample', reason: 'So\'rov jadval qaytarmadi. SELECT bilan natija chiqaring.' };
  const c = r.check || {};
  if (!c.expected) return { ok: false, stage: 'sample', reason: 'Tekshirib bo\'lmadi.' };
  const v1 = compareResults(got, c.expected, p);
  if (!v1.ok) return { ok: false, stage: 'sample', ...v1 };
  if (c.hiddenError) return { ok: false, stage: 'hidden', reason: 'Yashirin testda xato: ' + c.hiddenError };
  if (!c.hiddenGot || !c.hiddenExpected) return { ok: false, stage: 'hidden', reason: 'Yashirin testda so\'rov jadval qaytarmadi.' };
  const v2 = compareResults(c.hiddenGot, c.hiddenExpected, p);
  return v2.ok ? { ok: true } : { ok: false, stage: 'hidden', reason: 'Namunada natija to\'g\'ri, lekin yashirin testda xato chiqdi. So\'rovingiz faqat namunadagi qiymatlarga moslashtirilmaganmi? Shartni umumiyroq yozing.' };
}
