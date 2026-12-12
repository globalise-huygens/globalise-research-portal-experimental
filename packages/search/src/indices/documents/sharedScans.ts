import { parseDocumentName } from '@globalise/common/uri';

/**
 * Which other documents a scan of a document is also in: the next one, the previous one, or how
 * many when there are more. A scan can have the end of one document and the start of the next,
 * and the index has all of the text of that scan in both: a hit on it is in both results.
 */
export type SharedScan = 'next' | 'previous' | number;

/** The scans of a document that are also in another document, by their page ("0092") */
export type SharedScans = Record<string, SharedScan>;

/**
 * The names that a document that shares a scan with this one can have, as patterns for the names
 * of the documents of its inventory: one that ends on its first scan, or starts on its last.
 * Documents follow each other, so only the first and the last scan of a document can be shared.
 */
export function toNeighbourPatterns(document: string): string[] {
  const range = parseDocumentName(document);
  if (!range) {
    return [];
  }
  const { page, endPage } = range;
  // The name up to its scans: "NL-HaNA_1.04.02_1763_"
  const ofInventory = document.slice(0, document.lastIndexOf('_') + 1);
  return [...new Set([`${ofInventory}*-${page}`, `${ofInventory}${endPage}-*`, `${ofInventory}*-${endPage}`, `${ofInventory}${page}-*`])];
}

/**
 * The scans that a document shares, given the documents of its inventory that the patterns
 * found. Another document is the next one when it comes after this one in the inventory.
 */
export function toSharedScans(document: string, others: readonly string[]): SharedScans {
  const own = parseDocumentName(document);
  if (!own) {
    return {};
  }
  const shared: SharedScans = {};
  for (const scan of new Set([own.page, own.endPage])) {
    const sharing = others
      .filter((other) => other !== document)
      .flatMap((other) => parseDocumentName(other) ?? [])
      .filter((other) => other.inventory === own.inventory && (other.page === scan || other.endPage === scan));
    if (sharing.length === 1) {
      const [other] = sharing;
      const isAfter = other.page > own.page || (other.page === own.page && other.endPage > own.endPage);
      shared[scan] = isAfter ? 'next' : 'previous';
    } else if (sharing.length > 1) {
      shared[scan] = sharing.length;
    }
  }
  return shared;
}

/** What a snippet says behind its scan, when that scan is also in another document */
export function toSharedScanNote(shared: SharedScan | undefined): string | undefined {
  switch (shared) {
    case undefined:
      return undefined;
    case 'next':
      return 'also in the next document';
    case 'previous':
      return 'also in the previous document';
    default:
      return `also in ${shared} other documents`;
  }
}
