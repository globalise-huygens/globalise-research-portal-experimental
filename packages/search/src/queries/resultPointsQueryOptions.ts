import { queryOptions } from '@tanstack/react-query';
import { withoutFacet } from '../elasticsearch/facetFilters';
import resultPoints from '../elasticsearch/resultPoints.server';
import { tabDefinitions } from '../fields/tabs';
import type { GlobaliseSearchState } from '../utils/getSearchState';
import type { IndexKey } from '../indices';
import { askedWithinTimeLimit, withinTimeLimit } from './withinTimeLimit';

/**
 * The places of the results of a search on a tab, for the globe. As the place filter that the
 * globe sets lists them: for the query and the other filters, without the places that are
 * selected in that filter itself, so that the places that can be added to them stay on the globe
 */
export default function resultPointsQueryOptions(index: IndexKey, state: GlobaliseSearchState) {
  const others = withoutFacet(state.facets, tabDefinitions[index].globe ?? '');
  // No other filter is no filter at all: the same request as before a place was selected, so
  // that the globe is not asked for and turned again after a click on it
  const facets = others && Object.keys(others).length > 0 ? others : undefined;
  return queryOptions({
    queryKey: [...resultPointsQueryKey(index), state.query, facets, state.queryExpansions],
    staleTime: 1000 * 60 * 5, // 5 minutes
    ...askedWithinTimeLimit,
    queryFn: () => withinTimeLimit((signal) => resultPoints({
      data: { index, query: state.query, facets, queryExpansions: state.queryExpansions },
      signal,
    })),
  });
}

export const resultPointsQueryKey = (index: IndexKey) => ['resultPoints', index];
