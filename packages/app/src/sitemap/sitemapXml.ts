/** A page of the portal in a sitemap: its path, and the day it last changed when that is known */
export type SitemapUrl = { path: string; lastmod?: string };

// The most urls that a sitemap file may have (https://www.sitemaps.org/protocol.html)
export const maxUrlsPerSitemap = 50_000;

/** A sitemap with the pages of a part: the `<urlset>` of one file */
export function toUrlset(urls: SitemapUrl[], origin: string): string {
  return toXml('urlset', 'url', urls, origin);
}

/** The sitemap index: the `<sitemapindex>` that names every sitemap file */
export function toSitemapIndex(sitemaps: SitemapUrl[], origin: string): string {
  return toXml('sitemapindex', 'sitemap', sitemaps, origin);
}

function toXml(root: string, entry: string, urls: SitemapUrl[], origin: string): string {
  const entries = urls.map(({ path, lastmod }) => {
    const loc = `<loc>${escapeXml(new URL(path, origin).href)}</loc>`;
    return `<${entry}>${loc}${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</${entry}>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...entries,
    `</${root}>`,
    '',
  ].join('\n');
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&apos;');
}
