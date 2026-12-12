import { describe, expect, it } from 'vitest';
import { facets as routerFacets, isTabFacetKey } from '@globalise/router';
import { byRecordType, facetsByStateKey, findFacet, pillOfRecordType, stateKeysOfFormer, tabFacets, toStateKey } from './facets';
import { findField, findSearch } from './fieldRegistry';
import { isRecordsTab, tabDefinitions, tabs, type Tab } from './tabs';

const everyFacet = tabs.flatMap((tab) => tabFacets[tab].map((facet) => ({ tab, facet })));

// Whether a tab searches a field of the query language: a pill of it has results there, and not a dash
const canSearch = (tab: Tab, field: string) => (isRecordsTab(tab) ? findSearch(field, tab) : findField(field)?.search.documents) !== undefined;

describe('the facets of the tabs', () => {
  it('have a key that the url takes: those of the documents by the router, the others with their tab', () => {
    for (const { tab, facet } of everyFacet) {
      const stateKey = toStateKey(tab, facet);
      const isKnownToRouter = routerFacets.some(({ key }) => key === stateKey) || isTabFacetKey(stateKey);
      expect(isKnownToRouter, stateKey).toBe(true);
    }
  });

  it('have one key each within a tab', () => {
    for (const tab of tabs) {
      const keys = tabFacets[tab].map(({ key }) => key);
      expect(new Set(keys).size, tab).toBe(keys.length);
    }
  });

  it('share the date: it has the same key on every tab that has dates', () => {
    const dated = tabs.filter((tab) => findFacet(tab, 'date'));
    expect(dated).toEqual(['documents', 'persons', 'ships', 'organisations', 'polities', 'conversions']);
    expect(dated.map((tab) => toStateKey(tab, findFacet(tab, 'date')!))).toEqual(dated.map(() => 'date'));
    expect(toStateKey('persons', findFacet('persons', 'occupation')!)).toBe('persons.occupation');
    expect(toStateKey('documents', findFacet('documents', 'ead')!)).toBe('ead');
  });

  it('are found by their key in the url', () => {
    expect(facetsByStateKey.get('ships.owner')?.label).toBe('Owner');
    expect(facetsByStateKey.get('date')?.type).toBe('range');
    expect(facetsByStateKey.has('ships.colour')).toBe(false);
  });

  it('have the thesaurus of the Concepts tab as one tree: the schemes, with the concepts below them', () => {
    expect(tabFacets.concepts.map(({ label }) => label)).toEqual(['Concept scheme', 'Collection']);
    expect(findFacet('concepts', 'scheme')).toMatchObject({
      type: 'recordTree', field: 'conceptPath.tree', pill: 'concept', ofResults: true,
      // A scheme is a group above the tops of the tree. It is not added to the search: the search
      // bar has no field for a scheme (Lodewijk, 12 December)
      groups: { field: 'conceptScheme.tree' },
    });
  });

  it('know the key of a facet that another one took the place of, which is no facet itself', () => {
    expect([...stateKeysOfFormer]).toEqual([['concepts.broader', 'concepts.scheme']]);
    expect(facetsByStateKey.has('concepts.broader')).toBe(false);
    expect(findFacet('concepts', 'broader')).toBeUndefined();
  });

  // "Add to search" writes a value as a pill; the tab of the facet has to find results for it
  it('add their values to the search as a field that their own tab searches', () => {
    for (const { tab, facet } of everyFacet) {
      const fields = facet.pill === byRecordType ? ['person', 'organisation'] : [facet.pill].filter((pill) => pill !== undefined);
      for (const field of fields) {
        expect(canSearch(tab, field), `${field}: on the ${tab} tab, for its facet ${facet.key}`).toBe(true);
      }
    }
  });

  // Lodewijk, 8 December: a + for every filter but the globe. And, 12 December, but the two
  // voyage places of a ship: no field is a place as the departure or the arrival of a voyage, and
  // `place:` found more ships than the row counted
  it('all have a field that their values are added to the search as, but what one tab alone holds', () => {
    // Nor the country of a place and the collection of a concept: what one tab alone holds
    const withoutField = ['ships: departure', 'ships: arrival', 'places: country', 'concepts: collection'];
    // And but the filter that is not listed: the place of a dot of the globe
    for (const { tab, facet } of everyFacet.filter(({ facet }) => !(facet.type === 'terms' && facet.hidden))) {
      const name = `${tab}: ${facet.key}`;
      expect(facet.pill !== undefined, name).toBe(!withoutField.includes(name));
    }
  });

  it('know the field of every type of record that a value can be', () => {
    for (const field of Object.values(pillOfRecordType)) {
      expect(findField(field), field).toBeDefined();
    }
  });

  it('make the pill of a part of the archive from its path, and that of a document type from the concept', () => {
    expect(findFacet('documents', 'ead')).toMatchObject({ pill: 'archive', pillOfPath: true });
    expect(findFacet('documents', 'document_type')).toMatchObject({ pill: 'doctype' });
    expect(findFacet('documents', 'document_type')).not.toHaveProperty('pillOfPath');
  });

  it('have a facet of places for the globe of every tab that has one', () => {
    const withGlobe = tabs.filter((tab) => tabDefinitions[tab].globe);
    expect(withGlobe).toEqual(['documents', 'persons', 'places', 'ships', 'organisations', 'polities', 'conversions']);
    // The settlements that the documents were sent from: names, whose places are in a file
    expect(findFacet('documents', tabDefinitions.documents.globe!)).toMatchObject({ type: 'terms', field: 'settlement', separator: ',' });
    // The places that a record has to do with, in their hierarchy
    for (const tab of withGlobe.filter((other) => other !== 'places' && other !== 'documents')) {
      expect(findFacet(tab, tabDefinitions[tab].globe!), tab).toMatchObject({ type: 'recordTree', field: 'place.tree' });
    }
    // The places themselves are too many for a list: only the globe sets their facet
    expect(findFacet('places', 'place')).toMatchObject({ type: 'terms', values: 'records', field: 'id', hidden: true });
  });

  it('read a tree of records from the field with every start of a way, which is what the index counts and filters by', () => {
    const trees = everyFacet.flatMap(({ facet }) => (facet.type === 'recordTree' ? [facet.field] : []));
    expect(trees.length).toBeGreaterThan(15);
    expect(trees.filter((field) => !field.endsWith('.tree'))).toEqual([]);
  });

  it('have the facets of the documents: those of the list of Lodewijk, and the settlement and the language that he added', () => {
    expect(tabFacets.documents.map(({ label }) => label)).toEqual(['Date', 'Archive', 'Document type', 'Settlement', 'Language']);
    expect(findFacet('documents', 'settlement')).toMatchObject({ type: 'terms', values: 'names', pill: 'settlement' });
    expect(findFacet('documents', 'language')).toMatchObject({ type: 'terms', values: 'languages', pill: 'language' });
  });
});
