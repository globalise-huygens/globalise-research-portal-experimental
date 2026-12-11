import type { TreeQuery } from '@knaw-huc/searchfield';
import type { Client } from '@elastic/elasticsearch';
import type {
  AggregationsStringTermsAggregate, AggregationsStringTermsBucket, QueryDslQueryContainer, SearchHit,
} from '@elastic/elasticsearch/lib/api/types';
import { findSchemeLabels } from '../elasticsearch/describeValues';
import { hasText, isFilterText } from '../elasticsearch/facetItems';
import { failIfNotWhole, toTooManyMessage } from '../elasticsearch/searchMessages';
import { atOrBelowConcepts, findTaggedWithBelow, getThesaurus, thesaurusIndex } from '../elasticsearch/thesaurus.server';
import { createTimedCache, oneHour } from '../elasticsearch/timedCache';
import { toLastLevel } from '../hierarchy/paths';
import { type DocumentsSearch, findField, findSearch, type RecordIndex, type RecordsSearch } from '../fields/fieldRegistry';
import { defaultTab, isRecordsTab, tabDefinitions, type Tab } from '../fields/tabs';
import { isOwnRecord, toDocumentIds, toLookupKey, toPillValue, toRecordId, type PillValue } from './pills';
import type { RecordReference, ResolvedConcepts, ResolvedQuery } from './resolvedQuery';

// As many concepts or records as a name that is typed is looked up for. A name that more of them
// have is not searched with a part of them: the search says so (`toTooManyMessage`). Every
// polity fits (277), and the places of most names; a first name of a person does not
const maxConcepts = 1000;
const maxRecords = 300;
const maxNames = 200;
// More pills than anyone writes; a request with more is not a search
const maxLookups = 50;
// The thesaurus has some twenty schemes and collections
const maxLabelledValues = 100;

const thesaurus = thesaurusIndex;

/**
 * Looks up what the pills of a query refer to in the reference data, for the search of a tab: the
 * concepts with a label, the records with a name, the schemes with a label, and for the
 * documents the concepts below a concept. The indexes hold ids, not the labels that a user writes.
 * A picked record needs no lookup in the documents: the text is linked to it by its id.
 */
export default async function resolveQuery(elastic: Client, query: TreeQuery, tab: Tab = defaultTab): Promise<ResolvedQuery> {
  const lookups = collectLookups(query, tab);
  const count = lookups.concepts.length + lookups.names.length + lookups.records.length + lookups.values.length + lookups.named.length;
  if (count > maxLookups) {
    throw new Error(`A query can have at most ${maxLookups} pills that are looked up`);
  }
  const [concepts, names, records, values, named] = await Promise.all([
    Promise.all(lookups.concepts.map(async ({ key, narrower, roots, value }) =>
      [key, await cached(`concept|${tab}|${key}`, () => findConcepts(elastic, narrower, roots, key, value))] as const)),
    Promise.all(lookups.names.map(async ({ key, records, value }) =>
      [key, await cached(`names|${key}`, () => findNames(elastic, records, value))] as const)),
    Promise.all(lookups.records.map(async ({ key, records, value }) =>
      [key, await cached(`records|${records}|${key}`, () => findReferences(elastic, records, value))] as const)),
    Promise.all(lookups.values.map(async ({ key, index, field, text }) =>
      [key, await cached(`values|${index}|${key}`, () => findLabelledValues(elastic, index, field, text))] as const)),
    Promise.all(lookups.named.map(async ({ key, records, field, value }) =>
      [key, await cached(`named|${records}|${field}|${key}`, () => findNamed(elastic, records, field, value))] as const)),
  ]);
  return {
    concepts: Object.fromEntries(concepts),
    names: Object.fromEntries(names),
    records: Object.fromEntries(records),
    values: Object.fromEntries([...values, ...named]),
  };
}

