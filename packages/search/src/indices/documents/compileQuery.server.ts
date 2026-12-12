import { escapePattern, type AnyQuery, type EntityQuery, type FieldQuery, type TreeQuery } from '@knaw-huc/searchfield';
import type { QueryDslIntervalsContainer, QueryDslQueryContainer } from '@elastic/elasticsearch/api/types';
import {
  anyEventTokens, type EntityClass, findAnnotationType, findEventToken, type RecordLink, toAnnotationToken, toClassToken,
  toConceptToken, toRecordToken,
} from '../../fields/annotationTypes';
import { type DocumentsSearch, findField, toFieldName } from '../../fields/fieldRegistry';
import { hasPart } from '../../elasticsearch/joinedValues';
import { overlapsYears } from '../../elasticsearch/yearRange';
import { anyTerm, boosted, distribute, hasWords, lower, lowerPattern, noMatch, oneOf, patternQuery, unmarked } from '../queryParts';
import { canSearchAny, isOwnRecord, toLookupKey, toPillValue, toRecordId, type PillValue } from '../pills';
import { nothingResolved, type ResolvedConcepts, type ResolvedQuery } from '../resolvedQuery';

export type CompileOptions = {
  // What the pills refer to in the reference data (resolveQuery.server.ts)
  resolved?: ResolvedQuery;
  // The selected spelling variants per plain word of the query
  expansions?: Record<string, string[]>;
};

type Query = QueryDslQueryContainer;
type Interval = QueryDslIntervalsContainer;

// Where a part of the query is searched: the field, and whether its plain words get their variants
type Scope = {
  field: string;
  expand: boolean;
};

const annotatedText = 'annotatedText';
const noConcepts: ResolvedConcepts = { ids: [], withNarrower: [] };

/**
 * Turns a query tree into an Elasticsearch query on the documents index. How a field is searched
 * comes from the field registry.
 *
 * The text with its annotations is in `annotatedText`. An annotation is indexed as tokens at the
 * position of each of its words (`nerClass:loc_name`, `place:GLOB2_894`, `events:Arriving`,
 * `thesaurus:<concept id>`; fields/annotationTypes.ts), so "inside a mention", "near" and NOT IN
 * are `intervals` queries on that one field.
 */
export default function compileQuery(query: TreeQuery, options: CompileOptions = {}): Query {
  return new Compiler(options).query(query, { field: annotatedText, expand: true });
}

class Compiler {
  private readonly resolved: ResolvedQuery;
  private readonly expansions: Map<string, string[]>;

  constructor({ resolved = nothingResolved, expansions = {} }: CompileOptions) {
    this.resolved = resolved;
    this.expansions = new Map(Object.entries(expansions).map(([term, variants]) => [term.toLowerCase(), variants]));
  }

  // How the registry says the documents search a field
  private searchOf(field: string): DocumentsSearch | undefined {
    return findField(field)?.search.documents;
  }

