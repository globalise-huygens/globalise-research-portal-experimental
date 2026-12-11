import { describe, expect, it, vi } from 'vitest';
import type { Client } from '@elastic/elasticsearch';
import { getQuery } from '@knaw-huc/searchfield';
import { toThesaurus } from '../elasticsearch/thesaurus.server';
import { fieldRegistry } from '../fields/fieldRegistry';
import resolveQuery from './resolveQuery.server';

// The thesaurus is read once and kept: here it is officer > captain > sea-captain, with a
// lieutenant next to the captain that no text is tagged with
vi.mock('../elasticsearch/thesaurus.server', async (original) => ({
  ...await original<typeof import('../elasticsearch/thesaurus.server')>(),
  getThesaurus: () => Promise.resolve(toThesaurus([
    { id: 'officer', label: 'officer', ways: [] },
    { id: 'captain', label: 'captain', ways: [['officer']] },
    { id: 'sea-captain', label: 'sea captain', ways: [['officer', 'captain']] },
    { id: 'lieutenant', label: 'lieutenant', ways: [['officer']] },
  ], new Map([['captain', 3], ['sea-captain', 1]]))),
}));

type Request = { index: string; query?: object; aggs?: object };

// An Elasticsearch that answers each request with what `answer` gives for it: hits, the paths of
// concept ids of a field, or the values of a field
function elasticWith(answer: (request: Request) => { hits?: object[]; paths?: string[]; values?: string[] }) {
  const toBuckets = (keys: string[]) => ({ buckets: keys.map((key) => ({ key })) });
  const search = vi.fn((request: Request) => {
    const { hits = [], paths = [], values = [] } = answer(request);
    return Promise.resolve({ hits: { hits }, aggregations: { paths: toBuckets(paths), values: toBuckets(values) } });
  });
  return { elastic: { search } as unknown as Client, search };
}

const concept = (id: string, ...title: string[]) => ({ _id: `thesaurus:${id}`, _source: { title } });
const resolve = (elastic: Client, source: string) => resolveQuery(elastic, getQuery(source, { fields: fieldRegistry }).query!);

