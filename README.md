# DM SQL — Data Maxmudov

[uMaxmudov.uz/kurslar/sql](https://umaxmudov.uz/kurslar/sql) kursi uchun **bepul** Windows dasturi. Unda videodarslar, dars matnlari va fayllar bor, ichida esa **SQL Server muhiti** ham mavjud: SQL'ni o'rganish uchun boshqa hech narsa o'rnatish shart emas.

## ⬇️ Yuklab olish

1. **[Releases](https://github.com/wmteam95/data-maxmudov-sql/releases/latest)** sahifasidan `DMSQL-Setup-X.Y.Z.exe` faylini yuklab oling.
2. Faylni ishga tushiring. Windows administrator ruxsatini so'raydi, chunki SQL Server LocalDB ham o'rnatiladi.
3. Ish stolidagi **DM SQL** belgisini oching.

> Windows "SmartScreen" ogohlantirish chiqarsa: **More info → Run anyway** ni bosing (dastur hozircha raqamli imzolanmagan).

**Talablar:** Windows 10/11 (64-bit), videodarslar uchun internet. O'rnatish paytida ham internet kerak: kompyuterda .NET Desktop Runtime yoki SQL Server bo'lmasa, installer ularni o'zi yuklab oladi (installer o'zi ~5 MB).

## Imkoniyatlar

- **Darslar** saytdan avtomatik olinadi (`/api/courses/sql`): saytga yangi dars qo'shilsa, dasturda ham paydo bo'ladi. Internet bo'lmasa, oxirgi saqlangan nusxa ko'rsatiladi.
- **Videodarslar** YouTube'dan dastur ichida ochiladi.
- **Dars matni**: har bir kod blokida "→ Editorga" tugmasi bor, kod bitta bosishda SQL muharririga o'tadi.
- **Fayllar**: `.sql` fayllar to'g'ridan-to'g'ri editorda ochiladi, `.bak` fayllar esa bitta tugma bilan SQL Server'ga restore qilinadi.
- **SQL muharriri** (SSMS'ning soddalashtirilgan ko'rinishi):
  - `F5` / `Ctrl+Enter` bilan bajarish (belgilangan qismni yoki hammasini);
  - `GO` bo'yicha batch'larga ajratadi;
  - bir nechta tab, har birida alohida sessiya (`USE`, `#temp` jadvallar shu tabda saqlanadi);
  - natijalar jadvali, xabarlar (`rows affected`, `PRINT`) va xatoni bosganda shu qatorga o'tish;
  - obyektlar paneli (jadvallar, ustunlar, view'lar, procedure'lar) va avtoto'ldirish;
  - natijani Excel'ga nusxalash.
- **SQL Server**: installer SQL Server Express **LocalDB**'ni ham o'rnatadi. Kompyuterda `.\SQLEXPRESS` bo'lsa, unga ham ulanish mumkin.
- Kun va tun rejimlari, kurs bo'yicha progress.

## Tuzilishi

```
ui/                 HTML/JS interfeys (CodeMirror, esbuild) -> ui/dist
src/SqlKurs/        .NET 10 WPF + WebView2 host (SQL, API, fayllar)
installer/          Inno Setup skripti
.github/workflows/  GitHub Actions: build + installer + release
```

## Yangi versiya chiqarish

`version.txt` faylidagi versiyani o'zgartiring (masalan `1.0.1`) va push qiling. GitHub Actions installerni yig'adi va **Releases** bo'limiga `DMSQL-Setup-1.0.1.exe` faylini joylaydi. Versiyada `-` bo'lsa (`1.1.0-beta.1`), u pre-release sifatida chiqadi. Oddiy push qilinganda ham installer yig'iladi va Actions → Artifacts bo'limida paydo bo'ladi.

## Lokal ishlab chiqish

```bash
cd ui && npm ci && npm run build    # UI
dotnet run --project src/SqlKurs    # Windows'da
```

UI'ni brauzerda mock rejimda ham ochish mumkin: `ui/dist/index.html` (http server orqali).

## Ma'lumotlar qayerda

`%LOCALAPPDATA%\SqlKurs`: kesh, sozlamalar, log va WebView2 profili (progress, editor tablari).
