import { defineConfig } from 'astro/config';

// Halaman statis ke dist/. Berkas aplikasi (css, js, icons, sw.js) disalin tools/build.mjs sesudahnya.
export default defineConfig({
  site: 'https://studio-konten.pages.dev',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
});
