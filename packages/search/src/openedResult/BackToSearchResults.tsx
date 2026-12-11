import { ManifestBackButton } from '@globalise/manifest';
import { useNavigate } from '@globalise/router';
import { useOpenedSearchHref } from './openedResult';

/**
 * The way back from the viewer to the search results, for the start of its bottom bar: there when
 * a result was opened from a search in this tab of the browser, wherever the reader went from
 * there. It leads to that search, which opens at the result that was opened (OpenedResultProvider).
 */
export default function BackToSearchResults() {
  const href = useOpenedSearchHref();
  const navigate = useNavigate();
  if (!href) {
    return null;
  }
  return (
    <ManifestBackButton label="Search results" description="Back to search results" onPress={() => void navigate({ href })}/>
  );
}
