import type { Client } from '@elastic/elasticsearch';
import type { AggregationsStringTermsAggregate, AggregationsStringTermsBucket } from '@elastic/elasticsearch/lib/api/types';
import { escapePattern } from '@knaw-huc/searchfield';
import { countParts, hasPart } from '../elasticsearch/joinedValues';
import { isWrittenByName, toLanguageName } from '../fields/languages';
import { documentsIndex } from '../fields/tabs';
import countDocuments from './countDocuments.server';
import { toNameQuery } from './nameQuery';
import { toFieldText } from './pillText';
import type { FoundSuggestion } from './suggestionTypes';

/** The titles of documents with a word that starts with the text, each once, with how many documents have it */
export async function findTitles(elastic: Client, field: string, text: string, size: number): Promise<FoundSuggestion[]> {
  const result = await elastic.search<{ title?: string }>({
    index: documentsIndex,
    size: size * 4,
    _source: ['title'],
    query: toNameQuery(text),
  });
  const titles = [...new Set(result.hits.hits.flatMap((hit) => hit._source?.title ?? []))].slice(0, size);
  const counts = await countDocuments(elastic, titles.map((title) => toFieldText(field, title)));
  return titles.map((title, position) => ({ field, id: title, label: title, value: title, documents: counts[position] }));
}

/**
 * The values of a field of the documents that start with the text, the most used first. With a
 * `separator` the field joins values (`Batavia,Surat`): then its parts are the values
 */
export async function findValues(
  elastic: Client,
  field: string,
  { field: esField, separator }: { field: string; separator?: string },
  text: string,
  size: number,
): Promise<FoundSuggestion[]> {
  const startsWithText = `${escapePattern(text)}*`;
  const result = await elastic.search({
    index: documentsIndex,
    size: 0,
    query: separator === undefined
      ? { prefix: { [esField]: { value: text, case_insensitive: true } } }
      : hasPart(esField, startsWithText, separator, { isPattern: true }),
    aggs: { values: { terms: { field: esField, size: 200 } } },
  });
  const buckets = (result.aggregations?.values as AggregationsStringTermsAggregate | undefined)?.buckets as AggregationsStringTermsBucket[] | undefined;
  const values = (buckets ?? []).map((bucket) => ({ value: bucket.key as string, count: bucket.doc_count }));
  // A document can have more values than the one that starts with the text
  return (separator === undefined ? values : countParts(values, separator))
    .filter(({ value }) => value.toLowerCase().startsWith(text.toLowerCase()))
    .sort((a, b) => b.count - a.count)
    .slice(0, size)
    .map(({ value, count }) => ({ field, id: value, label: value, value, documents: count }));
}

// More languages than the documents have
const maxLanguages = 200;

/**
 * The languages of the documents whose English name or code starts with the text, the most used
 * first; all of them without a text. A language is written by its name (`language:French`), or
 * by its code where its name does not lead back to it.
 */
export async function findLanguages(elastic: Client, field: string, esField: string, text: string, size: number): Promise<FoundSuggestion[]> {
  const result = await elastic.search({
    index: documentsIndex,
    size: 0,
    aggs: { values: { terms: { field: esField, size: maxLanguages } } },
  });
  const buckets = (result.aggregations?.values as AggregationsStringTermsAggregate | undefined)?.buckets as AggregationsStringTermsBucket[] | undefined;
  const wanted = text.toLowerCase();
  return (buckets ?? [])
    .map((bucket) => ({ code: bucket.key as string, name: toLanguageName(bucket.key as string), count: bucket.doc_count }))
    .filter(({ code, name }) => name.toLowerCase().startsWith(wanted) || code.startsWith(wanted))
    .slice(0, size)
    .map(({ code, name, count }) => ({ field, id: code, label: name, value: isWrittenByName(code) ? name : code, documents: count }));
}
