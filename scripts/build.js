// Copies only the browser files into dist/, which is what gets published.
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/src', { recursive: true });
for (const path of ['index.html', 'src/engine.js', 'src/content', 'src/ui']) cpSync(path, `dist/${path}`, { recursive: true });

// Pages serves the client separately. Wrangler development uses the same origin.
if (process.env.WORKER_URL) {
  const worker = new URL(process.env.WORKER_URL);
  if (!['http:', 'https:'].includes(worker.protocol)) throw new Error('Expected an HTTP(S) Worker URL');
  const html = readFileSync('dist/index.html', 'utf8');
  writeFileSync('dist/index.html', html.replace('name="worker" content=""', `name="worker" content="${worker.origin}"`));
}
