// Natijani kutilgan natija bilan solishtirish.
// Haqiqiy dasturda kutilgan natija o'rniga uning "barmoq izi" (hash) saqlanadi — xuddi shu normallashtirish bilan.
function norm(v) {
  if (v === null || v === undefined) return '∅';
  if (typeof v === 'number') return String(Math.round(v * 1e6) / 1e6);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v);
  return /^-?\d+(\.\d+)?$/.test(s) ? String(Math.round(Number(s) * 1e6) / 1e6) : s;
}

export function compareResults(got, exp, p) {
  const gc = got.columns.length, ec = exp.columns.length;
  if (gc !== ec) return { ok: false, reason: `Ustunlar soni mos emas: kutilgan ${ec} ta, sizda ${gc} ta.` };
  if (p.expectedColumns) {
    const gn = got.columns.map((c) => String(c.name).toLowerCase());
    const bad = p.expectedColumns.filter((c, i) => gn[i] !== c.toLowerCase());
    if (bad.length) return { ok: false, reason: `Ustun nomlari: kutilgan ${p.expectedColumns.join(', ')} — sizda ${got.columns.map((c) => c.name).join(', ')}. AS bilan nom bering.` };
  }
  if (got.rows.length !== exp.rows.length) return { ok: false, reason: `Qatorlar soni mos emas: kutilgan ${exp.rows.length} ta, sizda ${got.rows.length} ta.` };
  const g = got.rows.map((r) => JSON.stringify(r.map(norm)));
  const e = exp.rows.map((r) => JSON.stringify(r.map(norm)));
  if (p.orderMatters) {
    const same = g.every((x, i) => x === e[i]);
    if (same) return { ok: true };
    const sameSet = [...g].sort().join('|') === [...e].sort().join('|');
    return { ok: false, reason: sameSet ? 'Qiymatlar to\'g\'ri, lekin tartib noto\'g\'ri. ORDER BY ni tekshiring.' : 'Qiymatlar kutilgan natijadan farq qiladi.' };
  }
  return [...g].sort().join('|') === [...e].sort().join('|') ? { ok: true } : { ok: false, reason: 'Qatorlar soni to\'g\'ri, lekin qiymatlar kutilgan natijadan farq qiladi.' };
}
