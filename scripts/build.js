// Copies only the browser files into dist/, which is what gets published.
import { createHash } from 'node:crypto';
import { cpSync, globSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });

// Browsers may keep scripts and styles for hours but refresh index.html sooner.
// A folder named after its contents stops a new page from using old files.
const files = globSync(['src/engine.js', 'src/content/*', 'src/ui/*']).sort();
const hash = createHash('sha256');
for (const file of files) hash.update(`${file}\0`).update(readFileSync(file)).update('\0');
const assets = `assets-${hash.digest('hex').slice(0, 12)}`;
for (const file of files) cpSync(file, file.replace('src', `dist/${assets}`));
// These keep fixed addresses, because installed apps and browsers look for them there.
cpSync('public', 'dist', { recursive: true });
let html = readFileSync('index.html', 'utf8').replaceAll('="src/', `="${assets}/`);

// Pages serves the client separately. Wrangler development uses the same origin.
if (process.env.WORKER_URL) {
  const worker = new URL(process.env.WORKER_URL);
  if (!['http:', 'https:'].includes(worker.protocol)) throw new Error('Expected an HTTP(S) Worker URL');
  html = html.replace('name="worker" content=""', `name="worker" content="${worker.origin}"`);
}
writeFileSync('dist/index.html', html);
