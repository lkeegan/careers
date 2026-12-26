// Builds what gets published into dist/: the page, its scripts and styles, and public/.
import { build } from 'esbuild';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });

// Browsers may keep scripts and styles for hours but refresh index.html sooner.
// Naming each file after its contents stops a new page from using old ones.
const { metafile } = await build({
  entryPoints: ['src/ui/app.ts', 'src/ui/style.css'],
  entryNames: '[name]-[hash]', outdir: 'dist/assets',
  bundle: true, format: 'esm', minify: true, sourcemap: true, metafile: true,
});
// These keep fixed addresses, because installed apps and browsers look for them there.
await build({ entryPoints: ['src/sw/sw.ts'], outdir: 'dist', bundle: true, format: 'iife' });
cpSync('public', 'dist', { recursive: true });

let html = readFileSync('index.html', 'utf8');
for (const [file, { entryPoint }] of Object.entries(metafile.outputs)) {
  if (entryPoint) html = html.replace(`="${entryPoint}"`, `="${file.replace('dist/', '')}"`);
}

// Pages serves the client separately. Wrangler development uses the same origin.
if (process.env.WORKER_URL) {
  const worker = new URL(process.env.WORKER_URL);
  if (!['http:', 'https:'].includes(worker.protocol)) throw new Error('Expected an HTTP(S) Worker URL');
  html = html.replace('name="worker" content=""', `name="worker" content="${worker.origin}"`);
}
writeFileSync('dist/index.html', html);
