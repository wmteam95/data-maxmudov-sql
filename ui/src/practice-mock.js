// PROTOTIP: masalalarni brauzerda tekshirish (alasql — soddalashtirilgan SQL dvigatel).
// Haqiqiy dasturda xuddi shu ish LocalDB'da, dm_mashq bazasida, tranzaksiya ichida bajariladi.
import alasql from 'alasql';
import { SAMPLE_PACK } from './practice-sample.js';
import { compareResults } from './practice-check.js';

const byId = Object.fromEntries(SAMPLE_PACK.problems.map((p) => [p.id, p]));

function makeDb(p, data) {
  const db = new alasql.Database();
  for (const [name, t] of Object.entries(p.tables)) {
    db.exec(`CREATE TABLE ${name} (${t.columns.map(([c, ty]) => `${c} ${ty}`).join(', ')})`);
    const rows = (data && data[name]) || t.rows;
    db.tables[name].data = rows.map((r) => Object.fromEntries(t.columns.map(([c], i) => [c, r[i]])));
  }
  return db;
}

function run(p, data, sqlText) {
  const db = makeDb(p, data);
  const clean = sqlText.replace(/--[^\n]*/g, '').replace(/;\s*$/, '').trim();
  const res = db.exec(clean.replace(/\bNVARCHAR\b/gi, 'STRING'));
  const recs = Array.isArray(res) && Array.isArray(res[0]) ? res[res.length - 1] : res;
  if (!Array.isArray(recs)) return { columns: [], rows: [] };
  const cols = recs.length ? Object.keys(recs[0]) : [];
  return { columns: cols.map((c) => ({ name: c, numeric: recs.some((r) => typeof r[c] === 'number') })), rows: recs.map((r) => cols.map((c) => (r[c] === undefined ? null : r[c]))) };
}

function translateError(msg) {
  const m = /Table does not exist: (\w+)/.exec(msg);
  if (m) return `Invalid object name '${m[1]}'.`;
  return msg;
}

export function mockPack() {
  return {
    version: SAMPLE_PACK.version,
    tags: SAMPLE_PACK.tags,
    lessonLinks: SAMPLE_PACK.lessonLinks,
    problems: SAMPLE_PACK.problems.map((p) => {
      const ex = run(p, null, p.solution);
      // Haqiqiy paketda: yashirin datasetlar va yechim shifrlangan, kutilgan natija — faqat namunaniki
      const { hidden, solution, ...pub } = p;
      return { ...pub, expected: ex, solution };
    }),
  };
}

export async function mockRun({ id, sql, check }) {
  const p = byId[id];
  const t0 = performance.now();
  let rs;
  try { rs = run(p, null, sql); } catch (e) {
    return { resultSets: [], messages: [{ kind: 'error', text: translateError(e.message) }], elapsedMs: Math.round(performance.now() - t0) };
  }
  const out = { resultSets: [{ ...rs, rowCount: rs.rows.length }], messages: [{ kind: 'info', text: `(${rs.rows.length} rows affected)` }], elapsedMs: Math.max(1, Math.round(performance.now() - t0)) };
  if (!check) return out;

  const exp = run(p, null, p.solution);
  const v1 = compareResults(rs, exp, p);
  if (!v1.ok) { out.verdict = { ok: false, stage: 'sample', ...v1 }; return out; }
  let hid;
  try { hid = run(p, p.hidden, sql); } catch (e) { out.verdict = { ok: false, stage: 'hidden', reason: 'Yashirin testda xato: ' + translateError(e.message) }; return out; }
  const v2 = compareResults(hid, run(p, p.hidden, p.solution), p);
  out.verdict = v2.ok ? { ok: true } : { ok: false, stage: 'hidden', reason: 'Namunada natija to\'g\'ri, lekin yashirin testda xato chiqdi. So\'rovingiz faqat namunadagi qiymatlarga moslashtirilmaganmi? Shartni umumiyroq yozing.' };
  return out;
}

window.__practiceMock = { mockPack, mockRun };
