// npm run build: halaman Astro ke dist/, salin berkas aplikasi, lalu periksa hasilnya.
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { build } from 'astro';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
await build({ root, logLevel: 'warn' });
for (const f of ['css', 'js', 'icons', 'manifest.webmanifest', 'sw.js', '_headers']) cpSync(join(root, f), join(dist, f), { recursive: true });
await import('./check-dist.mjs');
