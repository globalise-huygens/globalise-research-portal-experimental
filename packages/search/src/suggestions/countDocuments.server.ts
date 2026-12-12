import { parseSearchQuery } from '../fields/parseSearchQuery';
import type { Client } from '@elastic/elasticsearch';
import { searchTogether, toTotal } from '../elasticsearch/requestSize.server';
import { createTimedCache, oneHour } from '../elasticsearch/timedCache';
import { documentsIndex } from '../fields/tabs';
import compileQuery from '../indices/documents/compileQuery.server';
import resolveQuery from '../indices/resolveQuery.server';


const cached = createTimedCache({ maxAge: oneHour, maxEntries: 5000, maxKeyLength: 300 });

/**
 * How many documents each query finds: a pill as it is written, `@{person|…|…}` or `event:Payment`.
 * The queries are compiled as the search compiles them, so the number is what picking the
 * suggestion will find. A text that is no query counts as 0, and so does a search that is too
 * large for the search server. A lookup or a search that fails is a failure of all of them: no
 * number is kept as 0 then.
 */
export default function countDocuments(elastic: Client, sources: readonly string[]): Promise<number[]> {
  // The queries that are not counted yet join one request, which is sent when all have joined
  const uncounted: string[] = [];
  let counted: Promise<number[]> | undefined;

  return Promise.all(sources.map((source) => cached(source, async () => {
    const position = uncounted.push(source) - 1;
    await Promise.resolve();
    counted ??= countAll(elastic, uncounted);
    return (await counted)[position];
  })));
}

async function countAll(elastic: Client, sources: string[]): Promise<number[]> {
  const queries = await Promise.all(sources.map(async (source) => {
    const { query } = parseSearchQuery(source);
    return query ? compileQuery(query, { resolved: await resolveQuery(elastic, query) }) : null;
  }));
  const countable = queries.flatMap((query, index) => (query ? [{ query, index }] : []));
  if (countable.length === 0) {
    return sources.map(() => 0);
  }
  const responses = await searchTogether(elastic, countable.map(({ query }) => [{ index: documentsIndex }, { size: 0, track_total_hits: true, query }]));
  const counts = sources.map(() => 0);
  countable.forEach(({ index }, position) => {
    counts[index] = toTotal(responses[position]);
  });
  return counts;
}
