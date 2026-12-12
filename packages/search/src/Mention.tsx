import { Link } from 'react-aria-components';
import { whenOpened } from './openedResult/whenOpened';
import { useSearch } from '@globalise/router';
import { cn, MarkedText } from '@globalise/design';
import classes from './Mention.module.css';
import { useShowOpened } from './openedResult/useOpenedResult';
import type { DocumentSearchResult } from './indices/documents/documentsTypes';
import { type SharedScan, toSharedScanNote } from './indices/documents/sharedScans';
import { toSnippetHref, toSnippetLabel } from './indices/documents/snippetLink';
import type { Snippet } from './indices/documents/snippets';

type MentionProps = {
  document: DocumentSearchResult;
  snippet: Snippet;
  // Whether the snippet says which text it is from: for a document with snippets of its translation
  namesText: boolean;
  // Which other document its scan is also in, when it is: the snippet is then in the results of
  // both, and says so behind its scan (Lodewijk, 12 December: his variant A)
  sharedScan?: SharedScan;
  // The page comes back to this snippet: it is brought into view, marked, with the focus
  isOpened: boolean;
  // Called when the snippet is followed
  onOpen: () => void;
};

export default function Mention({ document, snippet, namesText, sharedScan, isOpened, onOpen }: MentionProps) {
  const urlParams = useSearch({ from: '/search' });
  const label = toSnippetLabel(snippet, namesText);
  const sharedNote = toSharedScanNote(sharedScan);
  const linkRef = useShowOpened<HTMLAnchorElement>(isOpened);
  return (
    <li className={classes.mention}>
      <Link
        ref={linkRef}
        href={toSnippetHref(document.name, snippet, urlParams)}
        {...whenOpened(onOpen)}
        aria-current={isOpened || undefined}
        data-test="snippet"
        className={cn(classes.link, namesText && classes.named)}
      >
        {label && (
          <span className={classes.scan} data-test="snippet-scan">
            {label}
            {sharedNote && <span className={classes.shared} data-test="snippet-shared-scan"> · {sharedNote}</span>}
          </span>
        )}
        <span><MarkedText text={snippet.text} ranges={snippet.hits}/></span>
      </Link>
    </li>
  );
}
