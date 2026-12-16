/*
 * Writes the sitemap of the portal (ARCHITECTURE.md, "The sitemap"): `sitemap.xml`, the index, and the
 * gzipped sitemap files of its parts in `sitemaps/`. Run it from the root of the repository:
 *   pnpm sitemap:build <output folder> [part ...] [--origin https://globalise.nl]
 * Without parts it writes all of them; with parts only those, and the index again. The content
 * pages come from the built content (`pnpm content:build`, GLOBALISE_CONTENT); the documents, scans
 * and records from the search index and the manifests.
 */
import { parseArgs } from 'node:util';
import { sitemapParts } from './sitemapParts.ts';
import { writeIndex, writePart } from './writeSitemaps.ts';

const { positionals: [outputDir, ...partNames], values: { origin } } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: { origin: { type: 'string', default: 'https://globalise.nl' } },
});

const names = sitemapParts.map(({ name }) => name);
const unknown = partNames.filter((name) => !names.includes(name));
if (!outputDir || unknown.length > 0) {
  console.error(unknown.length > 0 ? `Unknown parts: ${unknown.join(', ')}` : 'Give the output folder');
  console.error(`Usage: pnpm sitemap:build <output folder> [${names.join('|')} ...] [--origin <url>]`);
  process.exit(1);
}

const contentDir = process.env.GLOBALISE_CONTENT;
if (!contentDir) {
  throw new Error('GLOBALISE_CONTENT is not set: the folder of the built content');
}

const parts = partNames.length > 0
  ? sitemapParts.filter(({ name }) => partNames.includes(name))
  : sitemapParts;

for (const { name, list } of parts) {
  const started = Date.now();
  const count = await writePart(outputDir, name, list({ contentDir }), origin);
  console.log(`${name}: ${count.toLocaleString('en')} urls (${Math.round((Date.now() - started) / 1000)} s)`);
}
const files = await writeIndex(outputDir, origin);
console.log(`Written to ${outputDir}: sitemap.xml with ${files} sitemap files`);
