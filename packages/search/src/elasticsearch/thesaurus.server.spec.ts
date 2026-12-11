import { describe, expect, it, vi } from 'vitest';
import type { Client } from '@elastic/elasticsearch';
import { documentsIndex } from '../fields/tabs';
import { findBelow, findPathsFrom, findTaggedWithBelow, getThesaurus, isTagged, toThesaurus } from './thesaurus.server';

// occupations > military > officer > captain, and military > soldier; a captain is also a rank
const thesaurus = toThesaurus([
  { id: 'occupations', label: 'occupations by activity group', ways: [] },
  { id: 'rank', label: 'rank', ways: [] },
  { id: 'military', label: 'military occupations', ways: [['occupations']] },
  { id: 'officer', label: 'officer', ways: [['occupations', 'military']] },
  { id: 'captain', label: 'captain', ways: [['occupations', 'military', 'officer'], ['rank']] },
  { id: 'soldier', label: 'soldier', ways: [['occupations', 'military']] },
  { id: 'drummer', label: 'drummer', ways: [['occupations', 'military']] },
], new Map([['captain', 12], ['soldier', 40]]));

describe(toThesaurus.name, () => {
  it('knows the label of a concept, the ways to it and what is right below it', () => {
    expect(thesaurus.labels.get('captain')).toBe('captain');
    expect(thesaurus.paths.get('captain')).toEqual([['occupations', 'military', 'officer'], ['rank']]);
    expect(thesaurus.paths.get('rank')).toEqual([[]]);
    expect([...thesaurus.children.get('military')!]).toEqual(['officer', 'soldier', 'drummer']);
    expect([...thesaurus.children.get('rank')!]).toEqual(['captain']);
  });
});

describe(findBelow.name, () => {
  it('has every concept below the given ones, at any depth, once', () => {
    expect([...findBelow(thesaurus, ['occupations'])].sort()).toEqual(['captain', 'drummer', 'military', 'officer', 'soldier']);
    expect([...findBelow(thesaurus, ['officer', 'rank'])]).toEqual(['captain']);
    expect([...findBelow(thesaurus, ['soldier', 'unknown'])]).toEqual([]);
  });
});

describe(findTaggedWithBelow.name, () => {
  it('keeps the given concepts, and of what is below them the concepts that a text is tagged with', () => {
    expect(findTaggedWithBelow(thesaurus, ['military'])).toEqual(['military', 'captain', 'soldier']);
    expect(findTaggedWithBelow(thesaurus, ['drummer'])).toEqual(['drummer']);
  });
});

describe(isTagged.name, () => {
  it('says whether a text is tagged with the concept or with one below it', () => {
    expect(isTagged(thesaurus, 'officer')).toBe(true);
    expect(isTagged(thesaurus, 'soldier')).toBe(true);
    expect(isTagged(thesaurus, 'drummer')).toBe(false);
  });
});

describe(findPathsFrom.name, () => {
  it('has all the ways to a concept without roots', () => {
    expect(findPathsFrom(thesaurus, 'captain')).toEqual([['occupations', 'military', 'officer'], ['rank']]);
    expect(findPathsFrom(thesaurus, 'unknown')).toEqual([]);
  });

  it('has the ways that start at a root, from the root on, and one empty way for a root itself', () => {
    expect(findPathsFrom(thesaurus, 'captain', ['rank'])).toEqual([['rank']]);
    expect(findPathsFrom(thesaurus, 'captain', ['military'])).toEqual([['military', 'officer']]);
    expect(findPathsFrom(thesaurus, 'military', ['military'])).toEqual([[]]);
    // Not below the root: no concept of a field with this root
    expect(findPathsFrom(thesaurus, 'soldier', ['rank'])).toEqual([]);
    // In the order of the roots
    expect(findPathsFrom(thesaurus, 'captain', ['rank', 'occupations'])).toEqual([['rank'], ['occupations', 'military', 'officer']]);
    expect(findPathsFrom(thesaurus, 'captain', ['occupations', 'rank'])).toEqual([['occupations', 'military', 'officer'], ['rank']]);
  });
});

describe(getThesaurus.name, () => {
  const concepts = [{ _id: 'thesaurus:a', _source: { label: 'ship' }, sort: ['a'] }];

  // Before the one that is read whole, which is kept for an hour
  it('fails for a thesaurus that it could not read whole, and keeps nothing of it', async () => {
    // One concept of two came: a search for a group would not name the other
    const inPart = { search: vi.fn(() => Promise.resolve({ hits: { total: { value: 2 }, hits: concepts } })), msearch: vi.fn() } as unknown as Client;
    await expect(getThesaurus(inPart)).rejects.toThrow('The thesaurus was read in part: 1 of 2 concepts');

    // A part of the index did not answer
    const failed = { hits: { total: { value: 1 }, hits: concepts }, _shards: { failed: 1, failures: [{ reason: { reason: 'node left' } }] } };
    await expect(getThesaurus({ search: vi.fn(() => Promise.resolve(failed)), msearch: vi.fn() } as unknown as Client))
      .rejects.toThrow('A part of the index failed: node left');
  });

  it('reads the concepts with the ways to them, and counts the documents that are tagged with each', async () => {
    const search = vi.fn(() => Promise.resolve({
      hits: {
        total: { value: 2 },
        hits: [
          { _id: 'thesaurus:a', _source: { label: 'ship' } },
          { _id: 'thesaurus:b', _source: { label: 'yacht', conceptPath: ['thesaurus:a|thesaurus:b'] } },
        ],
      },
    }));
    const msearch = vi.fn(() => Promise.resolve({ responses: [{ hits: { total: { value: 0 } } }, { hits: { total: { value: 7 } } }] }));
    const elastic = { search, msearch } as unknown as Client;

    const read = await getThesaurus(elastic);

    expect(read.paths.get('b')).toEqual([['a']]);
    expect([...read.children.get('a')!]).toEqual(['b']);
    expect([...read.tagged]).toEqual([['b', 7]]);
    expect(msearch.mock.calls[0]).toEqual([{
      searches: [
        { index: documentsIndex }, { size: 0, track_total_hits: true, query: { term: { annotatedText: 'thesaurus:a' } } },
        { index: documentsIndex }, { size: 0, track_total_hits: true, query: { term: { annotatedText: 'thesaurus:b' } } },
      ],
    }]);
    // In an order in which every concept has a place of its own, so that a page ends between two
    expect(search.mock.calls[0]).toMatchObject([{ sort: ['id'], track_total_hits: true }]);
    // Kept: the next one who asks gets the same
    expect(await getThesaurus(elastic)).toBe(read);
    expect(search).toHaveBeenCalledTimes(1);
  });
});
