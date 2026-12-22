// "Nima yangi" oynasi uchun o'zgarishlar tarixi (eng yangisi tepada).
// MUHIM: har bir yangi relizda shu yerga yozuv qo'shing — aks holda GitHub Actions build xato beradi.
export const CHANGELOG = [
  { v: '2.0.1', notes: `- **Dasturlar** va **Loyihalar** ro'yxati endi umaxmudov.uz/loyihalar sahifasidan olinadi
- Dasturlar ikki joyda takrorlanmaydi
- "Barcha loyihalar" tugmasi qo'shildi` },
  { v: '2.0.0', notes: `- Yangi bo'lim: **Mashqlar** — mavzu (WHERE, JOIN, GROUP BY...) va daraja (Oson, O'rtacha, Qiyin) bo'yicha masalalar
- Har bir masalaning o'z kichik jadvallari bor, javob darhol tekshiriladi (yashirin test bilan)
- Masalada **Yordam** va **Yechim** tugmalari; yechilgan masalalar ✓ bilan belgilanadi
- **Qidiruv** (Ctrl+K): darslar va mashqlar bo'yicha, natijalar alohida ko'rsatiladi
- Dars matnining oxirida shu mavzu mashqlariga o'tish havolasi
- Yangi masalalar dasturni yangilamasdan qo'shilib boradi
- Tuzatildi: kichik oynada panellar ekrandan chiqib ketardi
- Tuzatildi: yangilanishdan keyin "Nima yangi" oynasida eski o'zgarishlar chiqardi` },
  { v: '1.3.1', notes: `- Tuzatildi: oyna kichik bo'lganda SQL paneli tepasidagi tugmalar bir-birining ustiga chiqib ketardi` },
  { v: '1.3.0', notes: `- Kodni belgilash qulaylashdi: qator raqamlari ustidan sichqonchani tortib, butun qatorlarni belgilash mumkin (1-qatordan ham)
- Kod belgilansa, tugma "▶ Belgilanganni bajarish" ga o'zgaradi
- Kodni .sql faylga saqlash va ochish: **Ctrl+S**, **Ctrl+Shift+S**, **Ctrl+O**
- Obyektlar panelida o'ng tugma menyusi: birinchi 100 qator, ustunlar bilan SELECT, **CREATE skriptini ko'rish**
- Sozlamalar → SQL editor: o'zbekcha xato izohi va "Nusxa (Excel uchun)" tugmasini yoqish/o'chirish` },
  { v: '1.2.1', notes: `- Tuzatildi: dastur ichidan yangilashda "Access to the path is denied" xatosi
- Tuzatildi: "Kurslar" sahifasida "nullnullnull" yozuvi
- "Nima yangi" oynasida matn to'g'ri ko'rinadi` },
  { v: '1.2.0', notes: `- Darslar ro'yxatini yashirish: chapdagi "Darslar" tugmasini qayta bosing yoki **Ctrl+B**
- "Kurslar" sahifasida yangi **Dasturlar** bo'limi
- Sanalar kun/oy/yil ko'rinishida
- Installer ancha kichraydi (115 MB → ~6 MB)` },
  { v: '1.1.0', notes: `- Yangi nom: Data Maxmudov — SQL
- 6 ta mavzu (Yorug', Tun, Kitob, Okean, Grafit, Yuqori kontrast) va Tizim rejimi
- Sozlamalar: shrift turi va o'lchami, interfeys masshtabi (Ctrl + g'ildirak)
- SQL xatolari ostida o'zbekcha tushuntirish
- Avtoto'ldirish: baza, jadval va ustun nomlari yozish paytida chiqadi
- "Kurs haqida", "Muallif haqida", "Boshqa kurslar va loyihalar" sahifalari
- Saytga qo'shilgan yangi darslar "Yangi" belgisi bilan ko'rinadi
- Dastur ichidan yangilash
- Oyna endi ekrandan chiqib ketmaydi` },
];

/** a > b bo'lsa musbat, teng bo'lsa 0 */
export function cmpVer(a, b) {
  const pa = String(a).split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** Oldingi versiyadan keyin chiqqan (joriy versiyagacha) yozuvlar */
export function changesSince(last, current) {
  return CHANGELOG.filter((c) => cmpVer(c.v, current) <= 0 && (!last || cmpVer(c.v, last) > 0));
}
