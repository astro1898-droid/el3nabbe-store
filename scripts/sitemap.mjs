// بيعمل sitemap.xml قبل كل build
import { writeFileSync } from 'node:fs';
import { PERFUMES, STORE } from '../src/data.js';
const paths = ['/', '/men', '/women', '/unisex', '/quiz', ...PERFUMES.map((p) => `/p/${p.slug}`)];
const today = new Date().toISOString().slice(0, 10);
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${STORE.siteUrl}${p}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`;
writeFileSync(new URL('../public/sitemap.xml', import.meta.url), xml);
console.log(`sitemap: ${paths.length} urls`);