  query(query: TreeQuery, scope: Scope): Query {
    const { field } = scope;
    switch (query.type) {
      case 'and': {
        const clauses = query.clauses.filter(hasWords);
        return clauses.length > 0
          ? boosted({ bool: { must: clauses.map((clause) => this.query(clause, scope)) } }, query.boost)
          : noMatch;
      }
      case 'or':
        return boosted(oneOf(query.clauses.map((clause) => this.query(clause, scope))), query.boost);
      case 'not':
        return { bool: { must_not: [this.query(query.clause, scope)] } };
      // As a phrase: the index splits a word at a hyphen or another sign (`gouverneur-generaal`,
      // `p=r`), and its parts are to be found next to each other, not either of them
      case 'term':
        return oneOf([
          { match_phrase: { [field]: { query: query.value, boost: query.boost } } },
          ...this.variants(query.value, scope).map((variant) => ({ match_phrase: { [field]: { query: variant } } })),
        ]);
      // As written: a phrase in quotes has no variants, also when its words have them elsewhere in the query
      case 'phrase':
        return { match_phrase: { [field]: { query: query.value, slop: query.proximity, boost: query.boost } } };
      case 'regex':
      case 'prefix-wildcard':
      case 'wildcard':
      case 'fuzzy':
        return patternQuery(field, query);
      case 'field':
        return boosted(this.fieldQuery(query, scope), query.boost);
      case 'entity':
        return boosted(this.pickedQuery(query), query.boost);
      case 'any':
        return boosted(this.anyQuery(query), query.boost);
      case 'year': {
        const search = this.searchOf(query.field);
        return search?.by === 'years' ? overlapsYears(search.start, search.end, query.from, query.to) : noMatch;
      }
      case 'proximity':
      case 'near':
        return { intervals: { [field]: { ...this.interval(query, scope), boost: query.boost } } };
      case 'not-in':
        return { intervals: { [annotatedText]: { ...this.interval(query, scope), boost: query.boost } } };
      case 'containing':
      case 'notcontaining':
        // The earlier `containing(title, missive)`: the first argument is a metadata field
        if (query.container.type === 'term') {
          const inField = this.metadataQuery(query.container.value, query.clause);
          return query.type === 'containing' ? inField : { bool: { must_not: [inField] } };
        }
        return { intervals: { [annotatedText]: { ...this.interval(query, scope), boost: query.boost } } };
      default: {
        const unhandled: never = query;
        throw new Error(`Unsupported query type: ${String((unhandled as { type?: unknown }).type)}`);
      }
    }
  }

  // A part of the query as positions in the text, to be near other parts or inside an annotation
  interval(query: TreeQuery, scope: Scope): Interval {
    switch (query.type) {
      case 'term':
        return anyOf([phrase(query.value), ...this.variants(query.value, scope).map((variant) => phrase(variant))]);
      case 'phrase':
        return phrase(query.value, query.proximity);
      case 'prefix-wildcard':
        return { prefix: { prefix: lower(query.value) } };
      case 'wildcard':
        return { wildcard: { pattern: lower(query.value) } };
      case 'fuzzy':
        return { fuzzy: { term: lower(query.value), fuzziness: query.distance ?? 'AUTO' } };
      case 'regex':
        return { regexp: { pattern: lowerPattern(query.value) } };
      case 'or':
        return anyOf(query.clauses.map((clause) => this.interval(clause, scope)));
      case 'and': {
        const clauses = query.clauses.filter(hasWords);
        return clauses.length > 0
          ? { all_of: { intervals: clauses.map((clause) => this.interval(clause, scope)), ordered: false } }
          : nowhere;
      }
      case 'proximity':
      case 'near': {
        const clauses = query.clauses.filter(hasWords).flatMap((clause) => this.eachMention(clause)).map((clause) => this.interval(clause, scope));
        return clauses.length > 1
          ? { all_of: { intervals: clauses, max_gaps: query.distance, ordered: false } }
          : anyOf(clauses);
      }
      case 'field':
        return this.fieldInterval(query);
      case 'entity':
        return this.pickedInterval(query);
      case 'any':
        return this.anyInterval(query);
      // Variants of a word are not searched on either side of NOT IN
      case 'not-in':
        return outside(this.interval(query.clause, noVariants), this.interval(query.container, noVariants));
      case 'containing':
      case 'notcontaining': {
        if (query.container.type === 'term') {
          throw new Error(`Metadata field '${query.container.value}' is not supported inside near()`);
        }
        const container = this.interval(query.container, noVariants);
        const clause = this.interval(query.clause, noVariants);
        return query.type === 'containing' ? inside(clause, container) : outside(clause, container);
      }
      case 'not':
      case 'year':
        throw new Error(`'${query.type}' is not supported inside ( … )~N`);
      default: {
        const unhandled: never = query;
        throw new Error(`Unsupported query type: ${String((unhandled as { type?: unknown }).type)}`);
      }
    }
  }

