// JS <-> C# (WebView2) ko'prigi.
// Dastur ichida: window.chrome.webview orqali C# ga buyruq yuboriladi.
// Oddiy brauzerda (test uchun): mock javoblar qaytadi.

const host = window.chrome && window.chrome.webview;
export const isHost = !!host;

const pending = new Map();
const listeners = new Map();
let seq = 0;

if (host) {
  host.addEventListener('message', (e) => {
    const m = e.data;
    if (!m) return;
    if (m.event) {
      (listeners.get(m.event) || []).forEach((fn) => fn(m.data));
      return;
    }
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.ok) p.resolve(m.result);
    else p.reject(new Error(m.error || 'Noma\'lum xato'));
  });
}

export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, []);
  listeners.get(event).push(fn);
}

export function call(cmd, args = {}) {
  if (!host) return mock(cmd, args);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    host.postMessage({ id, cmd, args });
  });
}

// ---------------- Mock (brauzerda sinash uchun) ----------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mockDbs = ['school_db', 'SalesDB', 'dars_2_darsda', 'master', 'model', 'msdb', 'tempdb'];
let mockDb = 'master';

async function mock(cmd, args) {
  await sleep(120);
  switch (cmd) {
    case 'getCourse': {
      const r = await fetch('course-snapshot.json');
      return { course: await r.json(), source: 'snapshot' };
    }
    case 'sqlStatus':
    case 'sqlConnect':
      return { connected: true, server: '(localdb)\\MSSQLLocalDB', version: 'SQL Server 2025 · Express Edition', instances: ['(localdb)\\MSSQLLocalDB'], localDbInstalled: true };
    case 'listDatabases':
      return mockDbs;
    case 'listObjects':
      return {
        tables: [
          { schema: 'dbo', name: 'customers', columns: [{ name: 'id', type: 'int' }, { name: 'first_name', type: 'varchar(50)' }, { name: 'country', type: 'varchar(50)' }, { name: 'score', type: 'int' }] },
          { schema: 'dbo', name: 'orders', columns: [{ name: 'order_id', type: 'int' }, { name: 'customer_id', type: 'int' }, { name: 'order_date', type: 'date' }, { name: 'sales', type: 'int' }] },
        ],
        views: [{ schema: 'dbo', name: 'v_sales' }],
        procedures: [{ schema: 'dbo', name: 'GetCustomerSummary' }],
      };
    case 'setDatabase':
      mockDb = args.database;
      return { database: mockDb };
    case 'sqlExecute': {
      await sleep(300);
      const s = args.script.toLowerCase();
      const use = s.match(/use\s+\[?(\w+)\]?/);
      if (use) mockDb = use[1];
      const rows = [[1, 'Maria', 'Germany', 350], [2, ' John', 'USA', 900], [3, 'Georg', 'UK', 750], [4, 'Martin', 'Germany', 500], [5, 'Peter', 'USA', null]];
      if (/\bfrom\s+xato|xato_jadval/.test(s)) {
        const top = [[' John', 'USA', 900], ['Georg', 'UK', 750]];
        return {
          database: mockDb, elapsedMs: 12,
          resultSets: [{ columns: [{ name: 'first_name' }, { name: 'country' }, { name: 'score', numeric: true }], rows: top, rowCount: 2, truncated: false }],
          messages: [{ kind: 'info', text: '(2 rows affected)' }, { kind: 'error', text: "Msg 208, Level 16, State 1, Line 6\nInvalid object name 'xato_jadval'.", line: 6 }],
        };
      }
      return {
        database: mockDb, elapsedMs: 37,
        resultSets: [{
          columns: [{ name: 'id', numeric: true }, { name: 'first_name' }, { name: 'country' }, { name: 'score', numeric: true }],
          rows, rowCount: rows.length, truncated: false,
        }],
        messages: [{ kind: 'info', text: '(5 rows affected)' }, { kind: 'ok', text: 'Bajarildi: ' + new Date().toLocaleTimeString() }],
      };
    }
    case 'sqlCancel':
      return true;
    case 'getFileText':
      return '-- mock fayl: ' + args.name + '\nSELECT * FROM customers;\n';
    case 'restoreBak':
      await sleep(800);
      if (!mockDbs.includes('SalesDB')) mockDbs.push('SalesDB');
      return { database: 'SalesDB', messages: ['RESTORE DATABASE successfully processed (mock).'] };
    case 'saveFile':
      return { path: 'C:\\Users\\Valijon\\Downloads\\' + args.name };
    case 'openFile':
    case 'openExternal':
      window.open(args.url, '_blank');
      return true;
    case 'installLocalDb':
      await sleep(1000);
      return { installed: true };
    case 'appInfo':
      return { version: '1.1.0', dataDir: '(mock)' };
    case 'getSite': {
      const [site, img] = await Promise.all([fetch('site-snapshot.json').then((r) => r.json()), fetch('images.json').then((r) => r.json()).catch(() => ({}))]);
      const fix = (u) => img[u] || u;
      site.courses.forEach((c) => { c.coverImage = fix(c.coverImage); });
      site.portfolio.forEach((p) => { p.imageUrl = fix(p.imageUrl); });
      site.settings.aboutPhoto = fix(site.settings.aboutPhoto);
      return site;
    }
    case 'openSqlFile':
      return new Promise((resolve) => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.sql,.txt';
        inp.onchange = async () => {
          const f = inp.files[0];
          resolve(f ? { name: f.name, path: 'C:\\Users\\Valijon\\Documents\\DM SQL\\' + f.name, text: await f.text() } : null);
        };
        inp.click();
      });
    case 'saveSqlFile': {
      if (args.path) return { path: args.path, name: args.path.split('\\').pop() };
      // Prototip: Windows "Saqlash" oynasi o'rniga oddiy oyna
      const def = /\.sql$/i.test(args.name) ? args.name : args.name + '.sql';
      const name = await mockSaveDialog(def);
      if (!name) return null;
      const n = /\.sql$/i.test(name) ? name : name + '.sql';
      return { path: 'C:\\Users\\Valijon\\Documents\\DM SQL\\' + n, name: n };
    }
    case 'scriptObject': {
      const t = { customers: [['id', 'int', 'NOT NULL'], ['first_name', 'varchar(50)', 'NULL'], ['country', 'varchar(50)', 'NULL'], ['score', 'int', 'NULL']],
        orders: [['order_id', 'int', 'NOT NULL'], ['customer_id', 'int', 'NULL'], ['order_date', 'date', 'NULL'], ['sales', 'int', 'NULL']] }[args.name];
      if (!t) return `CREATE VIEW [${args.schema}].[${args.name}] AS\nSELECT customer_id, SUM(sales) AS total_sales\nFROM dbo.orders\nGROUP BY customer_id;\nGO\n`;
      const pk = t[0][0];
      const lines = t.map(([n, ty, nl]) => `[${n}] ${ty} ${nl}`);
      lines.push(`CONSTRAINT [PK_${args.name}] PRIMARY KEY CLUSTERED ([${pk}])`);
      if (args.name === 'orders') lines.push('CONSTRAINT [FK_orders_customers] FOREIGN KEY ([customer_id]) REFERENCES [dbo].[customers] ([id])');
      return `CREATE TABLE [${args.schema}].[${args.name}] (\n    ${lines.join(',\n    ')}\n);\nGO\n`;
    }
    case 'practicePack':
      if (!window.__practiceMock) throw new Error('Mashqlar paketi hali tayyor emas');
      return window.__practiceMock.mockPack();
    case 'practiceRun':
      if (!window.__practiceMock) throw new Error('Mashqlar paketi hali tayyor emas');
      return window.__practiceMock.mockRun(args);
    case 'getApps':
      return fetch('apps-snapshot.json').then((r) => r.json());
    case 'checkUpdate':
      await sleep(600);
      return { current: '1.1.0', latest: '1.1.0', hasUpdate: false };
    case 'installUpdate':
      throw new Error('Namuna rejimida yangilab bo\'lmaydi');
    case 'setZoom':
      document.documentElement.style.zoom = args.factor === 1 ? '' : String(args.factor);
      return true;
    default:
      throw new Error('Mock: noma\'lum buyruq ' + cmd);
  }
}

function mockSaveDialog(def) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'mock-save';
    wrap.innerHTML = `<div class="ms-card"><div class="ms-title">Saqlash — SQL faylni saqlash</div>
      <div class="ms-path">📁 Hujjatlar › DM SQL</div>
      <label>Fayl nomi:<input value="${def.replace(/"/g, '')}"></label>
      <label>Turi:<select><option>SQL fayllar (*.sql)</option></select></label>
      <div class="ms-note">Prototipda bu oddiy oyna. Dasturda Windows'ning o'z "Saqlash" oynasi ochiladi — papkani ham tanlash mumkin.</div>
      <div class="ms-btns"><button class="btn primary" data-ok>Saqlash</button><button class="btn ghost" data-no>Bekor qilish</button></div></div>`;
    document.body.append(wrap);
    const inp = wrap.querySelector('input');
    inp.focus(); inp.setSelectionRange(0, inp.value.replace(/\.sql$/i, '').length);
    const done = (v) => { wrap.remove(); resolve(v); };
    wrap.querySelector('[data-ok]').onclick = () => done(inp.value.trim() || null);
    wrap.querySelector('[data-no]').onclick = () => done(null);
    inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value.trim() || null); if (e.key === 'Escape') done(null); e.stopPropagation(); };
  });
}
