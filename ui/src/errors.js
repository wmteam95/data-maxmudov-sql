// SQL Server xatolarining o'zbekcha izohi (boshlovchilar uchun).
// Kalit: xato raqami (Msg N). {0} — xabardagi birinchi '...' ichidagi nom.

const E = {
  102: "Sintaksis xatosi: ko'rsatilgan joy atrofida nimadir tushib qolgan yoki ortiqcha — vergul, qavs, tirnoq yoki kalit so'z. Qatorni sinchiklab tekshiring.",
  105: "Tirnoq yopilmagan: matn ' bilan boshlangan bo'lsa, ' bilan tugashi kerak. Masalan: 'Toshkent'.",
  109: "INSERT'da ustunlar qiymatlardan ko'p. Ro'yxatdagi har bir ustunga VALUES ichida bitta qiymat bo'lishi kerak.",
  110: "INSERT'da qiymatlar ustunlardan ko'p. Ustunlar ro'yxati va VALUES soni teng bo'lishi kerak.",
  111: "CREATE VIEW / PROCEDURE / FUNCTION batch'dagi yagona buyruq bo'lishi kerak. Oldidan GO qo'ying yoki faqat shu qismni belgilab bajaring.",
  137: "O'zgaruvchi e'lon qilinmagan: avval DECLARE @nom turi; yozing. Eslatma: GO dan keyin o'zgaruvchilar unutiladi.",
  156: "Kalit so'z noto'g'ri joyda turibdi. Buyruqlar tartibini tekshiring: SELECT → FROM → WHERE → GROUP BY → HAVING → ORDER BY.",
  207: "'{0}' nomli ustun topilmadi. Ustun nomini va jadvalni tekshiring. Matn qiymatlari qo'shtirnoq (\") emas, bittalik tirnoq (') ichida yoziladi.",
  208: "'{0}' nomli jadval yoki view topilmadi. Nomi to'g'ri yozilganini va kerakli baza tanlanganini tekshiring (yuqoridagi \"Baza\" ro'yxati yoki USE buyrug'i).",
  209: "'{0}' ustuni bir nechta jadvalda bor, SQL qaysi birini olishni bilmaydi. Oldiga jadval nomi yoki alias qo'ying: c.{0}.",
  213: "INSERT'dagi ustunlar soni va qiymatlar soni mos emas. Ustunlarni aniq sanab yozing: INSERT INTO jadval (a, b) VALUES (1, 2).",
  241: "Sana formati noto'g'ri. Sanani 'YYYY-MM-DD' ko'rinishida yozing, masalan '2025-01-31'.",
  245: "Turni o'zgartirib bo'lmadi: masalan, matnni songa aylantirib bo'lmaydi. Ustun turini yoki qiymatni tekshiring, kerak bo'lsa TRY_CAST ishlating.",
  515: "NOT NULL ustunga qiymat berilmadi. Bu ustunni INSERT'da albatta to'ldiring.",
  547: "Bog'liqlik buzildi: FOREIGN KEY bo'yicha bog'langan jadvalda mos yozuv yo'q (yoki CHECK sharti bajarilmadi).",
  911: "'{0}' nomli baza yo'q. Avval CREATE DATABASE {0}; bilan yarating yoki nomini tekshiring.",
  1033: "ORDER BY view, subquery yoki CTE ichida (TOP'siz) ishlatilmaydi. Saralashni eng tashqi SELECT'ga o'tkazing.",
  1801: "Bunday nomli baza allaqachon bor. Boshqa nom bering yoki avval DROP DATABASE qiling.",
  1913: "Bunday nomli indeks allaqachon bor. Boshqa nom bering.",
  2601: "Takrorlanuvchi qiymat: UNIQUE ustunda bu qiymat allaqachon bor.",
  2627: "Takrorlanuvchi kalit: PRIMARY KEY yoki UNIQUE ustunda bu qiymat allaqachon bor. Har bir qator kaliti betakror bo'lishi kerak.",
  2628: "Matn ustunga sig'madi: qiymat VARCHAR(n) uzunligidan oshib ketdi. Ustunni kattaroq qiling yoki qiymatni qisqartiring.",
  2714: "'{0}' nomli obyekt (jadval, view...) allaqachon bor. Boshqa nom bering yoki avval DROP qiling. Kod qayta bajarilsa, DROP TABLE IF EXISTS foydali.",
  2812: "'{0}' nomli stored procedure topilmadi. Nomini va tanlangan bazani tekshiring.",
  3701: "O'chirmoqchi bo'lgan obyekt topilmadi. Xatosiz o'chirish uchun DROP TABLE IF EXISTS ... yozing.",
  3702: "Baza hozir ishlatilmoqda, shuning uchun o'chirib bo'lmaydi. Avval USE master; bajaring, keyin DROP DATABASE.",
  4104: "'{0}' bog'lanmadi: jadval nomi yoki alias noto'g'ri. Masalan c.name yozilgan, lekin FROM/JOIN'da 'c' alias e'lon qilinmagan.",
  4108: "Window funksiyalar (ROW_NUMBER, RANK, SUM() OVER...) faqat SELECT yoki ORDER BY'da ishlaydi. WHERE'da filtrlash uchun CTE yoki subquery'ga o'rang.",
  4109: "Window funksiyani boshqa agregat ichida ishlatib bo'lmaydi. Avval CTE'da hisoblang, keyin agregatlang.",
  4145: "Shart to'liq emas: WHERE yoki ON ichida taqqoslash (=, >, < ...) yetishmayapti.",
  8115: "Son turiga sig'madi (overflow). Kattaroq tur ishlating: INT o'rniga BIGINT yoki DECIMAL.",
  8120: "SELECT'dagi ustun GROUP BY'da yo'q va agregat funksiya (SUM, COUNT...) ichida ham emas. Uni GROUP BY'ga qo'shing yoki agregatga o'rang.",
  8134: "Nolga bo'lish. Maxrajni NULLIF(maxraj, 0) bilan o'rang — natija xato o'rniga NULL bo'ladi.",
  8152: "Matn ustunga sig'madi: qiymat VARCHAR(n) uzunligidan oshib ketdi.",
  8155: "Subquery yoki CTE'dagi hisoblangan ustunga nom berilmagan. AS nom qo'shing: SUM(sales) AS total.",
};

/** SQL xabaridan izoh matnini qaytaradi yoki null. */
export function explainError(text) {
  const m = /Msg (\d+)/.exec(text || '');
  if (!m) return null;
  const tpl = E[+m[1]];
  if (!tpl) return null;
  const name = (/'([^']+)'/.exec(text) || [])[1] || '';
  return tpl.replaceAll('{0}', name);
}