  // Words of a field of mentions that all have to be found are a mention each. Near other things
  // (`(person:(jan pietersz) batavia)~5`) each of them is near: one stretch from the first to
  // the last of them would have no end
  private eachMention(clause: TreeQuery): TreeQuery[] {
    if (clause.type !== 'field' || clause.clause.type !== 'and' || this.searchOf(clause.field)?.by !== 'mention') {
      return [clause];
    }
    return clause.clause.clauses.filter(hasWords).flatMap((part) => this.eachMention({ ...clause, clause: part }));
  }

  private fieldQuery(query: FieldQuery, scope: Scope): Query {
    const search = this.searchOf(query.field);
    // A pill inside `translation:( … )` is reported by the parser: the translation has no annotations
    if (!search || scope.field !== annotatedText) {
      return noMatch;
    }

    const { clause } = query;
    switch (search.by) {
      // Words that all have to be found are each a mention of their own: the text has no mark
      // for where a mention starts and ends, so "in one mention" can't be asked
      case 'mention': {
        if (clause.type !== 'and') {
          return { intervals: { [annotatedText]: this.fieldInterval(query) } };
        }
        // Without a word among them (`person:(- -)`) there is nothing to find, as for words alone
        const parts = clause.clauses.filter(hasWords);
        return parts.length > 0 ? { bool: { must: parts.map((part) => this.fieldQuery({ ...query, clause: part }, scope)) } } : noMatch;
      }
      case 'link':
      case 'annotationType':
      case 'token':
        return { intervals: { [annotatedText]: this.fieldInterval(query) } };
      case 'concept':
        return distribute(clause, (value) => this.conceptQuery(query.field, search, value));
      case 'event':
        return distribute(clause, (value) => oneOf(eventTokensOf(value).map(tokenTerm)));
      case 'text':
      case 'keyword':
        return this.metadataQuery(query.field, clause);
      case 'translation':
        return this.query(clause, { field: search.field, expand: false });
      // `year:` is a query node of its own
      case 'years':
        return noMatch;
    }
  }

  // The value in a metadata field of the registry: a text or a keyword field of the index
  private metadataQuery(field: string, clause: TreeQuery): Query {
    const search = this.searchOf(toFieldName(field) ?? field);
    switch (search?.by) {
      case 'text':
        return this.query(clause, { field: search.field, expand: false });
      case 'keyword':
        return distribute(clause, (value) => keywordQuery(search, value));
      default:
        return noMatch;
    }
  }

  private fieldInterval({ field, clause }: FieldQuery): Interval {
    const search = this.searchOf(field);
    switch (search?.by) {
      case 'mention':
        return clause.type === 'entity' ? recordInterval(search, clause) : this.mentionInterval(clause, search.classes);
      case 'link':
        return anyOf(leaves(clause).flatMap((value) => this.linkedRecords(field, search, value)));
      case 'concept':
        return anyOf(leaves(clause).map((value) => this.conceptInterval(field, search, value)));
      case 'event':
        return anyOf(leaves(clause).flatMap(eventTokensOf).map(token));
      case 'annotationType':
        // By its name, which for a pill is its label, as the messages and the line under the bar read it
        return anyOf(leaves(clause).flatMap((value) => findAnnotationType(labelOf(value)) ?? []).map(toAnnotationToken).map(token));
      case 'token':
        return anyOf(leaves(clause).flatMap((value) => search.keys.map((key): Interval => (value.kind === 'text' && value.pattern
          ? { wildcard: { pattern: `${key}:${value.pattern}`, analyzer: 'keyword' } }
          : token(`${key}:${textOf(value)}`)))));
      // The translation is another text: the parser reports it inside ( … )~N and after NOT IN
      case 'translation':
        return nowhere;
      default:
        throw new Error(`'${field}:' is not in the text, so it is not supported inside ( … )~N or after NOT IN`);
    }
  }

