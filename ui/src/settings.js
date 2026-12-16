// Sozlamalar: mavzular, shriftlar, masshtab, versiya.
import { $, h, store, toast, modal, fmtDateTime } from './util.js';
import { call, isHost } from './bridge.js';

// Tashqi havola: dasturda tizim brauzerida ochiladi
function ext(url, text) {
  return h('a', { href: url, target: '_blank', rel: 'noopener', onclick: (e) => { if (isHost) { e.preventDefault(); call('openExternal', { url }); } } }, text);
}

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

const DEFAULTS = { theme: 'light', scale: 1, lessonFont: 'segoe', lessonSize: 15, editorFont: 'cascadia', editorSize: 14, autoUpdate: true, errorHelp: true, copyButton: true };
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

// Markdown'ning sodda qismi: sarlavha, ro'yxat, **qalin**, `kod`. Matn HTML sifatida emas, xavfsiz qo'shiladi.
function inline(text) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    out.push(tok.startsWith('**') ? h('strong', {}, tok.slice(2, -2)) : h('code', {}, tok.slice(1, -1)));
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
function notesEl(md) {
  const box = h('div', { class: 'prose', style: 'font-size:14px' });
  let list = null;
  (md || '').split('\n').forEach((line) => {
    const t = line.trim();
    if (!t) { list = null; return; }
    if (t.startsWith('- ') || t.startsWith('* ')) {
      if (!list) { list = h('ul', { style: 'margin:4px 0 8px; padding-left:20px' }); box.append(list); }
      list.append(h('li', { style: 'margin:3px 0' }, inline(t.slice(2))));
      return;
    }
    list = null;
    if (t.startsWith('#')) box.append(h('h3', { style: 'margin:10px 0 4px' }, inline(t.replace(/^#+\s*/, ''))));
    else box.append(h('p', {}, inline(t)));
  });
  return box;
}
export { notesEl };

// ---------------- Sozlamalar oynasi: chapda menyu, o'ngda bo'lim ----------------
const SECTIONS = [
  { id: 'look', icon: '◐', name: "Ko'rinish", sub: "Dastur ranglari. Tanlov darhol qo'llanadi." },
  { id: 'font', icon: 'Aa', name: "Shrift va o'lcham", sub: "Dars matni va SQL editor uchun alohida sozlanadi." },
  { id: 'editor', icon: '⌨', name: 'SQL editor', sub: 'Natijalar va xabarlar qanday ko\'rinishi.' },
  { id: 'update', icon: '↻', name: 'Yangilanishlar', sub: "Dasturda ikki xil yangilanish bor: kurs (darslar) va dasturning o'zi. Ular bir-biriga bog'liq emas." },
  { id: 'conn', icon: '⛁', name: 'SQL Server', sub: 'Dastur qaysi SQL Server bilan ishlayotgani.' },
  { id: 'about', icon: 'ⓘ', name: 'Dastur haqida', sub: 'DM SQL — Data Maxmudov' },
];
let lastSection = 'look';

export async function openSettings(extra = {}) {
  let info = { version: '—' };
  try { info = await call('appInfo'); } catch { /* */ }
  const menu = h('nav', { class: 'set-menu' });
  const pane = h('div', { class: 'set-pane' });
  const show = (id) => {
    lastSection = id;
    [...menu.children].forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    const sec = SECTIONS.find((x) => x.id === id);
    pane.innerHTML = '';
    pane.append(h('h2', {}, sec.name), sec.sub ? h('p', { class: 'sub' }, sec.sub) : null, RENDER[id](info, extra));
    pane.scrollTop = 0;
  };
  SECTIONS.forEach((sec) => {
    const b = h('button', { 'data-id': sec.id }, h('span', { class: 'i' }, sec.icon), sec.name);
    b.onclick = () => show(sec.id);
    menu.append(b);
  });
  show(extra.section || lastSection);
  modal('Sozlamalar', h('div', { class: 'set-layout' }, menu, pane), true);
}

const RENDER = {
  look() {
    const grid = h('div', { class: 'theme-grid' });
    THEMES.forEach((t) => {
      const card = h('button', { class: 'theme-card' + (settings.theme === t.id ? ' active' : '') },
        preview(t.id), h('div', { class: 'tc-name' }, t.name, h('small', {}, t.note)));
      card.onclick = () => { set('theme', t.id); [...grid.children].forEach((c) => c.classList.toggle('active', c === card)); };
      grid.append(card);
    });
    return grid;
  },
  font() {
    return h('div', {},
      h('div', { class: 'set-row' }, h('label', {}, 'Interfeys masshtabi'),
        h('div', { class: 'ctl' }, seg(SCALES, settings.scale, (v) => set('scale', v), (v) => Math.round(v * 100) + '%'),
          h('span', { class: 'upd-status' }, "yoki Ctrl + sichqoncha g'ildiragi"))),
      h('div', { class: 'set-row' }, h('label', {}, 'Dars matni'),
        h('div', { class: 'ctl' }, select(LESSON_FONTS, settings.lessonFont, (v) => set('lessonFont', v)),
          seg([14, 15, 16, 18, 20], settings.lessonSize, (v) => set('lessonSize', v), (v) => v + 'px'))),
      h('div', { class: 'set-row' }, h('label', {}, 'SQL editor'),
        h('div', { class: 'ctl' }, select(EDITOR_FONTS, settings.editorFont, (v) => set('editorFont', v)),
          seg([12, 13, 14, 16, 18, 20], settings.editorSize, (v) => set('editorSize', v), (v) => v + 'px'))),
      h('div', { class: 'font-preview' }, "Dars matni shunday ko'rinadi. ", h('code', {}, 'SELECT * FROM customers;')));
  },
  editor() {
    const toggle = (key, title, desc) => {
      const inp = h('input', { type: 'checkbox' });
      inp.checked = !!settings[key];
      inp.onchange = () => set(key, inp.checked);
      return h('label', { class: 'set-toggle' }, inp, h('div', {}, h('strong', {}, title), h('span', {}, desc)));
    };
    return h('div', {},
      toggle('errorHelp', 'Xatolarga o\'zbekcha tushuntirish', 'SQL Server xatosi ostida uning sababi va yechimi sodda tilda ko\'rsatiladi.'),
      toggle('copyButton', '"Nusxa (Excel uchun)" tugmasi', 'Natija jadvali tepasidagi tugma: natijani Excel\'ga qo\'yish uchun nusxalaydi.'),
      h('div', { class: 'set-box', style: 'margin-top:16px' },
        h('h3', {}, 'Kodni belgilab bajarish'),
        h('ul', {},
          h('li', {}, 'Kodni sichqoncha bilan belgilang va F5 bosing — faqat belgilangan qism bajariladi.'),
          h('li', {}, 'Qator raqamlari ustida bosib pastga torting — butun qatorlar belgilanadi.'),
          h('li', {}, 'Hech narsa belgilanmasa, butun kod bajariladi.'))));
  },
  update(info, extra) {
    // 1) Kurs (darslar) yangilanishi
    const cStatus = h('span', { class: 'upd-status' }, '');
    const cBtn = h('button', { class: 'btn' }, '↻ Kursni hozir yangilash');
    cBtn.onclick = async () => {
      cBtn.disabled = true;
      cStatus.className = 'upd-status';
      cStatus.textContent = 'Saytdan olinmoqda…';
      try { await extra.refreshCourse(); cStatus.className = 'upd-status ok'; cStatus.textContent = '✓ Darslar saytdagi holatga keltirildi'; }
      catch (e) { cStatus.textContent = "Yangilab bo'lmadi: " + e.message; }
      cBtn.disabled = false;
    };
    const cAt = store.get('courseUpdatedAt', 0);

    // 2) Dastur yangilanishi
    const status = h('span', { class: 'upd-status' }, '');
    const chk = h('button', { class: 'btn primary' }, 'Yangi versiyani tekshirish');
    chk.onclick = async () => {
      chk.disabled = true;
      status.className = 'upd-status';
      status.textContent = 'Tekshirilmoqda…';
      const r = await checkUpdate(true);
      chk.disabled = false;
      if (!r) { status.textContent = "Internetga ulanib bo'lmadi"; return; }
      if (r.hasUpdate) { status.className = 'upd-status new'; status.textContent = `Yangi versiya bor: ${r.latest} — yuqoridagi "Yangilash" tugmasini bosing`; }
      else { status.className = 'upd-status ok'; status.textContent = "✓ Eng so'nggi versiya o'rnatilgan"; }
    };
    const auto = h('input', { type: 'checkbox' });
    auto.checked = settings.autoUpdate;
    auto.onchange = () => set('autoUpdate', auto.checked);
    const last = store.get('lastUpdateCheck', 0);

    return h('div', {},
      h('div', { class: 'set-box' },
        h('h3', {}, '📚 Kurs (darslar)', h('span', { class: 'tag' }, 'saytdan')),
        h('p', {}, "Darslar, videolar, dars matnlari va fayllar umaxmudov.uz saytidan olinadi. Saytga yangi dars qo'shilsa yoki biror dars tuzatilsa, dastur buni o'zi oladi — dasturni qayta o'rnatish shart emas."),
        h('ul', {},
          h('li', {}, "Dastur ochilganda kursni saytdan tekshiradi (oxirgi tekshiruvdan 6 soat o'tgan bo'lsa)."),
          h('li', {}, 'Yangi darslar ro\'yxatda "Yangi" belgisi bilan chiqadi.'),
          h('li', {}, "Internet bo'lmasa, oxirgi saqlangan nusxa ko'rsatiladi.")),
        h('div', { class: 'ctl' }, cBtn, cStatus),
        cAt ? h('div', { class: 'upd-status', style: 'margin-top:6px' }, 'Oxirgi yangilanish: ' + fmtDateTime(cAt)) : null),
      h('div', { class: 'set-box' },
        h('h3', {}, '🧩 Dastur', h('span', { class: 'tag' }, 'versiya ' + info.version)),
        h('p', {}, "Dasturning o'zi — oyna, SQL editor, mavzular va yangi imkoniyatlar. Yangi versiya chiqqanda dastur yuqorida xabar ko'rsatadi, \"Yangilash\" bosilsa o'zi yuklab o'rnatadi. Progress, kodlaringiz va bazalaringiz saqlanib qoladi."),
        h('div', { class: 'ctl' }, chk, status),
        last ? h('div', { class: 'upd-status', style: 'margin-top:6px' }, 'Oxirgi tekshiruv: ' + fmtDateTime(last)) : null,
        h('label', { class: 'ctl', style: 'font-size:13px; margin-top:10px' }, auto, 'Dastur ochilganda yangi versiyani avtomatik tekshirish (kuniga 1 marta)'),
        h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn small ghost', onclick: () => extra.whatsNew && extra.whatsNew() }, "Nima yangi — o'zgarishlar ro'yxati"))));
  },
  conn(info, extra) {
    return h('div', {},
      h('p', { style: 'margin:0 0 12px' }, "Dastur ichidagi LocalDB yoki kompyuterdagi SQL Server Express'ga ulanish mumkin."),
      h('button', { class: 'btn', onclick: () => extra.connection && extra.connection() }, 'Ulanish oynasini ochish'));
  },
  about(info) {
    const tech = [
      ['C# va .NET 10', 'https://dotnet.microsoft.com/', 'dasturning asosi (Windows qismi)'],
      ['WPF + WebView2', 'https://developer.microsoft.com/microsoft-edge/webview2/', 'oyna va interfeysni ko\'rsatish'],
      ['HTML, CSS, JavaScript', 'https://developer.mozilla.org/docs/Web/JavaScript', 'interfeys: darslar, sahifalar, sozlamalar'],
      ['CodeMirror 6', 'https://codemirror.net/', 'SQL editor va avtoto\'ldirish'],
      ['SQL Server Express LocalDB', 'https://learn.microsoft.com/sql/database-engine/configure-windows/sql-server-express-localdb', 'dastur ichidagi SQL Server'],
      ['Microsoft.Data.SqlClient', 'https://learn.microsoft.com/sql/connect/ado-net/introduction-microsoft-data-sqlclient-namespace', 'SQL Server\'ga ulanish'],
      ['Inno Setup', 'https://jrsoftware.org/isinfo.php', 'Windows o\'rnatuvchisi (installer)'],
      ['GitHub Actions', 'https://github.com/features/actions', 'har bir versiyani avtomatik yig\'ish'],
    ];
    return h('div', { class: 'about-text' },
      h('div', { class: 'about-app', style: 'margin-bottom:14px' }, h('span', { class: 'brand-mark dm' }, 'DM'),
        h('div', {}, h('strong', { style: 'font-size:17px' }, 'DM SQL'), h('div', { class: 'upd-status' }, `Data Maxmudov · versiya ${info.version} · bepul`))),

      h('h3', {}, 'Kurs haqida'),
      h('p', {}, 'Ushbu SQL kursi YouTube\'dagi ', ext('https://youtu.be/SSKVgrwhzus', 'Data with Baraa kursi'),
        ' asosida ', h('strong', {}, 'Maxmudov Valijon'), ' tomonidan o\'zbek tilida tayyorlangan va ',
        ext('https://www.youtube.com/playlist?list=PLZlaW7jCYDL3to76v9yWRiKgNClQQjt_C', 'YouTube\'ga joylangan'),
        '. O\'rganish qulay bo\'lishi uchun kurs dars matnlari va mashq fayllari bilan ',
        ext('https://umaxmudov.uz/kurslar/sql', 'umaxmudov.uz'), ' saytiga joylandi. O\'quvchilarga yanada qulaylik yaratish maqsadida esa Windows uchun shu dastur chiqarildi.'),

      h('h3', {}, 'Dastur qanday ishlaydi'),
      h('ul', {},
        h('li', {}, h('strong', {}, 'Darslar saytdan olinadi: '), 'saytga yangi dars qo\'shilsa, dasturda ham paydo bo\'ladi.'),
        h('li', {}, h('strong', {}, 'Videolar YouTube\'dan ochiladi, '), 'shuning uchun ularni ko\'rish uchun internet kerak.'),
        h('li', {}, h('strong', {}, 'SQL kod internetsiz ishlaydi: '), 'kompyuterga o\'rnatilgan SQL Server LocalDB ishlatiladi.'),
        h('li', {}, h('strong', {}, 'Ma\'lumotlaringiz kompyuteringizda qoladi: '), 'progress, yozgan kodlaringiz va bazalaringiz hech qayerga yuborilmaydi, ro\'yxatdan o\'tish ham yo\'q.')),

      h('h3', {}, 'Dastur qanday yaratilgan'),
      h('p', {}, 'Dastur ', ext('https://claude.ai', 'Claude'), ' (Anthropic\'ning sun\'iy intellekti) yordamida yig\'ilgan: g\'oya, talablar va sinovlar — muallifdan, kod — Claude\'dan. To\'liq kod ochiq: ',
        ext('https://github.com/wmteam95/data-maxmudov-sql', 'github.com/wmteam95/data-maxmudov-sql'), '.'),
      h('ul', { class: 'tech' }, tech.map(([n, u, d]) => h('li', {}, ext(u, n), h('span', {}, d)))));
  },
};
