// FAQAT PROTOTIP uchun 3 ta namoyish masalasi (ochiq repoda turadi).
// Haqiqiy masalalar yopiq repoda (wmteam95/dm-sql-mashqlar) va dasturga shifrlangan paket sifatida keladi.
export const SAMPLE_PACK = {
  version: 'demo',
  tags: ['SELECT', 'WHERE', 'ORDER BY', 'JOIN', 'GROUP BY', 'Subquery'],
  lessonLinks: [{ match: 'WHERE', tag: 'WHERE' }, { match: 'JOIN', tag: 'JOIN' }, { match: 'guruhlash', tag: 'GROUP BY' }],
  problems: [
    {
      id: 'demo1', no: 1, title: 'Qizil rangli mashinalar', level: 'oson', tags: ['WHERE'],
      text: `Avtosalondagi **qizil** rangli mashinalarning **modeli** va **yilini** chiqaring.`,
      tables: { cars: { columns: [['id', 'INT'], ['model', 'NVARCHAR(30)'], ['color', 'NVARCHAR(20)'], ['year', 'INT']],
        rows: [[1, 'Cobalt', 'Oq', 2022], [2, 'Tracker', 'Qizil', 2024], [3, 'Onix', 'Qizil', 2023], [4, 'Damas', 'Kulrang', 2021]] } },
      hidden: { cars: [[1, 'A', 'Qizil', 2020], [2, 'B', 'Qora', 2021], [3, 'C', 'Qizil', 2025]] },
      hint: `color = 'Qizil'`,
      solution: `SELECT model, year\nFROM cars\nWHERE color = 'Qizil';`,
    },
    {
      id: 'demo2', no: 2, title: 'Mualliflar va kitoblari', level: 'orta', tags: ['JOIN'],
      text: `Har bir kitobning **nomi** va **muallifining ismini** chiqaring.\n\nUstunlar: \`title\`, \`author\`.`,
      tables: {
        books: { columns: [['id', 'INT'], ['title', 'NVARCHAR(50)'], ['author_id', 'INT']], rows: [[1, 'Kitob A', 2], [2, 'Kitob B', 1], [3, 'Kitob C', 2]] },
        authors: { columns: [['id', 'INT'], ['name', 'NVARCHAR(50)']], rows: [[1, 'Muallif 1'], [2, 'Muallif 2']] },
      },
      hidden: { books: [[1, 'X', 1], [2, 'Y', 3]], authors: [[1, 'M1'], [3, 'M3']] },
      expectedColumns: ['title', 'author'],
      hint: `books.author_id = authors.id`,
      solution: `SELECT b.title, a.name AS author\nFROM books AS b\nJOIN authors AS a ON a.id = b.author_id;`,
    },
    {
      id: 'demo3', no: 3, title: 'Janrlar bo\'yicha kitoblar', level: 'qiyin', tags: ['GROUP BY'],
      text: `Har bir janrda nechta kitob borligini chiqaring.\n\nUstunlar: \`genre\`, \`books\`.`,
      tables: { library: { columns: [['id', 'INT'], ['title', 'NVARCHAR(50)'], ['genre', 'NVARCHAR(30)']],
        rows: [[1, 'K1', 'Roman'], [2, 'K2', 'She\'riyat'], [3, 'K3', 'Roman']] } },
      hidden: { library: [[1, 'a', 'X'], [2, 'b', 'X'], [3, 'c', 'X'], [4, 'd', 'Y']] },
      expectedColumns: ['genre', 'books'],
      hint: `GROUP BY genre, COUNT(*)`,
      solution: `SELECT genre, COUNT(*) AS books\nFROM library\nGROUP BY genre;`,
    },
  ],
};
