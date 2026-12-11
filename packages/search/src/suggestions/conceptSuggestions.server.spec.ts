import { describe, expect, it, vi } from 'vitest';
import type { Client } from '@elastic/elasticsearch';
import { toThesaurus } from '../elasticsearch/thesaurus.server';
import { findConcepts, getConceptHierarchy, toGroupId, type ConceptField } from './conceptSuggestions.server';
import type { FoundSuggestion } from './suggestionTypes';

// A small thesaurus: two tops with occupations, and one with commodities. A chief merchant is an
// occupation and a rank. No text is tagged with "binna", and none with a commodity but pepper
const concepts: Record<string, { label: string; title: string[]; ways: string[][] }> = {
  top: { label: 'occupations', title: ['beroepen', 'occupations'], ways: [] },
  trade: { label: 'commerce', title: ['commerce', 'handel'], ways: [['top']] },
  merchant: { label: 'merchant', title: ['koopman', 'merchant'], ways: [['top', 'trade']] },
  chief: { label: 'chief merchant', title: ['chief merchant', 'opper koopman'], ways: [['top', 'trade', 'merchant'], ['rank']] },
  binna: { label: 'binna', title: ['binna', 'koopbinna'], ways: [['top', 'trade']] },
  rank: { label: 'rank', title: ['rang', 'rank'], ways: [] },
  goods: { label: 'commodities', title: ['commodities'], ways: [] },
  spices: { label: 'spices', title: ['specerijen', 'spices'], ways: [['goods']] },
  pepper: { label: 'pepper', title: ['peper', 'pepper'], ways: [['goods', 'spices']] },
  cloth: { label: 'cloth', title: ['cloth', 'laken'], ways: [['goods']] },
};
const tagged = new Map([['merchant', 250], ['chief', 40], ['pepper', 80]]);
// What a search for a concept finds: the documents with it or with a concept below it
const documentCounts: Record<string, number> = { top: 280, trade: 280, merchant: 280, chief: 40, rank: 40, goods: 80, spices: 80, pepper: 80 };
const personCounts: Record<string, number> = { top: 90, trade: 50, merchant: 30, chief: 4, rank: 70 };
const dutchLabels = new Map([['merchant', 'koopman'], ['trade', 'handel']]);

vi.mock('../elasticsearch/thesaurus.server', async (original) => ({
  ...await original<typeof import('../elasticsearch/thesaurus.server')>(),
  getThesaurus: () => Promise.resolve(toThesaurus(Object.entries(concepts).map(([id, { label, ways }]) => ({ id, label, ways })), tagged)),
}));
// The counts and the Dutch labels have their own tests; here they come from the lists above. Any
// mention of a kind (`commodity:*`) is counted as 1,000 documents
vi.mock('./countDocuments.server', () => ({
  default: (_elastic: Client, sources: string[]) => Promise.resolve(sources.map((source) =>
    (source.endsWith(':*') ? 1000 : documentCounts[decodeURIComponent(source.split('|')[1]).replace('thesaurus:', '')] ?? 0))),
}));
vi.mock('./dutchLabels.server', () => ({ findDutchLabels: () => Promise.resolve(dutchLabels) }));

type Named = { prefix: { title: { value: string } } };
type Search = { query: Named | { bool: { must: [Named]; filter: [{ terms: { 'conceptPath.tree': string[] } }] } } };
type PersonCount = { query: { bool: { should: { match_phrase: Record<string, string> }[] } } };

