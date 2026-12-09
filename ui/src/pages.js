// Sahifalar: Kurs haqida, Muallif haqida, Boshqa kurslar va loyihalar.
// Ma'lumot umaxmudov.uz API'dan olinadi (sozlamalar, portfolio, kurslar).
import { $, $$, h, toast } from './util.js';
import { call } from './bridge.js';

const SITE = 'https://umaxmudov.uz';
let site = null;
let currentPage = null;

async function getSite() {
  if (site) return site;
  site = await call('getSite');
  return site;
}

const open = (url) => call('openExternal', { url });
const fmtDur = (m) => (m >= 60 ? `${Math.floor(m / 60)} soat ${m % 60} daq` : `${m} daq`);
const linkLabel = (u) => (/t\.me/.test(u) ? 'Telegram' : /youtu/.test(u) ? 'YouTube' : /linkedin/.test(u) ? 'LinkedIn' : /github/.test(u) ? 'GitHub' : 'Sayt');

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
function uzDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  // Sayt sanani Toshkent yarim tunida saqlaydi (UTC 19:00) — mahalliy vaqtga o'tkazamiz
  const t = new Date(d.getTime() + 5 * 3600 * 1000);
  return `${t.getUTCDate()}-${MONTHS[t.getUTCMonth()]}, ${t.getUTCFullYear()}`;
}

export function isPageOpen() { return !!currentPage; }

function setNav(name) {
  $$('[data-go]').forEach((b) => b.classList.toggle('active', b.dataset.go === name));
}

export function closePage() {
  currentPage = null;
  document.body.classList.remove('on-page');
  $('#pageView').classList.add('hidden');
  setNav('lessons');
}

export async function openPage(name, ctx) {
  currentPage = name;
  setNav(name);
  document.body.classList.add('on-page');
  const view = $('#pageView');
  view.classList.remove('hidden');
  view.scrollTop = 0;
  const page = $('#page');
  page.innerHTML = '<div class="empty-note">Yuklanmoqda…</div>';
  try {
    const s = await getSite();
    if (currentPage !== name) return;
    page.innerHTML = '';
    if (name === 'course') renderCourse(page, s, ctx);
    if (name === 'author') renderAuthor(page, s, ctx);
    if (name === 'catalog') renderCatalog(page, s, ctx);
  } catch (e) {
    page.innerHTML = '';
    page.append(h('div', { class: 'empty-note' }, 'Ma\'lumotni yuklab bo\'lmadi: ' + e.message));
  }
}

function renderCourse(page, s, ctx) {
  const c = ctx.course;
  const meta = (s.courses || []).find((x) => x.slug === c.slug) || {};
  const lessons = c.sections.reduce((a, x) => a + x.lessons.length, 0);
  const minutes = c.sections.reduce((a, x) => a + x.lessons.reduce((b, l) => b + (l.duration || 0), 0), 0);
  const files = c.sections.reduce((a, x) => a + x.lessons.reduce((b, l) => b + (l.files || []).length, 0), 0);
  page.append(
    h('div', { class: 'hero-card' },
      h('img', { src: meta.coverImage || c.coverImage || '', alt: c.title }),
      h('div', {},
        h('div', { class: 'crumb' }, (c.level && c.level.name) || 'Boshlang\'ich', ' daraja · bepul'),
        h('h1', {}, c.title + ' kursi'),
        h('p', { class: 'lead' }, c.description || ''),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn primary', onclick: () => ctx.goLessons() }, '▶ O\'qishni davom ettirish'),
          h('button', { class: 'btn', onclick: () => open(`${SITE}/kurslar/${c.slug}`) }, 'Saytda ochish ↗')))),
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('b', {}, String(lessons)), h('span', {}, 'videodars')),
      h('div', { class: 'stat' }, h('b', {}, fmtDur(minutes)), h('span', {}, 'umumiy davomiylik')),
      h('div', { class: 'stat' }, h('b', {}, String(c.sections.length)), h('span', {}, 'bo\'lim')),
      h('div', { class: 'stat' }, h('b', {}, String(files)), h('span', {}, 'mashq fayli'))),
    h('h2', {}, 'Kurs dasturi'),
    h('ol', { class: 'syllabus' }, c.sections.map((x) =>
      h('li', {}, h('div', {}, h('strong', {}, x.title), h('div', { class: 'upd-status' }, x.lessons.map((l) => l.title).join(' · '))),
        h('span', {}, `${x.lessons.length} dars · ${fmtDur(x.lessons.reduce((b, l) => b + (l.duration || 0), 0))}`)))),
    h('h2', {}, 'Bu kurs kimlar uchun'),
    h('div', { class: 'chips' }, ['SQL\'ni noldan boshlayotganlar', 'Data Analytics\'ga o\'tmoqchilar', 'Excel\'dan katta ma\'lumotga o\'tayotganlar', 'Talabalar va o\'qituvchilar'].map((t) => h('span', { class: 'chip' }, t))));
}

