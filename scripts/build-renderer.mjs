import * as fs from 'node:fs';
import * as path from 'node:path';
import esbuild from 'esbuild';

const rootDir = path.resolve(import.meta.dirname, '..');
const outDir = path.join(rootDir, 'dist');
const assetsDir = path.join(outDir, 'assets');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(assetsDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(rootDir, 'src', 'main.tsx')],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'esm',
  target: ['chrome130'],
  outdir: assetsDir,
  entryNames: 'index',
  assetNames: '[name]-[hash]',
  jsx: 'automatic',
  define: {
    'process.env.NODE_ENV': '"production"'
  }
});

const rawHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
const builtHtml = rawHtml
  .replace(
    '<script type="module" src="/src/main.tsx"></script>',
    '<link rel="stylesheet" href="./assets/index.css" />\n    <script type="module" src="./assets/index.js"></script>'
  );

fs.writeFileSync(path.join(outDir, 'index.html'), builtHtml, 'utf-8');
console.log('Renderer built to dist/ via esbuild');
