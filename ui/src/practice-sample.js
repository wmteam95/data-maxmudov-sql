// PROTOTIP uchun namuna masalalar. Haqiqiy dasturda masalalar shifrlangan paketdan keladi
// (manba — private repo). Bu faylda yechimlar ochiq turibdi, chunki u faqat prototipga kiradi.
export const SAMPLE_PACK = {
  version: '2026.12.18-proto',
  tags: ['SELECT', 'WHERE', 'ORDER BY', 'JOIN', 'GROUP BY', 'Subquery'],
  problems: [
    {
      id: 'p001', no: 1, title: 'Toshkentdagi kuryerlar', level: 'oson', tags: ['SELECT', 'WHERE'],
      text: `Yetkazib berish xizmatida kuryerlar ro'yxati bor. **Toshkent** shahrida ishlaydigan kuryerlarning **ismi** va **yoshini** chiqaring.

Natijadagi qatorlar tartibi muhim emas.`,
      tables: {
        couriers: { columns: [['id', 'INT'], ['name', 'NVARCHAR(50)'], ['city', 'NVARCHAR(50)'], ['age', 'INT']],
          rows: [[1, 'Jasur', 'Toshkent', 24], [2, 'Dilnoza', 'Samarqand', 31], [3, 'Otabek', 'Toshkent', 19], [4, 'Madina', 'Buxoro', 27]] },
      },
      hidden: { couriers: [[1, 'Sardor', 'Andijon', 22], [2, 'Kamola', 'Toshkent', 35], [3, 'Bekzod', 'Toshkent', 28], [4, 'Nilufar', 'Toshkent', 41], [5, 'Shoxrux', 'Xiva', 30]] },
      hint: 'WHERE shartida matn qiymati bittalik qo\'shtirnoq ichida yoziladi: city = \'...\'',
      solution: `SELECT name, age\nFROM couriers\nWHERE city = 'Toshkent';`,
    },
    {
      id: 'p002', no: 2, title: 'Olimpiada g\'oliblari', level: 'oson', tags: ['WHERE', 'ORDER BY'],
      text: `Matematika olimpiadasi natijalari jadvalda saqlangan. **80 va undan yuqori** ball olgan o'quvchilarning **ismi** va **balini** chiqaring.

Natija **ball bo'yicha kamayish tartibida** bo'lsin (eng yuqori ball birinchi). Bu masalada tartib tekshiriladi.`,
      orderMatters: true,
      tables: {
        results: { columns: [['id', 'INT'], ['student', 'NVARCHAR(50)'], ['school', 'NVARCHAR(50)'], ['score', 'INT']],
          rows: [[1, 'Aziza', '12-maktab', 92], [2, 'Bobur', '5-maktab', 74], [3, 'Lola', '12-maktab', 80], [4, 'Temur', '41-maktab', 88]] },
      },
      hidden: { results: [[1, 'Anvar', '3-maktab', 99], [2, 'Zarina', '7-maktab', 79], [3, 'Ulug\'bek', '3-maktab', 81], [4, 'Shahzoda', '9-maktab', 80], [5, 'Doniyor', '7-maktab', 95]] },
      hint: '"80 va undan yuqori" — bu >= belgisi. Kamayish tartibi uchun ORDER BY ... DESC.',
      solution: `SELECT student, score\nFROM results\nWHERE score >= 80\nORDER BY score DESC;`,
    },
    {
      id: 'p003', no: 3, title: 'Xodim va uning bo\'limi', level: 'oson', tags: ['JOIN'],
      text: `Kompaniyada xodimlar va bo'limlar alohida jadvallarda saqlanadi. Har bir xodimning **ismi** va u ishlaydigan **bo'lim nomini** chiqaring.

Bo'limga biriktirilmagan xodimlar (\`dept_id\` = NULL) natijaga kirmasin.`,
      tables: {
        employees: { columns: [['id', 'INT'], ['name', 'NVARCHAR(50)'], ['dept_id', 'INT']],
          rows: [[1, 'Akmal', 1], [2, 'Feruza', 2], [3, 'Rustam', null], [4, 'Sevara', 1]] },
        departments: { columns: [['id', 'INT'], ['name', 'NVARCHAR(50)']], rows: [[1, 'IT'], [2, 'Moliya'], [3, 'Marketing']] },
      },
      hidden: {
        employees: [[1, 'Ravshan', 3], [2, 'Mohira', null], [3, 'Ilhom', 2], [4, 'Shoira', 3], [5, 'Nodir', 1]],
        departments: [[1, 'Logistika'], [2, 'HR'], [3, 'Savdo']],
      },
      expectedColumns: ['employee', 'department'],
      hint: 'Ikkala jadvalda ham bor bo\'lgan qatorlar kerak — INNER JOIN. Ikkala jadvalda ham "name" ustuni bor, shuning uchun AS bilan nom bering.',
      solution: `SELECT e.name AS employee, d.name AS department\nFROM employees AS e\nJOIN departments AS d ON d.id = e.dept_id;`,
    },
    {
      id: 'p004', no: 4, title: 'Hech narsa xarid qilmagan mijozlar', level: 'orta', tags: ['JOIN'],
      text: `Internet-do'konda ro'yxatdan o'tgan, lekin **birorta ham buyurtma bermagan** mijozlarning **ismini** chiqaring.`,
      tables: {
        customers: { columns: [['id', 'INT'], ['name', 'NVARCHAR(50)'], ['phone', 'NVARCHAR(20)']],
          rows: [[1, 'Alisher', '+998 90 111 22 33'], [2, 'Gulnora', '+998 93 444 55 66'], [3, 'Javlon', '+998 97 777 88 99'], [4, 'Munisa', '+998 99 123 45 67']] },
        orders: { columns: [['id', 'INT'], ['customer_id', 'INT'], ['amount', 'INT'], ['order_date', 'DATE']],
          rows: [[1, 1, 120000, '2026-11-02'], [2, 3, 45000, '2026-11-05'], [3, 1, 80000, '2026-11-20']] },
      },
      hidden: {
        customers: [[1, 'Komil', '-'], [2, 'Laylo', '-'], [3, 'Murod', '-'], [4, 'Nigora', '-'], [5, 'Oybek', '-']],
        orders: [[1, 2, 10000, '2026-10-01'], [2, 5, 20000, '2026-10-02'], [3, 2, 30000, '2026-10-03']],
      },
      hint: 'LEFT JOIN barcha mijozlarni saqlab qoladi. Buyurtmasi yo\'q mijozda orders ustunlari NULL bo\'ladi — shuni WHERE da tekshiring.',
      solution: `SELECT c.name\nFROM customers AS c\nLEFT JOIN orders AS o ON o.customer_id = c.id\nWHERE o.id IS NULL;`,
    },
    {
      id: 'p005', no: 5, title: 'Rahbaridan ko\'p maosh oladiganlar', level: 'orta', tags: ['JOIN'],
      text: `\`staff\` jadvalida har bir xodimning rahbari \`manager_id\` ustunida ko'rsatilgan (rahbar ham shu jadvaldagi xodim). **O'z rahbaridan ko'proq maosh oladigan** xodimlarning **ismini** chiqaring.`,
      tables: {
        staff: { columns: [['id', 'INT'], ['name', 'NVARCHAR(50)'], ['salary', 'INT'], ['manager_id', 'INT']],
          rows: [[1, 'Sherzod', 9000, null], [2, 'Ozoda', 9500, 1], [3, 'Behruz', 6000, 1], [4, 'Kamron', 7000, 3]] },
      },
      hidden: { staff: [[1, 'Asal', 5000, null], [2, 'Bunyod', 4000, 1], [3, 'Charos', 6000, 1], [4, 'Diyor', 4500, 2], [5, 'Elyor', 3000, 2]] },
      hint: 'Jadvalni o\'zi bilan birlashtiring (self join): bir nusxasi xodim, ikkinchisi — rahbar.',
      solution: `SELECT e.name\nFROM staff AS e\nJOIN staff AS m ON m.id = e.manager_id\nWHERE e.salary > m.salary;`,
    },
    {
      id: 'p006', no: 6, title: 'Kutubxona a\'zolari shaharlar bo\'yicha', level: 'orta', tags: ['GROUP BY'],
      text: `Kutubxonaning a'zolari turli shaharlardan. Har bir shahar uchun **a'zolar sonini** hisoblang, lekin faqat **kamida 2 ta** a'zosi bor shaharlarni chiqaring.

Ustunlar: \`city\`, \`members\`.`,
      tables: {
        members: { columns: [['id', 'INT'], ['full_name', 'NVARCHAR(60)'], ['city', 'NVARCHAR(50)'], ['joined', 'DATE']],
          rows: [[1, 'Ra\'no Q.', 'Namangan', '2025-03-01'], [2, 'Sanjar T.', 'Farg\'ona', '2025-04-12'], [3, 'Hulkar M.', 'Namangan', '2025-06-30'], [4, 'Islom A.', 'Qarshi', '2026-01-15'], [5, 'Yulduz B.', 'Namangan', '2026-02-02'], [6, 'Abror N.', 'Farg\'ona', '2026-05-09']] },
      },
      hidden: { members: [[1, 'A', 'Nukus', '2025-01-01'], [2, 'B', 'Termiz', '2025-01-01'], [3, 'C', 'Nukus', '2025-01-01'], [4, 'D', 'Jizzax', '2025-01-01'], [5, 'E', 'Jizzax', '2025-01-01'], [6, 'F', 'Jizzax', '2025-01-01'], [7, 'G', 'Navoiy', '2025-01-01']] },
      expectedColumns: ['city', 'members'],
      hint: 'Guruhlangandan keyingi shart WHERE emas, HAVING bilan yoziladi.',
      solution: `SELECT city, COUNT(*) AS members\nFROM members\nGROUP BY city\nHAVING COUNT(*) >= 2;`,
    },
    {
      id: 'p007', no: 7, title: 'Har bir bo\'limning eng yuqori maoshi', level: 'qiyin', tags: ['JOIN', 'GROUP BY', 'Subquery'],
      text: `Har bir bo'limda **eng yuqori maosh oladigan** xodim(lar)ni toping. Agar bir bo'limda ikki xodim bir xil eng yuqori maosh olsa — ikkalasi ham chiqsin.

Ustunlar: \`department\`, \`employee\`, \`salary\`.`,
      tables: {
        workers: { columns: [['id', 'INT'], ['name', 'NVARCHAR(50)'], ['salary', 'INT'], ['dept_id', 'INT']],
          rows: [[1, 'Zafar', 7000, 1], [2, 'Malika', 9000, 1], [3, 'Husan', 6000, 2], [4, 'Nodira', 8000, 2], [5, 'Umid', 9000, 1]] },
        depts: { columns: [['id', 'INT'], ['name', 'NVARCHAR(50)']], rows: [[1, 'IT'], [2, 'Savdo']] },
      },
      hidden: {
        workers: [[1, 'K1', 100, 1], [2, 'K2', 300, 2], [3, 'K3', 300, 2], [4, 'K4', 200, 3], [5, 'K5', 150, 1], [6, 'K6', 50, 3]],
        depts: [[1, 'Ombor'], [2, 'Moliya'], [3, 'Yuridik']],
      },
      expectedColumns: ['department', 'employee', 'salary'],
      hint: 'Avval har bir bo\'limning MAX(salary) qiymatini toping (GROUP BY dept_id), keyin xodimlarni shu natija bilan birlashtiring.',
      solution: `SELECT d.name AS department, w.name AS employee, w.salary\nFROM workers AS w\nJOIN depts AS d ON d.id = w.dept_id\nJOIN (SELECT dept_id, MAX(salary) AS mx\n      FROM workers\n      GROUP BY dept_id) AS m\n  ON m.dept_id = w.dept_id AND m.mx = w.salary;`,
    },
  ],
};