describe(resolveQuery.name, () => {
  it('finds the concepts with exactly this label before those with a longer label', async () => {
    const { elastic } = elasticWith(() => ({ hits: [concept('a', 'timmerman van het kasteel'), concept('b', 'Timmerman', 'carpenter')] }));

    const { concepts } = await resolve(elastic, 'doctype:timmerman');

    expect(concepts['doctype|text|timmerman'].ids).toEqual(['b']);
  });

  it('finds every concept with the text in a label when none has exactly this label', async () => {
    const { elastic } = elasticWith(() => ({ hits: [concept('a', 'smid van het kasteel'), concept('b', 'smid te Batavia')] }));

    expect((await resolve(elastic, 'doctype:smid')).concepts['doctype|text|smid'].ids).toEqual(['a', 'b']);
  });

  it('takes the concepts below a concept that the texts are tagged with, for the concepts in the text', async () => {
    const { elastic, search } = elasticWith(() => ({ hits: [concept('officer', 'officier')] }));

    const { concepts } = await resolve(elastic, 'profession:officier');

    expect(concepts['profession|text|officier']).toEqual({ ids: ['officer'], withNarrower: ['officer', 'captain', 'sea-captain'] });
    // The concepts below it are those of the thesaurus, which is kept: no index is asked for them
    expect(search.mock.calls.map(([request]) => request.index)).toEqual(['thesaurus-objects']);
  });

  it('looks up no concept for a wildcard in a field with a class of its own: that is about the words of its mentions', async () => {
    const { elastic, search } = elasticWith(() => ({ hits: [concept('officer', 'officier')] }));

    expect((await resolve(elastic, 'profession:*offic*')).concepts).toEqual({});
    expect(search).not.toHaveBeenCalled();
    // All of the thesaurus has no class: a wildcard is for the labels of its concepts
    expect((await resolve(elastic, 'concept:offic*')).concepts['concept|text|offic*'].ids).toEqual(['officer']);
  });

  it('takes a picked concept by its id, without asking the index for its label', async () => {
    const { elastic, search } = elasticWith(() => ({ hits: [] }));
    const picked = '@{Concept|https://id.globalise.nl/hdl:20.500.14722/thesaurus:captain|kapitein}';

    const { concepts } = await resolve(elastic, picked);

    expect(Object.values(concepts)).toEqual([{ ids: ['captain'], withNarrower: ['captain', 'sea-captain'] }]);
    expect(search).not.toHaveBeenCalled();
  });

  it('looks nothing up for a picked record in the documents: the text is linked to it by its id', async () => {
    const { elastic, search } = elasticWith(() => ({ hits: [{ _id: 'ship:DAS_1', _source: { title: ['Mijdrecht', 'Meijdregt'] } }] }));

    const { names, records } = await resolve(elastic, [
      '@{Ship|https://id.globalise.nl/hdl:20.500.14722/ship:DAS_1|Mijdrecht}',
      '@{person|person:Person_1|Jan%20Coen}',
      '@{polity|polity:Polity_96|Tidore}',
    ].join(' '));

    expect([names, records]).toEqual([{}, {}]);
    expect(search).not.toHaveBeenCalled();
  });

  it('finds the polities with a name that is written, also by a wildcard: the documents are linked to them by their id', async () => {
    const { elastic, search } = elasticWith(() => ({ hits: [{ _id: 'polity:Polity_1', _source: { identifier: ['Polity_1'] } }] }));

    const { names, records } = await resolve(elastic, 'polity:Matar* polity:"Mataram Sultanate"');

    expect(records['polity|text|matar*']).toEqual([{ id: 'polity:Polity_1', localId: 'Polity_1', identifiers: [] }]);
    expect(names).toEqual({});
    // By a name of the polity or of one of its rulers, which the index has in a field of their own
    const either = (...queries: object[]) => ({ bool: { should: queries, minimum_should_match: 1 } });
    expect(search.mock.calls.map(([request]) => request.query)).toEqual([
      either({ wildcard: { title: { value: 'matar*' } } }, { wildcard: { related: { value: 'matar*' } } }),
      either({ match_phrase: { title: 'Mataram Sultanate' } }, { match_phrase: { related: 'Mataram Sultanate' } }),
    ]);
  });

  it('looks up the names of a picked polity for the persons, and nothing for a name that is typed: that is the value itself', async () => {
    const { elastic, search } = elasticWith(() => ({ hits: [{ _id: 'polity:Polity_1', _source: { title: ['Mataram', 'Mataram Sultanate'] } }] }));
    const picked = getQuery('@{polity|polity:Polity_1|Mataram}', { fields: fieldRegistry }).query!;

    expect(Object.values((await resolveQuery(elastic, picked, 'persons')).names)).toEqual([['Mataram', 'Mataram Sultanate']]);
    search.mockClear();
    const typed = getQuery('polity:Mataram', { fields: fieldRegistry }).query!;
    expect(await resolveQuery(elastic, typed, 'persons')).toEqual({ concepts: {}, names: {}, records: {}, values: {} });
    expect(search).not.toHaveBeenCalled();
  });

  it('fails with a message for the user when a name has more records than a search looks up, and does not search a part of them', async () => {
    // 46,373 persons are called Pieter: the ships of the first 300 of them would look like all
    const search = vi.fn(() => Promise.resolve({ hits: { total: { value: 46373 }, hits: [{ _id: 'person:Person_1', _source: {} }] } }));
    const query = getQuery('person:pieter', { fields: fieldRegistry }).query!;

    await expect(resolveQuery({ search } as unknown as Client, query, 'ships')).rejects.toThrow(
      '“pieter” is the name of 46,373 records: more than the 300 that a search looks up. Write more of it, or pick one from the suggestions.',
    );
    expect(search.mock.calls[0]).toMatchObject([{ size: 300, track_total_hits: true }]);
  });

  it('looks up a label that is typed in a field of one kind of concepts below the tops of that kind, and one in concept: everywhere', async () => {
    const { elastic, search } = elasticWith(() => ({ hits: [concept('pepper', 'peper')] }));

    await resolve(elastic, 'commodity:peper');
    await resolve(elastic, 'concept:peper');

    const [ofKind, anywhere] = search.mock.calls.map(([request]) => request.query as { bool?: { filter: [{ terms: Record<string, string[]> }] } });
    // commodities, and those of the two glossaries: `commodity:koopman` is no merchant
    expect(ofKind.bool?.filter[0].terms['conceptPath.tree']).toEqual([
      'thesaurus:c8075ed3-cc8d-4ff6-8a42-4ee9fc80ba22', 'thesaurus:567e9f31-167e-496b-b9b6-f5691023bb2a', 'thesaurus:5bba526a-726e-48e2-8cfe-a553433b435e',
    ]);
    expect(anywhere).toEqual({ match_phrase: { title: 'peper' } });
  });

  it('looks up how other records name a place, for the tabs whose records name places', async () => {
    const amsterdam = { _id: 'place:GLOB2_937', _source: { identifier: ['GLOB2_937', 'http://sws.geonames.org/2759794'] } };
    const { elastic, search } = elasticWith(() => ({ hits: [amsterdam] }));
    const query = (source: string) => getQuery(source, { fields: fieldRegistry }).query!;

    const picked = await resolveQuery(elastic, query('@{place|https://id.globalise.nl/hdl:20.500.14722/place:GLOB2_937|Amsterdam}'), 'persons');
    expect(Object.values(picked.records)).toEqual([[{ id: 'place:GLOB2_937', localId: 'GLOB2_937', identifiers: ['http://sws.geonames.org/2759794'] }]]);
    expect(search.mock.calls[0][0]).toMatchObject({ index: 'place-objects', query: { ids: { values: ['place:GLOB2_937'] } } });

    const typed = await resolveQuery(elastic, query('place:amsterdam'), 'ships');
    expect(typed.records['place|text|amsterdam']).toEqual([{ id: 'place:GLOB2_937', localId: 'GLOB2_937', identifiers: ['http://sws.geonames.org/2759794'] }]);
  });

  it('names a place that the gazetteer does not have by its address elsewhere, without asking the index', async () => {
    const { elastic, search } = elasticWith(() => ({ hits: [] }));
    const stockholm = 'http://sws.geonames.org/2673730/';

    const picked = await resolveQuery(elastic, getQuery(`@{place|${stockholm}|Stockholm}`, { fields: fieldRegistry }).query!, 'persons');

    expect(Object.values(picked.records)).toEqual([[{ id: stockholm, localId: stockholm, identifiers: [] }]]);
    expect(search).not.toHaveBeenCalled();
  });

  it('looks up how the places name a picked place, for the Places tab: a place is also the places within it', async () => {
    const amsterdam = { _id: 'place:GLOB2_937', _source: { identifier: ['GLOB2_937', 'http://sws.geonames.org/2759794'] } };
    const { elastic, search } = elasticWith(() => ({ hits: [amsterdam] }));
    const query = (source: string) => getQuery(source, { fields: fieldRegistry }).query!;

    const picked = await resolveQuery(elastic, query('@{place|https://id.globalise.nl/hdl:20.500.14722/place:GLOB2_937|Amsterdam}'), 'places');
    expect(Object.values(picked.records)).toEqual([[{ id: 'place:GLOB2_937', localId: 'GLOB2_937', identifiers: ['http://sws.geonames.org/2759794'] }]]);

    // A person on the Persons tab is that person alone
    search.mockClear();
    await resolveQuery(elastic, query('@{person|https://id.globalise.nl/hdl:20.500.14722/person:Person_1|Jan}'), 'persons');
    expect(search).not.toHaveBeenCalled();
    // A name that is typed is searched in the names of the places: nothing to look up, and so
    // no "too many records" for a name that many places have (`place:ba*`)
    expect(await resolveQuery(elastic, query('place:ba* place:fort'), 'places')).toEqual({ concepts: {}, names: {}, records: {}, values: {} });
    expect(search).not.toHaveBeenCalled();
  });

  it('fails for a lookup that a part of the index did not answer: the names it gave are not all of them', async () => {
    const search = vi.fn(() => Promise.resolve({ hits: { total: { value: 1 }, hits: [] }, _shards: { failed: 1 } }));

    await expect(resolveQuery({ search } as unknown as Client, getQuery('polity:Gowa', { fields: fieldRegistry }).query!))
      .rejects.toThrow('A part of the index failed');
  });

  it('has no concept for a concept pill whose id has no id in it', async () => {
    const { elastic } = elasticWith(() => ({ hits: [] }));
    const query = getQuery('@{profession|/|x}', { fields: fieldRegistry }).query!;

    expect(Object.values((await resolveQuery(elastic, query, 'persons')).concepts)).toEqual([{ ids: [], withNarrower: [] }]);
  });

  it('finds the schemes of the thesaurus with the words of a text in their label, for the Concepts tab', async () => {
    const labels: Record<string, string> = { 'scheme-1': 'Occupations', 'scheme-2': 'Units of measure' };
    vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve({
      ok: true, json: () => Promise.resolve({ prefLabel: [{ '@language': 'en', '@value': labels[url.slice(url.lastIndexOf(':') + 1)] }] }),
    })));
    const { elastic, search } = elasticWith(() => ({ values: ['thesaurus:scheme-1', 'thesaurus:scheme-2'] }));
    const query = (source: string) => getQuery(source, { fields: fieldRegistry }).query!;

    const typed = await resolveQuery(elastic, query('scheme:occupations scheme:"measure units" scheme:meas* scheme:cloth'), 'concepts');

    expect(typed.values).toEqual({
      'scheme|text|occupations': ['thesaurus:scheme-1'],
      'scheme|text|measure units': ['thesaurus:scheme-2'],
      'scheme|text|meas*': ['thesaurus:scheme-2'],
      'scheme|text|cloth': [],
    });
    expect(search.mock.calls[0][0]).toMatchObject({ index: 'thesaurus-objects', aggs: { values: { terms: { field: 'conceptScheme.tree' } } } });

    // A picked scheme is its id: nothing is looked up
    search.mockClear();
    expect((await resolveQuery(elastic, query('@{scheme|thesaurus:scheme-2|Units of measure}'), 'concepts')).values).toEqual({});
    expect(search).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('names a picked record that is not in the index by its id, and has no record for a name that none has', async () => {
    const { elastic } = elasticWith(() => ({ hits: [] }));
    const query = (source: string) => getQuery(source, { fields: fieldRegistry }).query!;

    const picked = await resolveQuery(elastic, query('@{person|https://id.globalise.nl/hdl:20.500.14722/person:Person_404|Gone}'), 'ships');
    expect(Object.values(picked.records)).toEqual([[{ id: 'person:Person_404', localId: 'Person_404', identifiers: [] }]]);
    expect((await resolveQuery(elastic, query('place:nergensland'), 'ships')).records['place|text|nergensland']).toEqual([]);
  });

  it('finds no polity for a name that none has: the documents are not searched for the name as words', async () => {
    const { elastic } = elasticWith(() => ({ hits: [] }));

    expect((await resolve(elastic, 'polity:Nergensland')).records['polity|text|nergensland']).toEqual([]);
  });

  it('looks nothing up for words, typed persons and places, and metadata', async () => {
    const { elastic, search } = elasticWith(() => ({}));

    await resolve(elastic, 'peper person:coen place:Batavia title:missive year:1680 (ship:* event:Payment)~5');

    expect(search).not.toHaveBeenCalled();
  });

  it('asks once for the same pill', async () => {
    const { elastic, search } = elasticWith(() => ({ hits: [concept('x', 'eenmalig')] }));

    await resolve(elastic, 'doctype:eenmalig');
    await resolve(elastic, 'doctype:Eenmalig doctype:eenmalig');

    expect(search).toHaveBeenCalledTimes(1);
  });

  it('asks again after a lookup that failed', async () => {
    const search = vi.fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValue({ hits: { hits: [concept('y', 'tweedekans')] } });
    const elastic = { search } as unknown as Client;

    await expect(resolve(elastic, 'doctype:tweedekans')).rejects.toThrow('timeout');

    expect((await resolve(elastic, 'doctype:tweedekans')).concepts['doctype|text|tweedekans'].ids).toEqual(['y']);
  });

  it('refuses a query with more pills to look up than anyone writes', async () => {
    const { elastic } = elasticWith(() => ({}));
    const pills = Array.from({ length: 51 }, (_, index) => `doctype:soort${index}`).join(' ');

    await expect(resolve(elastic, pills)).rejects.toThrow('at most 50 pills');
  });

  it('looks up only the concepts themselves for a tab with records: the ways of a record have every concept above its own', async () => {
    const { elastic, search } = elasticWith(() => ({ hits: [concept('gunner', 'konstabel')] }));
    const query = getQuery('profession:konstabel', { fields: fieldRegistry }).query!;

    const forPersons = await resolveQuery(elastic, query, 'persons');
    const forConcepts = await resolveQuery(elastic, query, 'concepts');

    expect(forPersons.concepts['profession|text|konstabel']).toEqual({ ids: ['gunner'], withNarrower: ['gunner'] });
    expect(forConcepts.concepts['profession|text|konstabel']).toEqual({ ids: ['gunner'], withNarrower: ['gunner'] });
    expect(search.mock.calls.map(([request]) => request.index)).toEqual(['thesaurus-objects']);
  });

  it('looks up the places that a polity names for the places, and nothing for a field that a tab searches in its own names', async () => {
    // Two polities with the name: each names its place by the way to it, of which the last level is the place
    const { elastic, search } = elasticWith(() => ({
      hits: [
        { _id: 'polity:Polity_10', _source: { place: ['place:GLOB2_9|place:GLOB2_9_HUM_1'] } },
        { _id: 'polity:Polity_11', _source: { place: ['place:GLOB2_9_HUM_1', 'place:GLOB2_12'] } },
      ],
    }));

    const forPlaces = await resolveQuery(elastic, getQuery('polity:Ayutthaya', { fields: fieldRegistry }).query!, 'places');
    expect(forPlaces.values['polity|text|ayutthaya']).toEqual(['place:GLOB2_9_HUM_1', 'place:GLOB2_12']);
    expect(forPlaces.names).toEqual({});
    expect(search.mock.calls[0][0]).toMatchObject({ index: 'polity-objects', _source: ['place'] });

    search.mockClear();
    const picked = getQuery('@{polity|polity:Polity_10|Siam}', { fields: fieldRegistry }).query!;
    expect(Object.values((await resolveQuery(elastic, picked, 'places')).values)).toEqual([['place:GLOB2_9_HUM_1', 'place:GLOB2_12']]);
    expect(search.mock.calls[0][0]).toMatchObject({ query: { ids: { values: ['polity:Polity_10'] } } });

    search.mockClear();
    const forPolities = await resolveQuery(elastic, getQuery('polity:Pegu', { fields: fieldRegistry }).query!, 'polities');
    expect(forPolities).toEqual({ concepts: {}, names: {}, records: {}, values: {} });
    expect(search).not.toHaveBeenCalled();
  });
});