// An Elasticsearch with the labels of the thesaurus above, and the persons of its occupations
function fakeElastic() {
  const isBelow = (id: string, roots: string[]) => roots.includes(id) || concepts[id].ways.some((way) => way.some((level) => roots.includes(level)));
  const search = vi.fn(({ query }: Search) => {
    const named = 'bool' in query ? query.bool.must[0] : query;
    const roots = 'bool' in query ? query.bool.filter[0].terms['conceptPath.tree'].map((id) => id.replace('thesaurus:', '')) : undefined;
    const ids = Object.keys(concepts)
      .filter((id) => concepts[id].title.some((name) => name.split(' ').some((word) => word.startsWith(named.prefix.title.value))))
      .filter((id) => !roots || isBelow(id, roots));
    return Promise.resolve({ hits: { hits: ids.map((id) => ({ _id: `thesaurus:${id}`, _source: { title: concepts[id].title } })) } });
  });
  // The persons are counted by the concept as their ways name it
  const msearch = vi.fn(({ searches }: { searches: (object | PersonCount)[] }) => Promise.resolve({
    responses: searches.filter((_, position) => position % 2 === 1).map((body) => {
      const [[field, id]] = Object.entries((body as PersonCount).query.bool.should[0].match_phrase);
      return { hits: { total: { value: field === 'personOccupation' ? personCounts[id.replace('thesaurus:', '')] ?? 0 : 0 } } };
    }),
  }));
  return { search, msearch } as unknown as Client;
}

const profession: ConceptField = { name: 'profession', heading: 'Occupations', roots: ['top', 'rank'], persons: ['personOccupation.tree'], inText: true };
const commodity: ConceptField = { name: 'commodity', heading: 'Commodities', roots: ['goods'], inText: true };
const concept: ConceptField = { name: 'concept', heading: 'Concepts', inText: true, groups: [profession, commodity] };

const pathsOf = ({ paths = [] }: FoundSuggestion) => paths.map((path) => path.map(({ label }) => label).join(' › '));
const labelsOf = (suggestions: FoundSuggestion[]) => suggestions.map(({ label }) => label);

describe(findConcepts.name, () => {
  it('finds the concepts with a label that fits, the best fit first, with their counts and labels', async () => {
    const found = await findConcepts(fakeElastic(), profession, 'koopman', { size: 10, keepUnused: false });

    expect(labelsOf(found)).toEqual(['merchant', 'chief merchant']);
    expect(found[0]).toMatchObject({
      field: 'profession', id: 'thesaurus:merchant', also: 'koopman', documents: 280, persons: 30, hasNarrower: true,
    });
  });

  it('shows where a concept sits, with every way to a concept that is on more than one', async () => {
    const [merchant, chief] = await findConcepts(fakeElastic(), profession, 'koopman', { size: 10, keepUnused: false });

    expect(pathsOf(merchant)).toEqual(['occupations › commerce']);
    expect(pathsOf(chief)).toEqual(['occupations › commerce › merchant', 'rank']);
    expect(chief.hasNarrower).toBe(false);
  });

  it('finds the concepts of its field only: those at or below its roots', async () => {
    expect(labelsOf(await findConcepts(fakeElastic(), commodity, 'pe', { size: 10, keepUnused: false }))).toEqual(['pepper']);
    expect(await findConcepts(fakeElastic(), commodity, 'koopman', { size: 10, keepUnused: false })).toEqual([]);
    // All of the thesaurus has no roots
    expect(labelsOf(await findConcepts(fakeElastic(), concept, 'koopman', { size: 10, keepUnused: false }))).toEqual(['merchant', 'chief merchant']);
  });

  it('leaves out a concept that nothing has, or marks it when asked to keep it', async () => {
    const used = await findConcepts(fakeElastic(), profession, 'koop', { size: 10, keepUnused: false });
    const all = await findConcepts(fakeElastic(), profession, 'koop', { size: 10, keepUnused: true });

    expect(labelsOf(used)).not.toContain('binna');
    expect(all[all.length - 1]).toMatchObject({ label: 'binna', documents: 0, thesaurusOnly: true });
  });

  it('shows the label that matched when neither the English nor the Dutch one shows the text', async () => {
    const [chief] = await findConcepts(fakeElastic(), profession, 'opper', { size: 10, keepUnused: false });

    expect(chief).toMatchObject({ label: 'chief merchant', also: 'opper koopman' });
  });

  it('starts at the roots of a field without a text, and at what is below the root of a field with one', async () => {
    const occupations = await findConcepts(fakeElastic(), profession, '', { size: 10, keepUnused: false });
    const commodities = await findConcepts(fakeElastic(), commodity, '', { size: 10, keepUnused: false });

    expect(occupations.map(({ label, hasNarrower }) => [label, hasNarrower])).toEqual([['occupations', true], ['rank', true]]);
    // Cloth is in no text
    expect(commodities.map(({ label, hasNarrower }) => [label, hasNarrower])).toEqual([['spices', true]]);
  });

  it('starts all of the thesaurus at the kinds of concepts, each every mention of its kind', async () => {
    const kinds = await findConcepts(fakeElastic(), concept, '', { size: 10, keepUnused: false });

    expect(kinds).toEqual([
      { field: 'profession', id: 'group:profession', label: 'Occupations', value: '*', documents: 1000, paths: [], hasNarrower: true },
      { field: 'commodity', id: 'group:commodity', label: 'Commodities', value: '*', documents: 1000, paths: [], hasNarrower: true },
    ]);
  });
});

