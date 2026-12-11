import { describe, expect, it } from 'vitest';
import { getQuery } from '@knaw-huc/searchfield';
import { fieldRegistry } from '../../fields/fieldRegistry';
import { hasPart } from '../../elasticsearch/joinedValues';
import compileQuery, { type CompileOptions } from './compileQuery.server';
import { getQueryMessages } from './queryMessages';
import type { ResolvedQuery } from '../resolvedQuery';

const koopman = 'c0000000-0000-0000-0000-000000000001';
const opperkoopman = 'c0000000-0000-0000-0000-000000000002';
const chinees = 'c0000000-0000-0000-0000-000000000003';

// What the reference data says about the pills of the queries below
const resolved: ResolvedQuery = {
  concepts: {
    'profession|text|koopman': { ids: [koopman], withNarrower: [koopman, opperkoopman] },
    'identity|text|chinees': { ids: [chinees], withNarrower: [chinees] },
    'doctype|text|letter': { ids: ['d0000000-0000-0000-0000-000000000001'], withNarrower: [] },
  },
  names: {},
  records: {
    'polity|text|siam': [
      { id: 'polity:Polity_10', localId: 'Polity_10', identifiers: [] },
      { id: 'polity:Polity_11', localId: 'Polity_11', identifiers: [] },
    ],
  },
  values: {},
};

function compile(source: string, options: CompileOptions = {}) {
  const { query, diagnostics } = getQuery(source, { fields: fieldRegistry });
  expect(diagnostics.filter(({ severity }) => severity === 'error'), source).toEqual([]);
  return compileQuery(query!, { resolved, ...options });
}

const token = (value: string) => ({ match: { query: value, analyzer: 'keyword' } });
const words = (value: string) => ({ match: { query: value, max_gaps: 0, ordered: true } });
// Where the text is tagged as one of the classes
const tagged = (...classes: string[]) => (classes.length === 1
  ? token(`nerClass:${classes[0]}`)
  : { any_of: { intervals: classes.map((entityClass) => token(`nerClass:${entityClass}`)) } });
const inside = (intervals: object[], container: object) => ({ all_of: { intervals, filter: { overlapping: container } } });
const inText = (interval: object) => ({ intervals: { annotatedText: interval } });

describe('the queries of task 2', () => {
  it.each([
    'peper',
    '"prins eugenius"',
    'peper nagelen',
    'peper OR nagelen',
    'peper NOT nagelen',
    '(peper OR nagelen) AND Banda',
    'slav*',
    '*javaans*',
    'j?cob',
    'timmerman~1',
    '"slaven Batavia"~5',
    'person:adriaan',
    'person:"Hendrick Swaardecroon"',
    'title:missive',
    'ship:*',
    'event:Arriving',
    'event:"Movement & transport"',
    '@{person|person:Person_100901|Hendrick%20Swaardecroon}',
    'year:1680',
    'year:1680-1690',
    '(place:Batavia event:Arriving)~5',
    '(slaa* OR slav* place:*javaans*)~5',
    'batavia NOT IN place:*',
    'batavia NOT IN place',
    'occupation:koopman',
    'ethnicity:Chinees',
    'translation:((pepper cloves)~5) place:Batavia',
    'translation:*',
  ])('compiles %s', (source) => {
    expect(compile(source)).toMatchSnapshot();
  });
});

