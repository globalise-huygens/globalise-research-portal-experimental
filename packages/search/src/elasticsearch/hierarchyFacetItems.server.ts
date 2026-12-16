import { z } from 'zod';
import { createServerFn } from '@tanstack/react-start';
import { AggregationsStringTermsAggregate, AggregationsStringTermsBucket } from '@elastic/elasticsearch/lib/api/types';
import { toJsonResponse, stringifyTyped, type JsonString } from '../utils/toJsonResponse.ts';
import elastic from './client.server';
import { describeConcepts, type ShownValue } from './describeValues';
import { getPathLabel } from './labels.server';
import { createTimedCache, oneHour } from './timedCache';
import { validateFacets, getSearchQuery, GlobaliseSearchStateSchema } from './elastic.server';
import type { FacetItem } from './facetItems';
import { failIfNotWhole, searchTimeout, toTimeoutMessage } from './searchMessages';
import { findFacet, type HierarchyFacet } from '../fields/facets';
import { maxLevels } from '../hierarchy/pathQueries';
import { indexKeys, indices } from '../indices';
import { toHierarchyFacetTree } from './toHierarchyFacetTree';

type HierarchyFacetItemsRequest = z.infer<typeof HierarchyFacetItemsRequestSchema>;

const HierarchyFacetItemsRequestSchema = GlobaliseSearchStateSchema.extend({
  index: z.enum(indexKeys),
  key: z.string(),
}).superRefine((data, ctx) => {
  validateFacets(data, ctx);
  if (findFacet(data.index, data.key)?.type !== 'hierarchy') {
    ctx.addIssue({ code: 'custom', path: ['key'], message: `Unknown hierarchy facet '${data.key}' for index '${data.index}'` });
  }
});

// The tree of a facet, and whether it has all of its labels
type Tree = { items: JsonString<FacetItem[]>; isLabelled: boolean };

// The tree without a search is the same for every visitor. It is kept for an hour and not for as
// long as the server runs: the index and the labels of the thesaurus change
const cached = createTimedCache({ maxAge: oneHour, maxEntries: 20, maxKeyLength: 100 });

const hierarchyFacetItems = createServerFn({ method: 'POST' })
  .validator(HierarchyFacetItemsRequestSchema)
  .handler(async ({ data }) => {
    const isSearch = Boolean(data.query) || Object.keys(data.facets ?? {}).length > 0;
    // A tree without all of its labels is shown, but not kept: the next visitor asks again
    const { items } = isSearch
      ? await getTree(data)
      : await cached(`${data.index}:${data.key}`, () => getTree(data), ({ isLabelled }) => isLabelled);
    return toJsonResponse(items);
  });

// Use JSON.stringify to serialize large amounts of data:
async function getTree(data: HierarchyFacetItemsRequest): Promise<Tree> {
  const { items, isLabelled } = await getHierarchyFacetItems(data);
  return { items: stringifyTyped(items), isLabelled };
}

// The levels that are concepts have the label of their record in the thesaurus, as the concepts of
// the other tabs have, and its other labels to be found by. The file of labels (labels.server.ts)
// is that of the archive: it has a Dutch label for some document types, and none for others.
// A concept keeps that label when the thesaurus has none for it, or can't be read: the answer
// says whether every concept has the label of its record
async function labelConcepts(tree: FacetItem[]): Promise<boolean> {
  const items = flatten(tree);
  const concepts = await describeConcepts(elastic, items.map(({ id }) => id)).catch((error: unknown) => {
    console.warn('The thesaurus is unavailable: the concepts of a filter are shown without its labels.', error);
    return new Map<string, ShownValue>();
  });
  for (const item of items) {
    const { label, names } = concepts.get(item.id) ?? {};
    if (label) {
      item.label = label;
      item.names = names && [...names];
    }
  }
  return items.every((item) => concepts.get(item.id)?.label);
}

const flatten = (items: FacetItem[]): FacetItem[] => items.flatMap((item) => [item, ...flatten(item.children ?? [])]);

async function getHierarchyFacetItems(data: HierarchyFacetItemsRequest): Promise<{ items: FacetItem[]; isLabelled: boolean }> {
  const index = indices[data.index];
  const { tree: field, ofConcepts } = findFacet(data.index, data.key) as HierarchyFacet;
  const result = await elastic.search({
    index: index.esIndex,
    size: 0,
    aggs: {
      items: {
        terms: {
          field,
          // Every level: the archive has 8,451 of them, and a tree that is cut says so nowhere
          size: maxLevels,
          order: {
            _count: 'desc',
          },
        },
      },
    },
    timeout: searchTimeout,
    query: await getSearchQuery(elastic, index, data.query, { selected: data.facets, expansions: data.queryExpansions }) ?? undefined,
  });
  if (result.timed_out) {
    throw new Error(toTimeoutMessage(data.query));
  }
  failIfNotWhole(result);

  const buckets = (result.aggregations?.items as AggregationsStringTermsAggregate)
    ?.buckets as AggregationsStringTermsBucket[] | undefined;
  const tree = toHierarchyFacetTree(buckets ?? [], getPathLabel);
  return { items: tree, isLabelled: ofConcepts ? await labelConcepts(tree) : true };
}

export default hierarchyFacetItems;