type Lookups = {
  // `narrower`: with the concepts below a concept that the texts are tagged with. `roots`: the
  // concepts at the top of what the field is about, which a label that is typed is looked up below
  concepts: { key: string; narrower: boolean; roots?: readonly string[]; value: PillValue }[];
  names: { key: string; records: RecordIndex; value: PillValue }[];
  // The records themselves, for the records that name them
  records: { key: string; records: RecordIndex; value: PillValue }[];
  // The values of a field of the tab with the text in their label
  values: { key: string; index: string; field: string; text: string }[];
  // The records that a record of another index names in a field
  named: { key: string; records: RecordIndex; field: string; value: PillValue }[];
};

// What a tab needs to know of a pill before it can search it
type Lookup =
  | { narrower: boolean; roots?: readonly string[] }
  | { records: RecordIndex; as: 'names' | 'records' }
  | { labelled: string; text: string }
  | { namedIn: string; records: RecordIndex }
  | undefined;

function toLookup(field: string, value: PillValue, tab: Tab): Lookup {
  const lookup = isRecordsTab(tab)
    ? toRecordsLookup(findSearch(field, tab), value)
    : toDocumentsLookup(findField(field)?.search.documents, value);
  // A label that is typed in a field of one kind of concepts is a concept of that kind:
  // `commodity:koopman` is no merchant. The kinds are those of the suggestions of the field
  const suggest = findField(field)?.suggest;
  return lookup && 'narrower' in lookup && suggest?.from === 'concepts' ? { ...lookup, roots: suggest.roots } : lookup;
}

function toDocumentsLookup(search: DocumentsSearch | undefined, value: PillValue): Lookup {
  switch (search?.by) {
    case 'concept':
      // A wildcard in a field with classes is about the words of their mentions, not about the
      // labels of concepts: `profession:*coopm*` is a word in an occupation
      if (search.classes && value.kind === 'text' && value.pattern) {
        return undefined;
      }
      // Only the concepts in the text need the narrower concepts: the paths of a document include them
      return { narrower: Boolean(search.inText) };
    // The records with a name that is written: the text is linked to a record by its id. A
    // picked record is its id already
    case 'link':
      return value.kind === 'text' ? { records: search.records, as: 'records' } : undefined;
    default:
      return undefined;
  }
}

function toRecordsLookup(search: RecordsSearch | undefined, value: PillValue): Lookup {
  switch (search?.by) {
    // A picked scheme is its id. A typed one is looked up by its label, without its wildcards:
    // a label is searched for the words, as the filters are
    case 'value':
      return search.labelled && value.kind === 'text'
        ? { labelled: search.field, text: value.text.replace(/[*?]/g, ' ') }
        : undefined;
    // The ways of a record have every concept above its own: only the concepts themselves are looked up
    case 'concept':
    case 'conceptRecord':
      return { narrower: false };
    // The names of a picked record. A name that is typed is the value of the field itself
    case 'names':
      return value.kind === 'record' ? { records: search.records, as: 'names' } : undefined;
    case 'namedBy':
      return { namedIn: search.field, records: search.records };
    case 'link':
      return { records: search.records, as: 'records' };
    // A picked record of the tab itself, with the records that are within it. A name that is
    // typed is searched in the names of the tab, and needs no lookup
    case 'record':
      return search.within && value.kind === 'record' ? { records: search.within.records, as: 'records' } : undefined;
    default:
      return undefined;
  }
}

