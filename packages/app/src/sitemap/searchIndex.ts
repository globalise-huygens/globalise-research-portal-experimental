// The search index that the portal searches: the records, documents and inventories of the sitemap
const search = 'https://search.globalise.nl';
// As many records as one request lists
const pageSize = 10_000;

type Hits<T> = { hits: { hits: { _source: T; sort: unknown[] }[] } };
type Buckets = { aggregations: { values: { buckets: { key: string }[] } } };

async function ask<Answer>(index: string, body: object): Promise<Answer> {
  const response = await fetch(`${search}/${index}/_search`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`The index ${index} could not be asked: ${response.status}`);
  }
  return await response.json() as Answer;
}

/** The values of a keyword field of every record of an index, in the order of that field */
export async function* listValues(index: string, field: string): AsyncGenerator<string> {
  let after: unknown[] | undefined;
  while (true) {
    const { hits } = await ask<Hits<Record<string, string>>>(index, {
      size: pageSize, _source: [field], sort: [{ [field]: 'asc' }], search_after: after,
    });
    if (hits.hits.length === 0) {
      return;
    }
    for (const { _source } of hits.hits) {
      yield _source[field];
    }
    after = hits.hits.at(-1)?.sort;
  }
}

/** The distinct values of a keyword field of an index: at most 100,000, enough for inventory numbers */
export async function listDistinct(index: string, field: string): Promise<string[]> {
  const { aggregations } = await ask<Buckets>(index, {
    size: 0, aggs: { values: { terms: { field, size: 100_000 } } },
  });
  return aggregations.values.buckets.map(({ key }) => key);
}
