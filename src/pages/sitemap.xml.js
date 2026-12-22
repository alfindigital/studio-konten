import { HALAMAN, SITUS } from '../data/halaman.mjs';

export const GET = () => new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', ...HALAMAN.map((h) => h.jalur)].map((j) => `  <url><loc>${SITUS}${j}</loc></url>`).join('\n')}
</urlset>
`);
