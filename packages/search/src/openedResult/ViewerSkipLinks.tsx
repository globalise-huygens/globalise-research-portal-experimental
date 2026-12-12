import { Button, Link } from 'react-aria-components';
import { useActiveHitIndex } from '@globalise/common/document';
import { useOpenedSearchHref } from './openedResult';
import classes from './ViewerSkipLinks.module.css';

// The controls of the bottom bar of the viewer, as it names them (`@globalise/manifest`,
// ManifestCanvasNavigation and NavigateSearchHits): the scan navigation in the order of the bar,
// and of the search hits the next one first
const scanNavigation = ['First scan', 'Previous scan', 'Current scan number', 'Next scan', 'Last scan'];
const searchHits = ['Next search hit', 'Current search hit number', 'Previous search hit'];

/**
 * The first stops of Tab in the viewer, each seen only while it has the focus, as a link that
 * skips to the content of a page: back to the search results, to the scan navigation, and to the
 * next search hit. The bottom bar that has these is the last part of the viewer, and Tab going
 * forward does not get there: the focus is lost at the card of the first tagged word of the scan
 * (the viewer's; DECISIONS.md, decisions 418 and 426).
 *
 * The way back is there under the same condition as its button in the bar (BackToSearchResults):
 * a result was opened from a search in this tab of the browser. The link to the next search hit
 * is there while the viewer has hits. The two that skip give the focus to the control itself, so
 * that Enter does what it says and Tab goes on in the bar.
 */
export default function ViewerSkipLinks() {
  const href = useOpenedSearchHref();
  const hasHits = useActiveHitIndex() !== null;
  return (
    <div className={classes.place}>
      {href && <Link className={classes.skip} href={href} data-test="skip-to-search-results">Back to search results</Link>}
      <Button className={classes.skip} onPress={() => focusFirst(scanNavigation)} data-test="skip-to-scan-navigation">
        Skip to the scan navigation
      </Button>
      {hasHits && (
        <Button className={classes.skip} onPress={() => focusFirst(searchHits)} data-test="skip-to-search-hit">
          Skip to the next search hit
        </Button>
      )}
    </div>
  );
}

// Gives the focus to the first of these controls of the bottom bar that can take it: "Previous
// scan" can't on the first scan
function focusFirst(labels: readonly string[]) {
  const controls = [...document.querySelectorAll<HTMLElement>('.bottom-bar :is(button, input)')];
  labels
    .map((label) => controls.find((control) => control.getAttribute('aria-label')?.startsWith(label) && !control.matches(':disabled')))
    .find((control) => control !== undefined)
    ?.focus();
}
