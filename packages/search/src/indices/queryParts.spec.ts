import { describe, expect, it } from 'vitest';
import { anyTerm, noMatch } from './queryParts';

describe(anyTerm.name, () => {
  const concepts = (count: number) => Array.from({ length: count }, (_, at) => `thesaurus:${String(at).padStart(36, '0')}`);

  it('is one terms query for a group of concepts that the highlighter takes', () => {
    expect(anyTerm('annotatedText', ['thesaurus:a', 'thesaurus:b'])).toEqual({ terms: { annotatedText: ['thesaurus:a', 'thesaurus:b'] } });
    expect(anyTerm('annotatedText', [])).toEqual(noMatch);
  });

  it('divides the largest groups over queries of at most 30,000 bytes each, with every value once and in its order', () => {
    // The concepts below *commodities*: some 4,000, each 46 bytes and one between two
    const values = concepts(4000);
    const query = anyTerm('annotatedText', values) as { bool: { should: { terms: { annotatedText: string[] } }[]; minimum_should_match: number } };
    const parts = query.bool.should.map(({ terms }) => terms.annotatedText);

    expect(query.bool.minimum_should_match).toBe(1);
    expect(parts.flat()).toEqual(values);
    expect(parts.length).toBe(7);
    for (const part of parts) {
      expect(part.join(' ').length).toBeLessThanOrEqual(30_000);
    }
  });
});