describe('words', () => {
  it('searches a word with a wildcard or a ~ in small letters, as the index holds its words', () => {
    expect(compile('Slav*')).toEqual({ prefix: { annotatedText: { value: 'slav' } } });
    expect(compile('*Javaans*')).toEqual({ wildcard: { annotatedText: { value: '*javaans*' } } });
    expect(compile('Paerd~1')).toEqual({ fuzzy: { annotatedText: { value: 'paerd', fuzziness: 1 } } });
    expect(compile('(Slav* *Javaans*)~5')).toEqual(inText({
      all_of: { intervals: [{ prefix: { prefix: 'slav' } }, { wildcard: { pattern: '*javaans*' } }], max_gaps: 5, ordered: false },
    }));
  });

  it('searches a word with a hyphen as its parts next to each other, not as either of them', () => {
    expect(compile('gouverneur-generaal')).toEqual({ match_phrase: { annotatedText: { query: 'gouverneur-generaal' } } });
    expect(compile('(gouverneur-generaal raden)~5')).toEqual(inText({
      all_of: {
        intervals: [{ match: { query: 'gouverneur-generaal', max_gaps: 0, ordered: true } }, { match: { query: 'raden', max_gaps: 0, ordered: true } }],
        max_gaps: 5,
        ordered: false,
      },
    }));
  });

  it('searches a regular expression in small letters, but for what follows a backslash', () => {
    expect(compile('/Bata.ia/')).toEqual({ regexp: { annotatedText: { value: 'bata.ia' } } });
    expect(compile('/\\S+Ia\\W/')).toEqual({ regexp: { annotatedText: { value: '\\S+ia\\W' } } });
    expect(compile('(/Bata.ia/ peper)~5')).toEqual(inText({
      all_of: { intervals: [{ regexp: { pattern: 'bata.ia' } }, { match: { query: 'peper', max_gaps: 0, ordered: true } }], max_gaps: 5, ordered: false },
    }));
  });

  it('keeps the boost of terms in brackets', () => {
    expect(compile('(peper nagelen)^2')).toEqual({
      bool: {
        must: [{ bool: { must: [{ match_phrase: { annotatedText: { query: 'peper' } } }, { match_phrase: { annotatedText: { query: 'nagelen' } } }] } }],
        boost: 2,
      },
    });
    expect(compile('(peper OR nagelen)^2')).toMatchObject({ bool: { boost: 2 } });
  });

  it('leaves out a term of only punctuation, which is no word in the index', () => {
    expect(compile('peper - nagelen')).toEqual(compile('peper nagelen'));
    expect(compile('(peper - nagelen)~5')).toEqual(compile('(peper nagelen)~5'));
    expect(compile('(peper -)~5')).toEqual(inText({ match: { query: 'peper', max_gaps: 0, ordered: true } }));
  });
});

describe('spelling variants', () => {
  const expansions = { paard: ['paerd', 'Na-paard'], 'wilde paarden': ['wilde paerden'] };

  it('searches a word with its selected variants, each variant as a phrase', () => {
    expect(compile('paard', { expansions })).toEqual({
      bool: {
        should: [
          { match_phrase: { annotatedText: { query: 'paard' } } },
          { match_phrase: { annotatedText: { query: 'paerd' } } },
          { match_phrase: { annotatedText: { query: 'Na-paard' } } },
        ],
        minimum_should_match: 1,
      },
    });
  });

  it('searches the variants of a word whatever capitals it has', () => {
    expect(compile('Paard', { expansions })).toMatchObject({
      bool: { should: [{ match_phrase: { annotatedText: { query: 'Paard' } } }, {}, {}] },
    });
  });

  it('searches a phrase in quotes as written, also a single word', () => {
    expect(compile('"wilde paarden"', { expansions })).toEqual({ match_phrase: { annotatedText: { query: 'wilde paarden' } } });
    expect(compile('"paard"', { expansions })).toEqual({ match_phrase: { annotatedText: { query: 'paard' } } });
    expect(compile('("paard" zadel)~5', { expansions })).toEqual(compile('("paard" zadel)~5'));
  });

  it('searches the variants of a word inside ( … )~N', () => {
    expect(compile('(paard zadel)~5', { expansions })).toEqual(inText({
      all_of: {
        intervals: [
          {
            any_of: {
              intervals: [
                { match: { query: 'paard', max_gaps: 0, ordered: true } },
                { match: { query: 'paerd', max_gaps: 0, ordered: true } },
                { match: { query: 'Na-paard', max_gaps: 0, ordered: true } },
              ],
            },
          },
          { match: { query: 'zadel', max_gaps: 0, ordered: true } },
        ],
        max_gaps: 5,
        ordered: false,
      },
    }));
  });

  it.each([
    'place:paard',
    'title:paard',
    'paard NOT IN place',
    'paard*',
    'paard~1',
    'containing(type:place, paard)',
  ])('searches no variants in %s', (source) => {
    expect(compile(source, { expansions })).toEqual(compile(source));
  });
});

