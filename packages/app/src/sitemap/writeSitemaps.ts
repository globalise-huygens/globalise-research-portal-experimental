import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { maxUrlsPerSitemap, toSitemapIndex, toUrlset, type SitemapUrl } from './sitemapXml.ts';

// Where the files are served: the index at `/sitemap.xml`, the parts in `/sitemaps/`
export const indexFile = 'sitemap.xml';
export const partsDir = 'sitemaps';

/** The name of the n-th file of a part, counted from 1: `scans-0001.xml.gz` */
export function toPartFile(part: string, number: number): string {
  return `${part}-${String(number).padStart(4, '0')}.xml.gz`;
}

const partFilePattern = /^(?<part>[a-z]+)-(?<number>\d{4})\.xml\.gz$/u;

/**
 * Writes the files of a part, as many urls in each as a sitemap may have, and removes the files
 * that the part had before and does not have now. Gives the number of urls.
 */
export async function writePart(
  outputDir: string,
  part: string,
  urls: AsyncIterable<SitemapUrl> | Iterable<SitemapUrl>,
  origin: string,
): Promise<number> {
  const dir = join(outputDir, partsDir);
  await mkdir(dir, { recursive: true });
  let files = 0;
  let count = 0;
  let chunk: SitemapUrl[] = [];
  const flush = async () => {
    files += 1;
    count += chunk.length;
    await writeFile(join(dir, toPartFile(part, files)), gzipSync(toUrlset(chunk, origin)));
    chunk = [];
  };
  for await (const url of urls) {
    chunk.push(url);
    if (chunk.length === maxUrlsPerSitemap) {
      await flush();
    }
  }
  if (chunk.length > 0) {
    await flush();
  }
  const stale = (await listPartFiles(dir)).filter((file) => file.part === part && file.number > files);
  await Promise.all(stale.map(({ name }) => rm(join(dir, name))));
  return count;
}

/**
 * Writes the sitemap index with every part file in the folder, so that a part that is written
 * again leaves the others as they were. A file's last change is the day it was written.
 */
export async function writeIndex(outputDir: string, origin: string): Promise<number> {
  const dir = join(outputDir, partsDir);
  const files = await listPartFiles(dir);
  const sitemaps = await Promise.all(files.map(async ({ name }) => ({
    path: `/${partsDir}/${name}`,
    lastmod: (await stat(join(dir, name))).mtime.toISOString().slice(0, 10),
  })));
  await writeFile(join(outputDir, indexFile), toSitemapIndex(sitemaps, origin));
  return sitemaps.length;
}

type PartFile = { name: string; part: string; number: number };

async function listPartFiles(dir: string): Promise<PartFile[]> {
  const names = await readdir(dir).catch(() => []);
  return names.sort().flatMap((name) => {
    const groups = partFilePattern.exec(name)?.groups;
    return groups ? [{ name, part: groups.part, number: Number(groups.number) }] : [];
  });
}
