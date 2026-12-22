import { SITUS } from '../data/halaman.mjs';

export const GET = () => new Response(`User-agent: *\nAllow: /\n\nSitemap: ${SITUS}/sitemap.xml\n`);
