import { z } from 'zod';
import { createServerFn } from '@tanstack/react-start';
import type { AggregationsStringTermsAggregate, AggregationsStringTermsBucket } from '@elastic/elasticsearch/lib/api/types';
import elastic from './client.server';
import { locateValues } from './describeValues';
import { countParts } from './joinedValues';
import { validateFacets, getSearchQuery, GlobaliseSearchStateSchema } from './elastic.server';
import { failIfNotWhole, searchTimeout, toTimeoutMessage } from './searchMessages';
import { findFacet } from '../fields/facets';
import { tabDefinitions } from '../fields/tabs';
import { maxLevels } from '../hierarchy/pathQueries';
import { toLastLevel } from '../hierarchy/paths';
import { indexKeys, indices } from '../indices';
import { toSettlementPlace } from '../places/settlementPlaces';

/**
 * A place on the globe: the value of the facet that it is, its label, where it is, the address of
 * its record when it has one, and its number of results, which is the size of its dot
 */
export type ResultPoint = [value: string, label: string, longitude: number, latitude: number, uri?: string, count?: number];

const ResultPointsRequestSchema = GlobaliseSearchStateSchema.extend({
  index: z.enum(indexKeys),
}).superRefine((data, ctx) => {
  validateFacets(data, ctx);
  if (!toGlobeFacet(data.index)) {
    ctx.addIssue({ code: 'custom', path: ['index'], message: `The tab '${data.index}' has no globe` });
  }
});

// The facet of places that the globe of a tab shows and sets: a list of places, or a tree of them
function toGlobeFacet(index: z.infer<typeof ResultPointsRequestSchema>['index']) {
  const facet = findFacet(index, tabDefinitions[index].globe ?? '');
  return facet?.type === 'terms' || facet?.type === 'recordTree' ? facet : undefined;
}

/**
 * The places of the results of a search, for the globe next to them: the values of the place facet
 * of the tab that the results have, with the query and the filters that the request gives (those
 * of the list, but for the place facet itself: queries/resultPointsQueryOptions.ts), as far as
 * they have coordinates, each with its number of results. Of a tree every level is a place: a dot
 * is the place with all below it, as its row in the facet is. A place with two ways to it is one
 * dot, with the first of them.
 */
const resultPoints = createServerFn({ method: 'POST' })
  .validator(ResultPointsRequestSchema)
  .handler(async ({ data }): Promise<ResultPoint[]> => {
    const index = indices[data.index];
    const facet = toGlobeFacet(data.index)!;

    const result = await elastic.search({
      index: index.esIndex,
      size: 0,
      timeout: searchTimeout,
      query: await getSearchQuery(elastic, index, data.query, { selected: data.facets, expansions: data.queryExpansions }) ?? undefined,
      aggs: { places: { terms: { field: facet.field, size: maxLevels } } },
    });
    if (result.timed_out) {
      throw new Error(toTimeoutMessage(data.query));
    }
    failIfNotWhole(result);

    const buckets = (result.aggregations?.places as AggregationsStringTermsAggregate).buckets as AggregationsStringTermsBucket[];
    if (facet.type === 'terms' && facet.separator !== undefined) {
      return locateSettlements(countParts(buckets.map((bucket) => ({ value: bucket.key as string, count: bucket.doc_count })), facet.separator));
    }
    // The results of a place are those of the way to it. A place with two ways to it has the same
    // results at both, as they name it by both: the most of them, for a way that a filter cut short
    const found = new Map<string, { value: string; count: number }>();
    for (const { key, doc_count: count } of buckets) {
      const place = toLastLevel(key as string);
      const known = found.get(place);
      found.set(place, { value: known?.value ?? key as string, count: Math.max(known?.count ?? 0, count) });
    }
    const located = await locateValues(elastic, [...found.keys()]);
    return [...located].map(([place, { label, point, uri }]): ResultPoint =>
      [found.get(place)!.value, label, ...point, uri, found.get(place)!.count]);
  });

// The settlements of the documents, each at its place (places/settlementPlaces.ts), with its
// number of documents. The value of a dot is the name of the settlement: what its filter lists
async function locateSettlements(counted: { value: string; count: number }[]): Promise<ResultPoint[]> {
  const settlements = counted.flatMap(({ value, count }) => {
    const place = toSettlementPlace(value);
    return place ? [{ settlement: value, place, count }] : [];
  });
  const located = await locateValues(elastic, settlements.map(({ place }) => place));
  return settlements.flatMap(({ settlement, place, count }): ResultPoint[] => {
    const found = located.get(place);
    return found ? [[settlement, settlement, ...found.point, found.uri, count]] : [];
  });
}

export default resultPoints;
