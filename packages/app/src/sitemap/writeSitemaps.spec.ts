import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { maxUrlsPerSitemap, type SitemapUrl } from './sitemapXml.ts';
import { toPartFile, writeIndex, writePart } from './writeSitemaps.ts';

const origin = 'https://globalise.nl';

function toUrls(count: number): SitemapUrl[] {
  return Array.from({ length: count }, (_, i) => ({ path: `/page/${i}` }));
}

describe(writePart.name, () => {
  let outputDir: string;

  beforeEach(() => {
    outputDir = mkdtempSync(join(tmpdir(), 'sitemap-'));
  });

  it('writes as many gzipped files as a part needs', async () => {
    const count = await writePart(outputDir, 'scans', toUrls(maxUrlsPerSitemap + 1), origin);
    expect(count).toBe(maxUrlsPerSitemap + 1);
    expect(readdirSync(join(outputDir, 'sitemaps'))).toEqual(['scans-0001.xml.gz', 'scans-0002.xml.gz']);
    const second = gunzipSync(readFileSync(join(outputDir, 'sitemaps', 'scans-0002.xml.gz'))).toString();
    expect(second).toContain(`<loc>https://globalise.nl/page/${maxUrlsPerSitemap}</loc>`);
  });

  it('removes the files that a part no longer needs, and leaves other parts', async () => {
    await writePart(outputDir, 'scans', toUrls(maxUrlsPerSitemap + 1), origin);
    await writePart(outputDir, 'ships', toUrls(1), origin);
    await writePart(outputDir, 'scans', toUrls(1), origin);
    expect(readdirSync(join(outputDir, 'sitemaps')).sort()).toEqual(['scans-0001.xml.gz', 'ships-0001.xml.gz']);
  });
});

describe(writeIndex.name, () => {
  it('names every part file in the folder', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'sitemap-'));
    await writePart(outputDir, 'ships', toUrls(1), origin);
    await writePart(outputDir, 'pages', toUrls(1), origin);
    expect(await writeIndex(outputDir, origin)).toBe(2);
    const index = readFileSync(join(outputDir, 'sitemap.xml'), 'utf8');
    expect(index).toContain(`<loc>https://globalise.nl/sitemaps/${toPartFile('pages', 1)}</loc>`);
    expect(index).toContain(`<loc>https://globalise.nl/sitemaps/${toPartFile('ships', 1)}</loc>`);
  });
});