describe('pills', () => {
  it('finds a picked place by its id in the text: every word that is linked to it, whatever it is tagged as', () => {
    const batavia = '@{Place|https://id.globalise.nl/hdl:20.500.14722/place:GLOB2_894|Batavia}';
    expect(compile(batavia)).toEqual(inText(token('place:GLOB2_894')));
  });

  it('finds a place that the gazetteer does not have nowhere: no text is linked to it, and its name is not searched for it', () => {
    expect(compile('@{place|http://sws.geonames.org/2673730/|Stockholm}')).toEqual(inText(token('ner:')));
  });

  it('finds what is derived from the name of a picked place by the id of the place, inside a word of that class only', () => {
    // A place name and a word that is derived from it (Javaan) are linked to the same place
    expect(compile('@{origin|place:GLOB2_1795|Java}')).toEqual(inText(inside([token('place:GLOB2_1795')], tagged('loc_adj'))));
    expect(compile('origin:javaan')).toEqual(inText(inside([words('javaan')], tagged('loc_adj'))));
  });

  it('finds a picked person, ship or organisation by the words that are linked to it alone, not by the spellings of its record', () => {
    // The names of the record are not searched, also when the caller knows them
    const withNames = { ...resolved, names: { 'person|record|person:Person_100901': ['Hendrick Swaardecroon', 'Hendrik Swaardecroon'] } };

    expect(compile('@{person|person:Person_100901|Hendrick%20Swaardecroon}', { resolved: withNames })).toEqual(inText(token('person:Person_100901')));
    expect(compile('@{Ship|ship:DAS_1|Batavia}')).toEqual(inText(token('ship:DAS_1')));
    // The index names the link to an organisation `group:`, whatever the id of the record starts with
    expect(compile('@{organisation|organization:ORG_1|VOC}')).toEqual(inText(token('group:ORG_1')));
  });

  it('finds a name that is written as words inside a mention of the class, linked or not', () => {
    expect(compile('person:"Hendrick Swaardecroon"')).toEqual(inText({
      all_of: { intervals: ['Hendrick', 'Swaardecroon'].map((word) => inside([words(word)], tagged('per_name'))), max_gaps: 0, ordered: true },
    }));
    expect(compile('ship:batavia')).toEqual(inText(inside([words('batavia')], tagged('ship'))));
  });

  it('finds the words of a phrase in a mention next to each other and each tagged, not a phrase with one tagged word', () => {
    const each = (...parts: string[]) => parts.map((part) => inside([words(part)], tagged('loc_name')));

    expect(compile('place:"van batavia"')).toEqual(inText({ all_of: { intervals: each('van', 'batavia'), max_gaps: 0, ordered: true } }));
    expect(compile('place:"batavia casteel"~2')).toEqual(inText({ all_of: { intervals: each('batavia', 'casteel'), max_gaps: 2, ordered: false } }));
    // A word that the index splits at its hyphen is its parts: each of them tagged
    expect(compile('place:nova-zembla')).toEqual(inText({ all_of: { intervals: each('nova', 'zembla'), max_gaps: 0, ordered: true } }));
  });

  it('finds words of a mention that all have to be found as a mention each: the text has no ends of a mention', () => {
    // Was: the smallest stretch of text with both words, with any name of a person in it
    expect(compile('person:(jan pietersz)')).toEqual({ bool: { must: [compile('person:jan'), compile('person:pietersz')] } });
    expect(compile('person:(jan (pietersz OR pieters))')).toEqual({ bool: { must: [compile('person:jan'), compile('person:(pietersz OR pieters)')] } });
    // Near something else each of them is near it: not one stretch from the first to the last
    expect(compile('(person:(jan pietersz) batavia)~10')).toEqual(compile('(person:jan person:pietersz batavia)~10'));
    // Without a word among them there is nothing to find: not every document
    expect(compile('person:(- -)')).toEqual({ match_none: {} });
    expect(compile('person:(jan -)')).toEqual({ bool: { must: [compile('person:jan')] } });
    // Either of them is one place in the text
    expect(compile('person:(jan OR pieter)')).toEqual(inText({
      any_of: { intervals: [inside([words('jan')], tagged('per_name')), inside([words('pieter')], tagged('per_name'))] },
    }));
  });

  it('searches a pill of a field whose values are no pills as the field with its label', () => {
    expect(compile('@{event|Arriving|Arriving}')).toEqual(compile('event:Arriving'));
    expect(compile('(@{event|Arriving|Arriving} batavia)~5')).toEqual(compile('(event:Arriving batavia)~5'));
    expect(compile('@{title|x|Generale%20missive}')).toEqual({ match_phrase: { title: { query: 'Generale missive' } } });
    expect(compile('@{placeId|GLOB2_894|Batavia}')).toEqual(compile('placeId:GLOB2_894'));
    // A type by its name, which is the label of its pill, as its message and its sentence read it
    expect(compile('@{type|x|place}')).toEqual(compile('type:place'));
    expect(compile('@{year|1700|1700}')).toEqual({ match_none: {} });
  });

  it('finds a picked record near a word by its link', () => {
    expect(compile('(@{person|person:Person_100901|Hendrick%20Swaardecroon} batavia)~5')).toEqual(inText({
      all_of: { intervals: [token('person:Person_100901'), words('batavia')], max_gaps: 5, ordered: false },
    }));
  });

  it('finds a picked polity where a word is linked to it: the text has no class for polities', () => {
    expect(compile('@{polity|polity:Polity_96|Tidore}')).toEqual(inText(token('polity:Polity_96')));
  });

  it('finds a polity that is written by the links to every polity with that name', () => {
    expect(compile('polity:Siam')).toEqual(inText({ any_of: { intervals: [token('polity:Polity_10'), token('polity:Polity_11')] } }));
    // No polity has the name: nowhere, and not the name as words
    expect(compile('polity:onbekend')).toEqual(inText(token('ner:')));
    expect(compile('(polity:Siam olifant)~5')).toEqual(inText({
      all_of: {
        intervals: [{ any_of: { intervals: [token('polity:Polity_10'), token('polity:Polity_11')] } }, words('olifant')],
        max_gaps: 5,
        ordered: false,
      },
    }));
  });

  it('searches a pill of a type that is no field as its label, as words', () => {
    expect(compile('@{Foo|x|Batavia}')).toEqual({ match_phrase: { annotatedText: { query: 'Batavia' } } });
  });

  it('finds a kind of concept that is written by the concepts with that label, and by the words inside a mention of the kind', () => {
    const asWords = inText(inside([words('koopman')], tagged('prf')));

    expect(compile('profession:koopman')).toEqual({
      bool: {
        should: [
          { terms: { annotatedText: [`thesaurus:${koopman}`, `thesaurus:${opperkoopman}`] } },
          asWords,
        ],
        minimum_should_match: 1,
      },
    });
    // A word that no concept is called is still a word of a tagged occupation
    expect(compile('profession:onbekend')).toEqual(inText(inside([words('onbekend')], tagged('prf'))));
    // A wildcard is about the letters of the words, not about the labels of concepts
    expect(compile('profession:*Coopm*')).toEqual(inText(inside([{ wildcard: { pattern: '*coopm*' } }], tagged('prf'))));
    expect(compile('commodity:witte')).toEqual(inText(inside([words('witte')], tagged('cmty_name', 'cmty_qual'))));
  });

  it('finds a picked concept by the words that are linked to it or to a concept below it, and not by its label', () => {
    const picked: ResolvedQuery = {
      ...resolved, concepts: { [`commodity|record|thesaurus:${koopman}`]: { ids: [koopman], withNarrower: [koopman, opperkoopman] } },
    };

    expect(compile(`@{commodity|thesaurus:${koopman}|peper}`, { resolved: picked }))
      .toEqual({ terms: { annotatedText: [`thesaurus:${koopman}`, `thesaurus:${opperkoopman}`] } });
  });

  it('finds a concept of all of the thesaurus that the thesaurus does not have nowhere', () => {
    expect(compile('concept:onbekend')).toEqual({ match_none: {} });
  });

  it('finds a document type by the paths of the document only: it has no place in the text', () => {
    expect(compile('doctype:letter')).toEqual({ match_phrase: { documentTypeIdPaths: 'd0000000-0000-0000-0000-000000000001' } });
  });

  it('finds a concept near a word by the concepts in the text, with its narrower concepts, and by its words', () => {
    expect(compile('(profession:koopman Batavia)~5')).toEqual(inText({
      all_of: {
        intervals: [
          { any_of: { intervals: [token(`thesaurus:${koopman}`), token(`thesaurus:${opperkoopman}`), inside([words('koopman')], tagged('prf'))] } },
          words('Batavia'),
        ],
        max_gaps: 5,
        ordered: false,
      },
    }));
  });

  it('takes a field over the values in its brackets', () => {
    expect(compile('inventory:(1053 OR 1054)')).toEqual({
      bool: {
        should: [
          { term: { inventoryNumber: { value: '1053', case_insensitive: true } } },
          { term: { inventoryNumber: { value: '1054', case_insensitive: true } } },
        ],
        minimum_should_match: 1,
      },
    });
    expect(compile('settlement:(Ternate OR Ambon)')).toEqual({
      bool: { should: [hasPart('settlement', 'Ternate', ','), hasPart('settlement', 'Ambon', ',')], minimum_should_match: 1 },
    });
  });

  it('finds a settlement also in the documents that were sent from more than one: Batavia,Jambi', () => {
    expect(compile('settlement:Jambi')).toEqual(hasPart('settlement', 'Jambi', ','));
    expect(compile('settlement:java*')).toEqual(hasPart('settlement', 'java*', ',', { isPattern: true }));
  });

  it('finds a value of a field as it is, regardless of case, or as a part of it', () => {
    expect(compile('inventory:1053')).toEqual({ term: { inventoryNumber: { value: '1053', case_insensitive: true } } });
    expect(compile('inventory:105*')).toEqual({ wildcard: { inventoryNumber: { value: '105*', case_insensitive: true } } });
    expect(compile('archive:"kamer zeeland"')).toEqual({
      wildcard: { archiveDescription: { value: '*kamer zeeland*', case_insensitive: true } },
    });
  });

  it('finds a picked part of the archive, from the archive facet, by its path', () => {
    expect(compile('@{archive|a%7Cb%7Cc|Deel II Kamer Zeeland}')).toEqual({ term: { 'eadIdPaths.tree': 'a|b|c' } });
  });

  it('finds a language by its code, however it is written: by its English name or by the code itself', () => {
    const french = { term: { language: { value: 'fra', case_insensitive: true } } };
    expect(compile('language:French')).toEqual(french);
    expect(compile('language:fra')).toEqual(french);
    expect(compile('language:"Literary Chinese"')).toEqual({ term: { language: { value: 'lzh', case_insensitive: true } } });
  });

  it('finds the languages whose name or code fits a wildcard, and a code that is not known here by the wildcard itself', () => {
    const fits = (pattern: string) => ({ wildcard: { language: { value: pattern, case_insensitive: true } } });

    expect(compile('language:Fren*')).toEqual({ bool: { should: [{ terms: { language: ['fra'] } }, fits('Fren*')], minimum_should_match: 1 } });
    expect(compile('language:p*')).toEqual({ bool: { should: [{ terms: { language: ['por', 'fas'] } }, fits('p*')], minimum_should_match: 1 } });
    expect(compile('language:qq*')).toEqual(fits('qq*'));
  });

  it('finds "any" language as the documents with a value in it', () => {
    expect(compile('language:*')).toEqual({
      bool: { must: [{ exists: { field: 'language' } }], must_not: [{ term: { language: '' } }] },
    });
  });

  it('finds "any" of a metadata field as the documents with a value in it', () => {
    expect(compile('title:*')).toEqual({ exists: { field: 'title' } });
    expect(compile('year:*')).toEqual({ exists: { field: 'dateBegin' } });
    expect(compile('settlement:*')).toEqual({
      bool: { must: [{ exists: { field: 'settlement' } }], must_not: [{ term: { settlement: '' } }] },
    });
    expect(compile('doctype:*')).toEqual({ exists: { field: 'documentTypeIdPaths' } });
  });

  it('finds "any" of the translation as a document with a word in it, of which no word is marked', () => {
    // Excluded twice: the index marks what a query asks for, not what it excludes
    expect(compile('translation:*')).toEqual({
      bool: { must_not: [{ bool: { must_not: [{ wildcard: { translation: { value: '*' } } }] } }] },
    });
  });

  it('finds "any" of a kind of mention as every word of its classes', () => {
    expect(compile('profession:*')).toEqual({ term: { annotatedText: { value: 'nerClass:prf' } } });
    expect(compile('person:*')).toEqual({ term: { annotatedText: { value: 'nerClass:per_name' } } });
    expect(compile('commodity:*')).toEqual({
      bool: {
        should: [{ term: { annotatedText: { value: 'nerClass:cmty_name' } } }, { term: { annotatedText: { value: 'nerClass:cmty_qual' } } }],
        minimum_should_match: 1,
      },
    });
  });

  it('finds an event class by its token, a category by the one that every event of it has, and any event by those of all categories', () => {
    expect(compile('event:Aankomst')).toEqual({ term: { annotatedText: { value: 'events:Arriving' } } });
    expect(compile('event:"Improved state"')).toEqual({ term: { annotatedText: { value: 'events:HavingInternalState+' } } });
    expect(compile('event:"Conflict & violence"'))
      .toEqual({ term: { annotatedText: { value: 'eventClass:thesaurus:9f5c88ad-278c-4e83-9b65-15678a02ac7d' } } });
    expect(JSON.stringify(compile('event:*')).match(/eventClass:thesaurus:/g)).toHaveLength(7);
  });

  it('finds nothing for "any" of a field that has no "any"', () => {
    expect(compile('polity:*')).toEqual({ match_none: {} });
    expect(compile('concept:*')).toEqual({ match_none: {} });
  });

  it('finds an id in the text by a wildcard, as it is written', () => {
    expect(compile('placeId:GLOB2_89*')).toEqual(inText({ wildcard: { pattern: 'place:GLOB2_89*', analyzer: 'keyword' } }));
  });

  it('keeps the boost of a pill, whatever the pill is searched as', () => {
    expect(compile('ship:*^2')).toEqual({ bool: { must: [compile('ship:*')], boost: 2 } });
    expect(compile('profession:koopman^3')).toEqual({ bool: { must: [compile('profession:koopman')], boost: 3 } });
    expect(compile('place:Batavia^3')).toEqual({ bool: { must: [compile('place:Batavia')], boost: 3 } });
  });

  it('finds nothing, without failing, for what the page says can’t be searched', () => {
    const nowhere = { match: { query: 'ner:', analyzer: 'keyword' } };
    expect(compile('batavia NOT IN concept')).toEqual(inText({
      all_of: { intervals: [{ match: { query: 'batavia', max_gaps: 0, ordered: true } }], filter: { not_overlapping: nowhere } },
    }));
    expect(compile('batavia NOT IN polity:*')).toEqual(compile('batavia NOT IN concept'));
  });

  it('finds nothing for an event that is no event class or category', () => {
    expect(compile('event:feest')).toEqual({ match_none: {} });
  });
});