function collectLookups(query: TreeQuery, tab: Tab, lookups: Lookups = { concepts: [], names: [], records: [], values: [], named: [] }): Lookups {
  const addPill = (field: string | undefined, value: PillValue | undefined) => {
    const lookup = field && value ? toLookup(field, value, tab) : undefined;
    if (!field || !value || !lookup) {
      return;
    }
    const key = toLookupKey(field, value);
    if ('narrower' in lookup) {
      lookups.concepts.push({ key, narrower: lookup.narrower, roots: lookup.roots, value });
    } else if ('labelled' in lookup) {
      lookups.values.push({ key, index: tabDefinitions[tab].index, field: lookup.labelled, text: lookup.text });
    } else if ('namedIn' in lookup) {
      lookups.named.push({ key, records: lookup.records, field: lookup.namedIn, value });
    } else {
      lookups[lookup.as].push({ key, records: lookup.records, value });
    }
  };

  // The values of a pill, through the brackets of `profession:(koopman OR soldaat)`
  const addValues = (field: string, clause: TreeQuery) => {
    if (clause.type === 'and' || clause.type === 'or') {
      clause.clauses.forEach((part) => addValues(field, part));
    } else if (clause.type === 'not') {
      addValues(field, clause.clause);
    } else {
      addPill(field, toPillValue(clause));
    }
  };

  switch (query.type) {
    case 'and':
    case 'or':
    case 'proximity':
    case 'near':
      query.clauses.forEach((clause) => collectLookups(clause, tab, lookups));
      break;
    case 'not':
      collectLookups(query.clause, tab, lookups);
      break;
    case 'not-in':
    case 'containing':
    case 'notcontaining':
      collectLookups(query.clause, tab, lookups);
      collectLookups(query.container, tab, lookups);
      break;
    case 'field':
      addValues(query.field, query.clause);
      break;
    case 'entity':
      addPill(query.field, toPillValue(query));
      break;
    default:
      break;
  }
  return lookups;
}

/**
 * The concepts of a pill, and with `narrower` the concepts below them that the texts are tagged
 * with (elasticsearch/thesaurus.server.ts). Only the text of the documents needs those: it has a
 * token per concept. The ways of a document or record have every concept above its own, so they
 * are searched by the concept alone.
 */
async function findConcepts(
  elastic: Client, narrower: boolean, roots: readonly string[] | undefined, key: string, value: PillValue,
): Promise<ResolvedConcepts> {
  // A pill whose id has no id of a concept in it (a hand-made one that ends in `/`) is no concept
  const ids = value.kind === 'record'
    ? [toRecordId(value.id).localId].filter(Boolean)
    : await cached(`conceptIds|${key}`, () => findConceptIds(elastic, roots, value));
  return { ids, withNarrower: narrower && ids.length > 0 ? findTaggedWithBelow(await getThesaurus(elastic), ids) : ids };
}

// The concepts with this label, at or below the roots of the field. A concept whose label is
// exactly the text goes before concepts that only have the text in a longer label: `koopman` is
// the merchant, not also every "koopman van …"
async function findConceptIds(elastic: Client, roots: readonly string[] | undefined, value: Extract<PillValue, { kind: 'text' }>): Promise<string[]> {
  const named = toNameQuery(thesaurus, value);
  const hits = await findAll<{ title?: string[] }>(elastic, {
    index: thesaurus,
    _source: ['title'],
    query: roots ? { bool: { must: [named], filter: [atOrBelowConcepts(roots)] } } : named,
  }, maxConcepts, value);
  const concepts = hits.map((hit) => ({
    id: toRecordId(hit._id!).localId,
    labels: (hit._source?.title ?? []).map(normalize),
  }));
  const exact = concepts.filter(({ labels }) => labels.includes(normalize(value.text)));
  return (exact.length > 0 && !value.pattern ? exact : concepts).map(({ id }) => id);
}

// The records of a picked record or of a name: the record itself by its id, or every record with
// the name. More records with the name than a search looks up is a failure with a message for
// the user, and not a search with the first of them
function findRecords<Source>(elastic: Client, index: RecordIndex, source: string[], value: PillValue): Promise<SearchHit<Source>[]> {
  const query = value.kind === 'record' ? { ids: { values: toDocumentIds(value.id) } } : toNameQuery(index, value);
  return findAll<Source>(elastic, { index, _source: source, query }, maxRecords, value);
}

async function findAll<Source>(
  elastic: Client, request: { index: string; _source: string[]; query: QueryDslQueryContainer }, most: number, value: PillValue,
): Promise<SearchHit<Source>[]> {
  const found = await elastic.search<Source>({ ...request, size: most, track_total_hits: true });
  // What a part of the index did not answer is not all of the names, and is kept for an hour
  failIfNotWhole(found);
  const { hits } = found;
  const total = typeof hits.total === 'number' ? hits.total : hits.total?.value ?? hits.hits.length;
  if (total > most && value.kind === 'text') {
    throw new Error(toTooManyMessage(value.pattern ?? value.text, total, most));
  }
  return hits.hits;
}

