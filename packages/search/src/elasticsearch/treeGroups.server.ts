import type { Client } from '@elastic/elasticsearch';
import type { AggregationsStringTermsAggregate, AggregationsStringTermsBucket } from '@elastic/elasticsearch/lib/api/types';
import type { RecordTreeFacet } from '../fields/facets';
import { toTextField } from '../hierarchy/paths';
import type { TreeGroups } from '../hierarchy/recordTree';
import { failIfNotWhole } from './searchMessages';
import { createTimedCache, oneHour } from './timedCache';

// More tops than a tree has: the thesaurus has some hundred top concepts
const maxTops = 1000;
// A way of one level: a top of the tree
const oneLevel = '[^|]+';

const kept = createTimedCache({ maxAge: oneHour, maxEntries: 20, maxKeyLength: 200 });

/**
 * Which groups the tops of a tree are in, in the index as a whole: the schemes of the thesaurus
 * with their top concepts. The ways of the index start at a top and don't have its group, so the
 * tops are read from the ways, and the groups of each from its own record. Kept for an hour: it
 * is the same for every search.
 */
export function getTreeGroups(elastic: Client, index: string, { field, groups }: RecordTreeFacet): Promise<TreeGroups> {
  const groupField = toTextField(groups?.field ?? '');
  return kept(`${index}|${field}|${groupField}`, async () => {
    const found = await elastic.search({ index, size: 0, aggs: { tops: { terms: { field, include: oneLevel, size: maxTops } } } });
    // Kept for an hour: not the tops of a part of the index
    failIfNotWhole(found);
    const buckets = (found.aggregations?.tops as AggregationsStringTermsAggregate).buckets as AggregationsStringTermsBucket[];
    const tops = buckets.map((bucket) => bucket.key as string);
    if (tops.length === 0) {
      return { groupsOf: new Map() };
    }
    // A top is named in a way by the id of its record in the index
    const records = await elastic.search<Record<string, string[] | undefined>>({
      index, size: tops.length, _source: [groupField], query: { ids: { values: tops } },
    });
    failIfNotWhole(records);
    return { groupsOf: new Map(records.hits.hits.map((hit) => [hit._id!, hit._source?.[groupField] ?? []])) };
  });
}
