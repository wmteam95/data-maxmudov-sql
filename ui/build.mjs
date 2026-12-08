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

copyFileSync('src/index.html', `${out}/index.html`);
copyFileSync('src/app.css', `${out}/app.css`);
copyFileSync('public/course-snapshot.json', `${out}/course-snapshot.json`);
console.log('UI tayyor -> ui/dist');