  // A picked suggestion: a specific record or concept
  private pickedQuery(query: EntityQuery): Query {
    const search = query.field ? this.searchOf(query.field) : undefined;
    // A pill of a type that is no field is searched as text, as a field that is none is
    // (`foo:bar`): its label as words. The page says so (queryMessages.ts)
    if (!query.field || !search) {
      return { match_phrase: { [annotatedText]: { query: query.label } } };
    }
    if (search.by === 'concept') {
      return this.conceptQuery(query.field, search, toPillValue(query)!);
    }
    if (search.by === 'keyword') {
      // By its id where the index has one, as a part of the archive has; else by its label
      return search.picked
        ? { term: { [search.picked]: query.id } }
        : keywordQuery(search, toPillValue(query)!);
    }
    // A pill of a field whose suggestions are no pills (an event, a title; from a link that was
    // made by hand) is searched as the field with its label: `event:Arriving`, `title:"…"`
    if (search.by === 'text' || search.by === 'translation') {
      return { match_phrase: { [search.field]: { query: query.label } } };
    }
    if (search.by === 'years') {
      return noMatch;
    }
    if (search.by === 'event') {
      return this.fieldQuery({ type: 'field', field: query.field, clause: query, span: query.span }, { field: annotatedText, expand: true });
    }
    return { intervals: { [annotatedText]: this.pickedInterval(query) } };
  }

  private pickedInterval(query: EntityQuery): Interval {
    const search = query.field ? this.searchOf(query.field) : undefined;
    switch (search?.by) {
      case 'mention':
        return recordInterval(search, query);
      case 'link':
        return anyOf(this.linkedRecords(query.field!, search, toPillValue(query)!));
      case 'concept':
        return this.conceptInterval(query.field!, search, toPillValue(query)!);
      // As the field with the pill as its value: the token of an event or of an id
      case 'event':
      case 'annotationType':
      case 'token':
        return this.fieldInterval({ type: 'field', field: query.field!, clause: query, span: query.span });
      // A pill of a type that is no field: its label as words (`pickedQuery`)
      default:
        return phrase(query.label);
    }
  }

  /**
   * The value of a field of mentions, as words that are each tagged as one of the classes. The
   * words of a phrase follow each other and are each tagged: `place:"van batavia"` is not the
   * untagged *van* before a place. Words that all have to be found (`person:(jan pietersz)`) are
   * each tagged, wherever they are: the index has no mark for the start and the end of a mention.
   */
  private mentionInterval(clause: TreeQuery, classes: readonly EntityClass[]): Interval {
    const tagged = (words: Interval) => inside(words, classTokens(classes));
    switch (clause.type) {
      case 'term':
      case 'phrase': {
        // As the index splits them: at a space, and at a hyphen or another sign inside a word
        const words = clause.value.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((word) => tagged(phrase(word)));
        if (words.length === 0) {
          return nowhere;
        }
        const proximity = clause.type === 'phrase' ? clause.proximity : undefined;
        return words.length === 1
          ? words[0]
          : { all_of: { intervals: words, max_gaps: proximity ?? 0, ordered: proximity === undefined } };
      }
      case 'or':
        return anyOf(clause.clauses.map((part) => this.mentionInterval(part, classes)));
      case 'and':
        return { all_of: { intervals: clause.clauses.filter(hasWords).map((part) => this.mentionInterval(part, classes)), ordered: false } };
      case 'proximity':
      case 'near':
        return {
          all_of: { intervals: clause.clauses.filter(hasWords).map((part) => this.mentionInterval(part, classes)), max_gaps: clause.distance, ordered: false },
        };
      // A pill of a field of its own, between the brackets
      case 'entity':
        return this.pickedInterval(clause);
      // A word with a wildcard or a `~`: one word
      default:
        return tagged(this.interval(clause, noVariants));
    }
  }

  // Where the text is linked to the records of a field without a class of its own: to the picked
  // record, or to each of the records with the name that is written (resolveQuery.server.ts)
  private linkedRecords(field: string, { link }: Extract<DocumentsSearch, { by: 'link' }>, value: PillValue): Interval[] {
    if (value.kind === 'record') {
      return isOwnRecord(value.id) ? [linkToken(link, value.id)] : [];
    }
    return (this.resolved.records[toLookupKey(field, value)] ?? []).map(({ id }) => linkToken(link, id));
  }

