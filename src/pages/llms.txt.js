import { BERANDA, HALAMAN, NAMA, SITUS } from '../data/halaman.mjs';

export const GET = () => new Response(`# ${NAMA}

> ${BERANDA.deskripsi}

- [Buka aplikasinya](${SITUS}/)
${HALAMAN.map((h) => `- [${h.h1}](${SITUS}${h.jalur}): ${h.deskripsi}`).join('\n')}
`);