// Every spelling of a picked record
async function findNames(elastic: Client, index: RecordIndex, value: PillValue): Promise<string[]> {
  const hits = await findRecords<{ title?: string[] }>(elastic, index, ['title'], value);
  const names = hits.flatMap((hit) => hit._source?.title ?? []);
  // A record that is not in the index is searched by the name it was picked or written with
  const fallback = value.kind === 'record' ? value.label : value.text;
  return names.length > 0 ? [...new Set(names)].slice(0, maxNames) : [fallback];
}

// How other records name the picked record, or the records with a name
async function findReferences(elastic: Client, index: RecordIndex, value: PillValue): Promise<RecordReference[]> {
  // A place that the gazetteer does not have is no record: it is named by its address elsewhere
  if (value.kind === 'record' && !isOwnRecord(value.id)) {
    return [{ id: value.id, localId: value.id, identifiers: [] }];
  }
  const hits = await findRecords<{ identifier?: string[] }>(elastic, index, ['identifier'], value);
  const references = hits.map((hit): RecordReference => {
    const { documentId, localId } = toRecordId(hit._id!);
    return { id: documentId, localId, identifiers: (hit._source?.identifier ?? []).filter((identifier) => identifier !== localId) };
  });
  // A picked record that is not in the index is still named by its id, when it has one
  if (references.length === 0 && value.kind === 'record') {
    return toDocumentIds(value.id).map((documentId) => ({ id: documentId, localId: toRecordId(value.id).localId, identifiers: [] }));
  }
  return references;
}

// The records that the picked record, or the records with a name, name in a field: the places of
// a polity, by their id in their index. The field holds ways, of which the last level is the record
async function findNamed(elastic: Client, index: RecordIndex, field: string, value: PillValue): Promise<string[]> {
  const hits = await findRecords<Record<string, string[] | undefined>>(elastic, index, [field], value);
  return [...new Set(hits.flatMap((hit) => hit._source?.[field] ?? []).map(toLastLevel))];
}

// The values of a field whose label has the text. The field holds the ids of records of the
// thesaurus that are no concepts, a scheme or a collection: their labels are read from the thesaurus
async function findLabelledValues(elastic: Client, index: string, field: string, text: string): Promise<string[]> {
  // A text without a word (only wildcards) is no label to look for
  if (!isFilterText(text)) {
    return [];
  }
  const result = await elastic.search({ index, size: 0, aggs: { values: { terms: { field, size: maxLabelledValues } } } });
  const buckets = (result.aggregations?.values as AggregationsStringTermsAggregate | undefined)?.buckets as AggregationsStringTermsBucket[] | undefined;
  const values = (buckets ?? []).map((bucket) => bucket.key as string);
  const labels = values.length > 0 ? await findSchemeLabels(values) : new Map<string, string>();
  return values.filter((value) => hasText(labels.get(value) ?? '', text));
}

// The records or concepts of an index with the text in a name, or with a name that fits the
// wildcard pattern. A name is a label or spelling (`title`), and for an index with other names
// by which its records are found (the rulers of a polity) one of those
function toNameQuery(index: string, value: Extract<PillValue, { kind: 'text' }>): QueryDslQueryContainer {
  const alsoNamed = Object.values(tabDefinitions).find((tab) => tab.index === index)?.alsoNamed;
  const queries = ['title', ...(alsoNamed ? [alsoNamed] : [])].map((field): QueryDslQueryContainer => (value.pattern
    ? { wildcard: { [field]: { value: value.pattern.toLowerCase() } } }
    : { match_phrase: { [field]: value.text } }));
  return queries.length === 1 ? queries[0] : { bool: { should: queries, minimum_should_match: 1 } };
}

const normalize = (text: string) => text.trim().toLowerCase();

// What was looked up is kept for an hour: the indexes change, but not often
const cached = createTimedCache({ maxAge: oneHour, maxEntries: 2000, maxKeyLength: 200 });