  // Documents with the concept or a narrower one: by the paths of concept ids of the document, by
  // the concepts that the words of the text are linked to, which also mark where it is mentioned,
  // and for a value that is written by its words inside a mention of the classes of the field
  private conceptQuery(field: string, search: Extract<DocumentsSearch, { by: 'concept' }>, value: PillValue): Query {
    const { ids, withNarrower } = this.resolved.concepts[toLookupKey(field, value)] ?? noConcepts;
    const inPaths = (search.paths ?? []).flatMap((path) => ids.map((id) => ({ match_phrase: { [path]: id } })));
    const inText = search.inText && withNarrower.length > 0 ? [anyTerm(annotatedText, withNarrower.map(toConceptToken))] : [];
    const asWords = wordsInside(search, value);
    return oneOf([...inPaths, ...inText, ...(asWords ? [{ intervals: { [annotatedText]: asWords } }] : [])]);
  }

  // Where the text mentions the concept or a narrower one
  private conceptInterval(field: string, search: Extract<DocumentsSearch, { by: 'concept' }>, value: PillValue): Interval {
    if (!search.inText) {
      throw new Error(`'${field}:' is not in the text, so it is not supported inside ( … )~N or after NOT IN`);
    }
    const concepts = this.resolved.concepts[toLookupKey(field, value)]?.withNarrower ?? [];
    const asWords = wordsInside(search, value);
    return anyOf([...concepts.map(toConceptToken).map(token), ...(asWords ? [asWords] : [])]);
  }

  // `ship:*`: any annotation of the kind of the field, or any document with a value in the field
  private anyQuery(query: AnyQuery): Query {
    const search = this.searchOf(query.field);
    if (!search || !canSearchAny(search)) {
      return noMatch;
    }
    switch (search.by) {
      case 'text':
        return { exists: { field: search.field } };
      case 'keyword':
        // An empty value is no value
        return { bool: { must: [{ exists: { field: search.field } }], must_not: [{ term: { [search.field]: '' } }] } };
      case 'years':
        return { exists: { field: search.start } };
      // Any word: 1,090 documents have an empty translation, which the index counts as a value.
      // Not marked: the index would mark every word of the translation as a hit
      case 'translation':
        return unmarked({ wildcard: { [search.field]: { value: '*' } } });
      case 'concept':
        return search.classes
          ? oneOf(search.classes.map(toClassToken).map(tokenTerm))
          : oneOf((search.paths ?? []).map((path) => ({ exists: { field: path } })));
      default:
        return oneOf(anyTokens(search).map(tokenTerm));
    }
  }

  private anyInterval(query: AnyQuery): Interval {
    const search = this.searchOf(query.field);
    // The page says which "any" can't be searched (queryMessages.ts); the translation is another text
    if (!search || !canSearchAny(search) || search.by === 'translation') {
      return nowhere;
    }
    const tokens = anyTokens(search);
    if (tokens.length === 0) {
      throw new Error(`'${query.field}:*' is not in the text, so it is not supported inside ( … )~N or after NOT IN`);
    }
    return anyOf(tokens.map(token));
  }

  private variants(value: string, scope: Scope): string[] {
    return scope.expand ? this.expansions.get(value.toLowerCase()) ?? [] : [];
  }
}

const noVariants: Scope = { field: annotatedText, expand: false };

// The values in the value of a field, where each of them is enough: `event:(Payment OR Purchase)`
function leaves(clause: TreeQuery): PillValue[] {
  if (clause.type === 'or' || clause.type === 'and') {
    return clause.clauses.flatMap(leaves);
  }
  const value = toPillValue(clause);
  return value ? [value] : [];
}

const textOf = (value: PillValue) => (value.kind === 'record' ? toRecordId(value.id).localId : value.text);

// Where the text is linked to a record, by the id of the record
const linkToken = (link: RecordLink, id: string): Interval => token(toRecordToken(link, toRecordId(id).localId));

