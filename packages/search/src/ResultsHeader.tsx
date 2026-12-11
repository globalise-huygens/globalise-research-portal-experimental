import { useMemo } from 'react';
import { useSearchFacet } from '@knaw-huc/faceted-search-react';
import { defaultTab } from './fields/tabs';
import { useActiveIndex } from './utils/useActiveIndex';
import { getQueryMessages } from './indices/documents/queryMessages';
import classes from './ResultsHeader.module.css';
import { parseSearchQuery } from './fields/parseSearchQuery';

/** Under the bar, above the tabs: what is to be known about how the documents are searched */
export default function ResultsHeader() {
  const { query } = useSearchFacet();
  const activeIndex = useActiveIndex();
  const { notices } = useMemo(
    () => getQueryMessages(parseSearchQuery(query ?? '').query ?? undefined),
    [query],
  );

  return (
    // The status is the part that is always there: a screen reader says a text that comes into
    // it, and often not one that comes onto the page with its role
    <div className={classes.resultsHeader} role="status">
      {/* The notices are about how the documents are searched */}
      {activeIndex === defaultTab && notices.map((notice) =>
        <p key={notice} className={classes.notice} data-test="query-notice">{notice}</p>)}
    </div>
  );
}
