import { findByPath, getContent, isClassifiedAs, label, type LinkedArtNode } from '@globalise/common';
import { parseCanvasName } from '@globalise/common/uri';
import type { Snippet } from '../indices/documents/snippets';

const translation = 'http://vocab.getty.edu/aat/300027389';

export type PageTranslation = {
  // The page of the scan, as the address of the viewer has it: "0269"
  page: string;
  text: string;
};

/**
 * The English translation of each page of a document that has one, in the order of the document,
 * from the record of the document on the data server: the record that the translation of the
 * viewer comes from (`findTranslation` of @globalise/metadata).
 */
export function findPageTranslations(document: LinkedArtNode): PageTranslation[] {
  return findByPath(document, ['part']).flatMap((part) => {
    const page = findByPath(part, ['shows', 'digitally_shown_by']).map((image) => parseCanvasName(label(image))?.page).find(Boolean);
    const translated = findByPath(part, ['carries', 'referred_to_by']).find((text) => isClassifiedAs(text, translation));
    return page && translated ? [{ page, text: getContent(translated) }] : [];
  });
}

/**
 * The page that each snippet of the translation of a document is on: the page whose translation
 * has its text. `snippets` are in the order of the text, so each is looked for after the one
 * before: further on the same page, then on the pages after it. A text that is on two pages is
 * then found on each in turn. A snippet that runs from a page into the next is on the page of its
 * first marked word, as a snippet of the text itself is on the scan of its first hit (Lodewijk, 12
 * December 2026: such a snippet had no scan). A snippet whose text is on no page has no page.
 */
export function locateTranslationSnippets(snippets: readonly Snippet[], translations: readonly PageTranslation[]): (string | undefined)[] {
  const texts = translations.map(({ text }) => withSingleSpaces(text));
  let searchFrom = { page: 0, offset: 0 };
  return snippets.map(({ text, hits }) => {
    const wanted = withSingleSpaces(text);
    for (let page = searchFrom.page; page < texts.length; page++) {
      const from = page === searchFrom.page ? searchFrom.offset : 0;
      const found = texts[page].indexOf(wanted, from);
      if (found !== -1) {
        searchFrom = { page, offset: found + wanted.length };
        return translations[page].page;
      }
      // From the end of this page into the next
      const next = page + 1;
      const across = next < texts.length ? `${texts[page]} ${texts[next]}`.indexOf(wanted, from) : -1;
      if (across !== -1 && across < texts[page].length) {
        // Where its first marked word starts: on this page, or after the end of it
        const hitAt = across + withSingleSpaces(text.slice(0, hits[0]?.start ?? 0)).length;
        searchFrom = { page: next, offset: across + wanted.length - texts[page].length - 1 };
        return translations[hitAt < texts[page].length ? page : next].page;
      }
    }
    return undefined;
  });
}

// The index can have the end of a line of a page as a space
const withSingleSpaces = (text: string) => text.replace(/\s+/g, ' ').trim();