/**
 * A picked record: the words that the index links to it, whatever they are tagged as. These are
 * the mentions that the object card of the record lists, so the search and the card agree. Not
 * the spellings of its record: a name as words is a search of its own (`person:"…"`). A field
 * for one class of mentions (`origin:`) keeps to the links on that class. What is no record of
 * ours (a place outside the gazetteer) is linked nowhere.
 */
function recordInterval({ classes, link, linkedInClasses }: Extract<DocumentsSearch, { by: 'mention' }>, record: EntityQuery): Interval {
  if (!link || !isOwnRecord(record.id)) {
    return nowhere;
  }
  const linked = linkToken(link, record.id);
  return linkedInClasses ? inside(linked, classTokens(classes)) : linked;
}
const labelOf = (value: PillValue) => (value.kind === 'record' ? value.label : value.text);

// The token of the event class or category that a value names; none for another value
function eventTokensOf(value: PillValue): string[] {
  const eventToken = findEventToken(labelOf(value));
  return eventToken ? [eventToken] : [];
}

// The tokens that "any …" of a field stands for: those of its classes, or of every event
function anyTokens(search: DocumentsSearch): string[] {
  switch (search.by) {
    case 'mention':
      return search.classes.map(toClassToken);
    case 'concept':
      return (search.classes ?? []).map(toClassToken);
    case 'event':
      return anyEventTokens;
    default:
      return [];
  }
}

// A value that is written, as words inside a mention of the classes of a concept field: a mention
// that is linked to no concept, or to one with another label. Not for a picked concept, which is
// its concept alone
function wordsInside({ classes }: Extract<DocumentsSearch, { by: 'concept' }>, value: PillValue): Interval | undefined {
  if (!classes || value.kind !== 'text') {
    return undefined;
  }
  const words: Interval = value.pattern ? { wildcard: { pattern: lower(value.pattern) } } : phrase(value.text);
  return inside(words, classTokens(classes));
}

function keywordQuery(
  { field, match, toValue = (written) => written, toValues, separator }: Extract<DocumentsSearch, { by: 'keyword' }>,
  value: PillValue,
): Query {
  const pattern = value.kind === 'text' ? value.pattern : undefined;
  if (separator !== undefined) {
    return hasPart(field, pattern ?? toValue(labelOf(value)), separator, { isPattern: pattern !== undefined });
  }
  if (pattern) {
    // What is written can be another text than the field holds (the name of a language for its
    // code): then the pattern is also for what is written, and finds the values that go with it
    const written = toValues?.(pattern) ?? [];
    return oneOf([
      ...(written.length > 0 ? [{ terms: { [field]: written } }] : []),
      { wildcard: { [field]: { value: pattern, case_insensitive: true } } },
    ]);
  }
  const text = toValue(labelOf(value));
  return match === 'contains'
    ? { wildcard: { [field]: { value: `*${escapePattern(text)}*`, case_insensitive: true } } }
    : { term: { [field]: { value: text, case_insensitive: true } } };
}

const tokenTerm = (value: string): Query => ({ term: { [annotatedText]: { value } } });

// An annotation token, which is one exact token in the text
const token = (value: string): Interval => ({ match: { query: value, analyzer: 'keyword' } });
// Where the text is tagged as one of the classes
const classTokens = (classes: readonly EntityClass[]): Interval => anyOf(classes.map(toClassToken).map(token));

// A token that no text has
const nowhere = token('ner:');

function anyOf(intervals: Interval[]): Interval {
  if (intervals.length === 0) {
    return nowhere;
  }
  return intervals.length === 1 ? intervals[0] : { any_of: { intervals } };
}

// Intervals have no phrase of their own: every word, in order, with nothing in between.
// With a proximity the words may be that far apart, in any order
function phrase(value: string, proximity?: number): Interval {
  return { match: { query: value, max_gaps: proximity ?? 0, ordered: proximity === undefined } };
}

const inside = (clause: Interval, container: Interval): Interval =>
  ({ all_of: { intervals: [clause], filter: { overlapping: container } } });

const outside = (clause: Interval, container: Interval): Interval =>
  ({ all_of: { intervals: [clause], filter: { not_overlapping: container } } });
