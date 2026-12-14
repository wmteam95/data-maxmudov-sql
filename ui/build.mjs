// UI ni yig'ish: src -> dist (WebView2 ichida ochiladi)
import { build } from 'esbuild';
import { mkdirSync, copyFileSync, rmSync } from 'node:fs';

const out = 'dist';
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
const proto = process.env.PROTOTYPE === '1';

copyFileSync('src/index.html', `${out}/index.html`);
copyFileSync('src/app.css', `${out}/app.css`);
for (const f of ['course-snapshot.json', 'site-snapshot.json', 'apps-snapshot.json', ...(proto ? ['images.json'] : [])]) copyFileSync('public/' + f, `${out}/${f}`);
console.log('UI tayyor -> ui/dist');