function renderAuthor(page, s, ctx) {
  const a = s.settings || {};
  const links = [a.telegramUrl, a.youtubeUrl, a.linkedinUrl, a.githubUrl].filter(Boolean);
  page.append(
    h('div', { class: 'author-head' },
      h('img', { src: a.aboutPhoto || '', alt: a.aboutName || 'Muallif' }),
      h('div', {},
        h('div', { class: 'crumb' }, 'Kurs muallifi'),
        h('h1', {}, a.aboutName || 'Valijon Maxmudov'),
        h('p', { class: 'role' }, a.aboutRole || ''),
        a.aboutGoal ? h('p', { class: 'goal' }, a.aboutGoal) : null,
        h('div', { class: 'btn-row' },
          links.map((u) => h('button', { class: 'btn small', onclick: () => open(u) }, linkLabel(u) + ' ↗')),
          h('button', { class: 'btn small', onclick: () => open(SITE + '/about') }, 'umaxmudov.uz ↗')))),
    h('h2', {}, 'Men haqimda'),
    h('div', { class: 'bio' }, String(a.aboutBio || '').split(/\n\s*\n/).filter(Boolean).map((p) => h('p', {}, p.trim()))));
  const skills = (a.aboutSkills || []).filter((x) => x && x.title);
  if (skills.length) {
    page.append(h('h2', {}, 'Nimalarni o\'rgataman'),
      h('div', { class: 'chips' }, skills.map((x) => {
        const chip = h(x.url ? 'button' : 'span', { class: 'chip', title: x.description || '' }, `${x.icon || ''} ${x.title}`.trim());
        if (x.url) chip.onclick = () => open(x.url);
        return chip;
      })));
  }
  const nProj = (s.portfolio || []).length;
  const nCourses = (s.courses || []).length;
  page.append(h('div', { class: 'hero-card', style: 'grid-template-columns: minmax(0,1fr) auto; margin-top: 28px' },
    h('div', {}, h('strong', {}, `${nCourses} ta videokurs va ${nProj} ta loyiha`),
      h('p', { class: 'lead', style: 'margin-top:4px' }, 'Kompyuter savodxonligi, Office, AutoCAD, SQL — barchasi bepul.')),
    h('button', { class: 'btn primary', onclick: () => ctx.go('catalog') }, 'Kurslar va loyihalar →')));
}

function projectCards(s) {
  return h('div', { class: 'cards' }, (s.portfolio || []).map((p) =>
    h('div', { class: 'card proj' },
      p.imageUrl ? h('img', { src: p.imageUrl, alt: p.title }) : null,
      h('div', { class: 'body' },
        h('h3', {}, p.title),
        h('p', {}, p.description || ''),
        p.date ? h('div', { class: 'meta' }, 'Asos solingan: ' + uzDate(p.date)) : null,
        h('div', { class: 'links' }, (p.links || []).map((l) => {
          const url = typeof l === 'string' ? l : l.url;
          const label = (typeof l === 'object' && (l.label || l.title)) || linkLabel(url || '');
          return url ? h('button', { class: 'btn small ghost', onclick: () => open(url) }, label + ' ↗') : null;
        }))))));
}

function renderCatalog(page, s, ctx) {
  const list = (s.courses || []).filter((c) => c.status !== 'draft');
  page.append(
    h('div', { class: 'crumb' }, 'umaxmudov.uz'),
    h('h1', {}, 'Kurslar va loyihalar'),
    h('p', { class: 'lead' }, 'Barcha kurslar bepul va saytda ochiq. Kurs ustiga bossangiz, u brauzerda ochiladi.'),
    h('h2', {}, `Videokurslar (${list.length})`),
    h('div', { class: 'cards' }, list.map((c) => {
      const isCur = c.slug === ctx.course.slug;
      return h('div', { class: 'card' + (isCur ? ' current' : '') },
        h('img', { src: c.coverImage || '', alt: c.title }),
        h('div', { class: 'body' },
          h('h3', {}, c.title),
          h('div', { class: 'meta' }, [c.level && c.level.name, c.lessonsCount ? c.lessonsCount + ' dars' : null, c.totalDuration ? fmtDur(c.totalDuration) : null].filter(Boolean).join(' · ')),
          h('p', {}, (c.description || '').slice(0, 140)),
          h('div', { class: 'links' }, isCur
            ? h('span', { class: 'chip' }, '✓ Hozir o\'qiyapsiz')
            : h('button', { class: 'btn small primary', onclick: () => open(`${SITE}/kurslar/${c.slug}`) }, 'Saytda ochish ↗'))));
    })),
    h('h2', {}, 'Loyihalar'),
    projectCards(s));
}

export function refreshSite() { site = null; }
export { toast };