describe('what the bar lets through', () => {
  // Every way of putting one thing inside another: the bar reports what can't be searched
  // (the parser and getQueryMessages), and what it lets through the compiler has a query for
  const inner = ['jan', '"jan coen"', 'co*', 'year:1680', 'title:missive', 'person:jan', 'ship:*', 'event:Arriving', 'NOT jan',
    'jan NOT IN place', '(jan coen)~3', '@{person|person:Person_1|Jan%20Coen}', '@{event|Arriving|Arriving}', 'translation:(x)', 'concept:koopman'];
  const outer = [
    (part: string) => `person:(${part})`, (part: string) => `title:(${part})`, (part: string) => `(${part} batavia)~5`,
    (part: string) => `${part} NOT IN place`, (part: string) => `batavia NOT IN person:(${part})`, (part: string) => `profession:(${part})`,
    (part: string) => `event:(${part})`, (part: string) => `polity:(${part})`, (part: string) => `containing(type:place, ${part})`,
    (part: string) => `translation:(${part})`, (part: string) => `settlement:(${part})`, (part: string) => `NOT ${part}`,
  ];

  it.each(outer.flatMap((wrap) => inner.map((part) => wrap(part))))('reports %s, or compiles it', (source) => {
    const { query, diagnostics } = getQuery(source, { fields: fieldRegistry });
    const errors = [...diagnostics.filter(({ severity }) => severity === 'error'), ...getQueryMessages(query ?? undefined).errors];
    if (errors.length === 0) {
      expect(() => compileQuery(query!, { resolved })).not.toThrow();
    }
  });
});

