// UI ni yig'ish: src -> dist (WebView2 ichida ochiladi)
import { build } from 'esbuild';
import { mkdirSync, copyFileSync, rmSync, readFileSync, writeFileSync } from 'node:fs';

const out = 'dist';
const proto = process.env.PROTOTYPE === '1';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome110'],
  outfile: `${out}/app.js`,
  legalComments: 'none',
});

await build({
  entryPoints: ['src/fonts.css'],
  bundle: true,
  minify: true,
  outfile: `${out}/fonts.css`,
  loader: { '.woff2': 'file', '.woff': 'file' },
  assetNames: 'fonts/[name]',
});

if (proto) {
  // Prototip: masalalarni brauzerda tekshiradigan alohida skript (haqiqiy dasturga kirmaydi)
  await build({ entryPoints: ['src/practice-mock.js'], bundle: true, minify: true, format: 'iife', target: ['chrome110'], outfile: `${out}/practice-mock.js`, external: ['fs', 'path'], legalComments: 'none' });
  writeFileSync(`${out}/index.html`, readFileSync('src/index.html', 'utf8').replace('</body>', '<script src="practice-mock.js"></script>\n</body>'));
} else copyFileSync('src/index.html', `${out}/index.html`);
copyFileSync('src/app.css', `${out}/app.css`);
for (const f of ['course-snapshot.json', 'site-snapshot.json', 'apps-snapshot.json', ...(proto ? ['images.json'] : [])]) copyFileSync('public/' + f, `${out}/${f}`);
console.log('UI tayyor -> ui/dist');
