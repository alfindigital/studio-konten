// Data terstruktur untuk mesin pencari.
import { NAMA, SITUS, KATEGORI, BERANDA } from './halaman.mjs';

const tanya = (list) => ({
  '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: list.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
});

export const skemaBeranda = () => [
  {
    '@context': 'https://schema.org', '@type': 'WebApplication', name: NAMA, url: `${SITUS}/`, description: BERANDA.deskripsi,
    inLanguage: 'id', applicationCategory: KATEGORI, operatingSystem: 'Any', offers: { '@type': 'Offer', price: '0', priceCurrency: 'IDR' },
  },
  tanya(BERANDA.tanyaJawab),
];

export const skemaHalaman = (h) => [
  tanya(h.tanyaJawab),
  {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: NAMA, item: `${SITUS}/` },
      { '@type': 'ListItem', position: 2, name: h.h1, item: SITUS + h.jalur },
    ],
  },
];
