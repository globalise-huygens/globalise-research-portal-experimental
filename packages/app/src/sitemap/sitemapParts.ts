import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import {
  createManifestId,
  createObjectCardPath,
  createViewerPath,
  parseCanvasId,
  parseDocumentName,
} from '@globalise/common/uri';
import type { ContentIndex } from '@globalise/content';
import { toContentHref } from '@globalise/router';
import { documentsIndex, recordsTabs, tabDefinitions, type RecordsTab } from '@globalise/search/tabs';
import { listDistinct, listValues } from './searchIndex.ts';
import type { SitemapUrl } from './sitemapXml.ts';

/**
 * A part of the sitemap: the pages of one kind, in sitemap files of their own, named after the
 * part (`scans-0001.xml.gz`). The names follow the page titles: "Scan 0004 · Inventory 1053",
 * "masonry brick · Thesaurus".
 */
export type SitemapPart = {
  name: string;
  list: (options: PartOptions) => AsyncIterable<SitemapUrl>;
};

export type PartOptions = {
  // The folder with the built content (`pnpm content:build`), as GLOBALISE_CONTENT
  contentDir: string;
};

// The pages of the app that are not content and not a record: the ones in the menu and the footer
const appPaths = ['/', '/search', '/catalog', '/thesaurus', '/map', '/content', '/content/blog'];
// The content page that the home page of the portal shows, at `/`
const homePage = 'pages/home.md';
// As many manifests as are read at once
const manifestsAtOnce = 8;
// How long to wait before each new try of a manifest that could not be read: the network at
// times drops several requests in a row (16 December 2026: 24 manifests in three batches)
const manifestRetryWaits = [5_000, 30_000];

async function* listPages({ contentDir }: PartOptions): AsyncGenerator<SitemapUrl> {
  for (const path of appPaths) {
    yield { path };
  }
  const index = JSON.parse(await readFile(join(contentDir, 'index.json'), 'utf8')) as ContentIndex;
  for (const page of index) {
    // Every content page, whatever its status: drafts and planned pages are online too
    if (page.path !== homePage) {
      yield { path: toContentHref(page.slug), lastmod: page.dateUpdated };
    }
  }
}

// The inventories with documents, in the order of the archive: by number, then by letter
async function listInventories(): Promise<string[]> {
  const field = tabDefinitions.documents.archiveOrder?.number ?? 'inventoryNumber';
  const inventories = await listDistinct(documentsIndex, field);
  return inventories.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

async function* listInventoryPages(): AsyncGenerator<SitemapUrl> {
  for (const inventory of await listInventories()) {
    yield { path: createViewerPath({ inventory }) };
  }
}

// A document is in the sitemap by its viewer (`inventory:1053/0003-0067`): where a user wants to
// go, and where the search links a document to. Its scans are in the part `scans`
async function* listDocuments(): AsyncGenerator<SitemapUrl> {
  for await (const name of listValues(documentsIndex, 'name')) {
    const range = parseDocumentName(name);
    if (range) {
      yield { path: createViewerPath(range) };
    }
  }
}

// Every scan of every inventory, as its manifest has them: the documents leave out covers and blank scans
async function* listScans(): AsyncGenerator<SitemapUrl> {
  const inventories = await listInventories();
  for (let start = 0; start < inventories.length; start += manifestsAtOnce) {
    const batch = inventories.slice(start, start + manifestsAtOnce);
    for (const paths of await Promise.all(batch.map(listScansOfInventory))) {
      yield* paths.map((path) => ({ path }));
    }
  }
}

type Manifest = { items?: { id: string }[] };

async function listScansOfInventory(inventory: string): Promise<string[]> {
  try {
    const { items = [] } = await readManifest(inventory);
    return items.flatMap(({ id }) => {
      const page = parseCanvasId(id);
      return page ? [createViewerPath(page)] : [];
    });
  } catch (error) {
    // One manifest that cannot be read, also after its tries, does not stop the others
    console.warn(`The scans of inventory ${inventory} are left out:`, error instanceof Error ? error.message : error);
    return [];
  }
}

async function readManifest(inventory: string, retryWaits = manifestRetryWaits): Promise<Manifest> {
  try {
    const response = await fetch(createManifestId({ inventory }), { headers: { accept: 'application/json' } });
    if (!response.ok) {
      throw new Error(`its manifest could not be read: ${response.status}`);
    }
    return await response.json() as Manifest;
  } catch (error) {
    const [next, ...later] = retryWaits;
    if (next === undefined) {
      throw error;
    }
    await wait(next);
    return readManifest(inventory, later);
  }
}

function recordsPart(tab: RecordsTab): SitemapPart {
  return {
    // The title of a concept says "Thesaurus"
    name: tab === 'concepts' ? 'thesaurus' : tab,
    list: async function* () {
      for await (const id of listValues(tabDefinitions[tab].index, 'id')) {
        const path = createObjectCardPath(id);
        if (path) {
          yield { path };
        }
      }
    },
  };
}

/** The parts of the sitemap, in the order of the sitemap index */
export const sitemapParts: SitemapPart[] = [
  { name: 'pages', list: listPages },
  { name: 'inventories', list: listInventoryPages },
  { name: 'documents', list: listDocuments },
  { name: 'scans', list: listScans },
  ...recordsTabs.map(recordsPart),
];
