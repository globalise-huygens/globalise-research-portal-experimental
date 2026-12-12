import { Link } from 'react-aria-components';
import { useOpenedSearchHref } from './openedResult';
import classes from './SkipToSearchResults.module.css';

/**
 * The way back from the viewer to the search results for the keyboard: a link at the start of the
 * viewer, the first that Tab reaches there, and seen only while it has the focus, as a link that
 * skips to the content of a page. The button in the bottom bar (BackToSearchResults) is the last
 * part of the viewer, after every word of the scan and of the text. There under the same
 * condition as that button: a result was opened from a search in this tab of the browser.
 */
export default function SkipToSearchResults() {
  const href = useOpenedSearchHref();
  if (!href) {
    return null;
  }
  return (
    <div className={classes.place}>
      <Link className={classes.skip} href={href} data-test="skip-to-search-results">Back to search results</Link>
    </div>
  );
}