describe(getConceptHierarchy.name, () => {
  it('gives the concepts above a concept, from the top down, each with what is above it', async () => {
    const { of, broader } = (await getConceptHierarchy(fakeElastic(), profession, 'thesaurus:merchant'))!;

    expect(of).toMatchObject({ label: 'merchant', also: 'koopman', documents: 280, hasNarrower: true });
    expect(broader.map((above) => [above.label, pathsOf(above), above.documents])).toEqual([
      ['occupations', [], 280],
      ['commerce', ['occupations'], 280],
    ]);
    expect(broader.every(({ hasNarrower }) => hasNarrower)).toBe(true);
  });

  it('gives the concepts right below it that a text is tagged with, with the way to them', async () => {
    const { narrower } = (await getConceptHierarchy(fakeElastic(), profession, 'thesaurus:trade'))!;

    // Not binna, which no text has
    expect(narrower.map((below) => [below.label, pathsOf(below), below.hasNarrower])).toEqual([
      ['merchant', ['occupations › commerce'], true],
    ]);
  });

  it('gives every concept above a concept that is on more than one way', async () => {
    const { broader, narrower } = (await getConceptHierarchy(fakeElastic(), profession, 'thesaurus:chief'))!;

    expect(labelsOf(broader)).toEqual(['occupations', 'commerce', 'merchant', 'rank']);
    expect(narrower).toEqual([]);
  });

  it('gives the top of a kind of concepts for the kind itself, of its own field or of all of the thesaurus', async () => {
    const ofConcepts = (await getConceptHierarchy(fakeElastic(), concept, toGroupId('commodity')))!;
    const ofCommodities = (await getConceptHierarchy(fakeElastic(), commodity, toGroupId('commodity')))!;

    expect(ofConcepts.of).toMatchObject({ field: 'commodity', label: 'Commodities', value: '*', documents: 1000 });
    expect(ofConcepts.narrower.map(({ field, label }) => [field, label])).toEqual([['commodity', 'spices']]);
    expect(ofCommodities).toEqual(ofConcepts);
    expect(await getConceptHierarchy(fakeElastic(), commodity, toGroupId('profession'))).toBeUndefined();
  });

  it('shows a concept without a number when a text is tagged with it and no search counted it: a group too large for one search', async () => {
    // As the search server leaves a search that is too large uncounted
    documentCounts.spices = 0;
    const { narrower } = (await getConceptHierarchy(fakeElastic(), concept, toGroupId('commodity')))!;
    documentCounts.spices = 80;

    expect(narrower).toHaveLength(1);
    expect(narrower[0]).toMatchObject({ label: 'spices', hasNarrower: true });
    expect(narrower[0]).not.toHaveProperty('documents');
    expect(narrower[0]).not.toHaveProperty('thesaurusOnly');
  });

  it('has nothing for a concept that the thesaurus does not have, or that is not of the field', async () => {
    expect(await getConceptHierarchy(fakeElastic(), profession, 'thesaurus:unknown')).toBeUndefined();
    expect(await getConceptHierarchy(fakeElastic(), commodity, 'thesaurus:merchant')).toBeUndefined();
  });
});
