import { type Ref, useCallback, useImperativeHandle, useMemo, useState } from 'react';
import { useSearchFacet } from '@knaw-huc/faceted-search-react';
import { defaultTab } from './fields/tabs';
import readQuery, { type ReadOptions } from './indices/documents/readQuery';
import { useTermSelection } from './queryExpansion/TermSelectionProvider';
import getQueryErrors from './utils/getQueryErrors';
import { useActiveIndex } from './utils/useActiveIndex';
import { useDebounced } from './utils/useDebounced';
import classes from './QueryReading.module.css';
import { parseSearchQuery } from './fields/parseSearchQuery';

export type QueryReadingRef = {
  // Reads this text of the search bar
  read: (source: string) => void;
};

// How long after the last key the line follows the bar
const readingDelay = 200;

/**
 * The query of the search bar in a sentence, under the bar: how the bar understood what is in it
 * (glob-portal-infomodel#122, section 2.3). It reads how the documents are searched, so it is
 * there on the Documents tab; a query with an error is not searched, and not read.
 *
 * The line starts with the query of the page, and follows the bar from then on: a moment after
 * the last key, and an emptied bar at once. A word that is searched with spelling variants says
 * how many: the selected ones of the search that was run, so a word that is still being typed
 * has none yet.
 */
export default function QueryReading({ id, ref }: { id: string; ref: Ref<QueryReadingRef> }) {
  const activeIndex = useActiveIndex();
  const { query } = useSearchFacet();
  const [source, setSource] = useState(query ?? '');
  useImperativeHandle(ref, () => ({ read: setSource }), []);
  const settledSource = useDebounced(source, readingDelay, '');
  const { selectedExpansions } = useTermSelection();
  const countVariants = useCallback((word: string) => {
    const variants = Object.entries(selectedExpansions ?? {}).find(([term]) => term.toLowerCase() === word.toLowerCase())?.[1] ?? [];
    return new Set(variants.map((variant) => variant.toLowerCase())).size;
  }, [selectedExpansions]);
  const reading = useMemo(() => toReading(settledSource, { countVariants }), [settledSource, countVariants]);

  // Always there, so that the search bar can refer to it
  return (
    <p id={id} className={classes.queryReading} data-test="query-reading">
      {activeIndex === defaultTab && reading}
    </p>
  );
}

function toReading(source: string, options: ReadOptions): string {
  if (getQueryErrors(source).length > 0) {
    return '';
  }
  return readQuery(parseSearchQuery(source).query ?? undefined, options);
}