describe('the earlier query language', () => {
  it('finds an annotation type and an id in the text', () => {
    expect(compile('type:humanmadeobject')).toEqual(inText({ match: { query: 'ner:HumanMadeObject', analyzer: 'keyword' } }));
    expect(compile('type:arriving')).toEqual(inText({ match: { query: 'events:Arriving', analyzer: 'keyword' } }));
    // `placeId:` is the link to a place, as a picked place is. The earlier index had the concepts
    // of a person as `personId:`: it is the link to a person or to a concept with the id
    expect(compile('placeId:GLOB2_894')).toEqual(compile('@{place|place:GLOB2_894|Batavia}'));
    expect(compile(`personId:${koopman}`)).toEqual(inText({
      any_of: { intervals: [token(`person:${koopman}`), token(`thesaurus:${koopman}`)] },
    }));
  });

  it('finds near( … ) as ( … )~N', () => {
    expect(compile('near(paard, zadel, 5)')).toEqual(compile('(paard zadel)~5'));
  });

  it('finds containing( … ) and notcontaining( … ) as a pill and as NOT IN', () => {
    // The earlier type of a place is every word of a place: its name, and what is derived from it
    expect(compile('containing(type:place, batavia)')).toEqual(inText(inside([words('batavia')], token('ner:Place'))));
    expect(compile('notcontaining(type:place, batavia)')).toEqual(inText({
      all_of: { intervals: [words('batavia')], filter: { not_overlapping: token('ner:Place') } },
    }));
  });

  it('finds a term in a metadata field with containing( … )', () => {
    expect(compile('containing(title, missive)')).toEqual({ match_phrase: { title: { query: 'missive' } } });
    expect(compile('notcontaining(title, missive)')).toEqual({ bool: { must_not: [{ match_phrase: { title: { query: 'missive' } } }] } });
    expect(compile('containing(inventoryNumber, 1053)')).toEqual(compile('inventory:1053'));
  });

  it('searches no field of the index that is not a metadata field of the registry', () => {
    expect(compile('containing(annotatedText, missive)')).toEqual({ match_none: {} });
    expect(compile('containing(secret, missive)')).toEqual({ match_none: {} });
  });
});
