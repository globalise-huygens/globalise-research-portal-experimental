import { describe, expect, it } from 'vitest';
import { toSitemapIndex, toUrlset } from './sitemapXml.ts';

const origin = 'https://globalise.nl';

describe(toUrlset.name, () => {
  it('names each page by its full url, with its last change when known', () => {
    const xml = toUrlset([
      { path: '/content/about', lastmod: '2026-12-08' },
      { path: '/hdl:20.500.14722/inventory:1053/0004' },
    ], origin);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<url><loc>https://globalise.nl/content/about</loc><lastmod>2026-12-08</lastmod></url>');
    expect(xml).toContain('<url><loc>https://globalise.nl/hdl:20.500.14722/inventory:1053/0004</loc></url>');
  });

  it('encodes what a url and xml cannot hold', () => {
    const xml = toUrlset([{ path: '/hdl:20.500.14722/person:A B&C' }], origin);
    expect(xml).toContain('<loc>https://globalise.nl/hdl:20.500.14722/person:A%20B&amp;C</loc>');
  });
});

describe(toSitemapIndex.name, () => {
  it('names each sitemap file', () => {
    const xml = toSitemapIndex([{ path: '/sitemaps/scans-0001.xml.gz', lastmod: '2026-12-16' }], origin);
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<sitemap><loc>https://globalise.nl/sitemaps/scans-0001.xml.gz</loc><lastmod>2026-12-16</lastmod></sitemap>');
  });
});
