import { describe, expect, it } from 'vitest';
import { toNeighbourPatterns, toSharedScanNote, toSharedScans } from './sharedScans';

const document = 'NL-HaNA_1.04.02_1763_0092-0106';

// Lodewijk, 12 December 2026: a hit on a scan where one document ends and the next starts is in
// both results; the snippet says that its scan is also in the other document
describe(toNeighbourPatterns.name, () => {
  it('asks for the documents of the inventory that end on the first scan or start on the last', () => {
    expect(toNeighbourPatterns(document)).toEqual([
      'NL-HaNA_1.04.02_1763_*-0092', 'NL-HaNA_1.04.02_1763_0106-*', 'NL-HaNA_1.04.02_1763_*-0106', 'NL-HaNA_1.04.02_1763_0092-*',
    ]);
    // A document of one scan
    expect(toNeighbourPatterns('NL-HaNA_1.04.02_1763_0131-0131')).toEqual(['NL-HaNA_1.04.02_1763_*-0131', 'NL-HaNA_1.04.02_1763_0131-*']);
    expect(toNeighbourPatterns('not a document')).toEqual([]);
  });
});

describe(toSharedScans.name, () => {
  it('says of the first scan that it is also in the previous document, and of the last that it is in the next', () => {
    expect(toSharedScans(document, ['NL-HaNA_1.04.02_1763_0069-0092', document, 'NL-HaNA_1.04.02_1763_0106-0125']))
      .toEqual({ '0092': 'previous', '0106': 'next' });
  });

  it('has nothing for a document that shares no scan, and nothing for a scan in the middle of it', () => {
    expect(toSharedScans(document, [document])).toEqual({});
    expect(toSharedScans(document, ['NL-HaNA_1.04.02_1763_0107-0125', 'NL-HaNA_1.04.02_9999_0069-0092'])).toEqual({});
  });

  it('counts the other documents when a scan is in more than two', () => {
    const short = 'NL-HaNA_1.04.02_1763_0131-0131';
    expect(toSharedScans(short, ['NL-HaNA_1.04.02_1763_0128-0131', 'NL-HaNA_1.04.02_1763_0131-0140'])).toEqual({ '0131': 2 });
    // One other document of a scan: before or after it in the inventory
    expect(toSharedScans(short, ['NL-HaNA_1.04.02_1763_0128-0131'])).toEqual({ '0131': 'previous' });
    expect(toSharedScans('NL-HaNA_1.04.02_1763_0128-0131', [short])).toEqual({ '0131': 'next' });
  });
});

describe(toSharedScanNote.name, () => {
  it('says in a few words which other document a scan is in', () => {
    expect(toSharedScanNote('next')).toBe('also in the next document');
    expect(toSharedScanNote('previous')).toBe('also in the previous document');
    expect(toSharedScanNote(3)).toBe('also in 3 other documents');
    expect(toSharedScanNote(undefined)).toBeUndefined();
  });
});
