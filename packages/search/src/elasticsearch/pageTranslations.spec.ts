import { describe, expect, it } from 'vitest';
import type { LinkedArtNode } from '@globalise/common';
import { hitEnd, hitStart } from '../indices/documents/snippets';
import { toTranslationSnippet } from './toTranslationSnippet';
import { findPageTranslations, locateTranslationSnippets, type PageTranslation } from './pageTranslations';

const translation = { id: 'http://vocab.getty.edu/aat/300027389', type: 'Type', _label: 'Translation' };

// A page as the record of a document has it (document:NL-HaNA_1.04.02_3025_0259-0892)
function page(scanName: string, translated?: string): LinkedArtNode {
  return {
    type: 'PhysicalHumanMadeThing',
    _label: 'Page 11',
    shows: { type: 'VisualItem', digitally_shown_by: [{ type: 'DigitalObject', _label: scanName }] },
    carries: {
      type: 'LinguisticObject',
      _label: 'Textual content of the page',
      referred_to_by: translated === undefined
        ? []
        : [{ type: 'LinguisticObject', _label: `Translation of ${scanName}`, classified_as: [translation], content: translated }],
    },
  };
}

const record: LinkedArtNode = {
  type: 'HumanMadeObject',
  part: [
    page('NL-HaNA_1.04.02_3025_0269', '12 October 1759. Forenoon meeting of the Council of Policy.\nYesterday evening the barque arrived.'),
    page('NL-HaNA_1.04.02_3025_0270'),
    page('NL-HaNA_1.04.02_3025_0271', 'The ships brought pepper and some cloves from Banda.'),
    // A part that is no page of the document
    { type: 'PhysicalHumanMadeThing', _label: 'A letter inside it' },
  ],
};

describe(findPageTranslations.name, () => {
  it('gives the translation of every page that has one, with the page of its scan', () => {
    expect(findPageTranslations(record)).toEqual([
      { page: '0269', text: '12 October 1759. Forenoon meeting of the Council of Policy.\nYesterday evening the barque arrived.' },
      { page: '0271', text: 'The ships brought pepper and some cloves from Banda.' },
    ]);
  });

  it('has none for a document without pages', () => {
    expect(findPageTranslations({ type: 'HumanMadeObject' })).toEqual([]);
  });
});

describe(locateTranslationSnippets.name, () => {
  const pages = findPageTranslations(record);
  const snippet = (text: string) => toTranslationSnippet(text);

  it('finds the scan of the page that has the text of a snippet', () => {
    expect(locateTranslationSnippets([snippet('brought pepper and some cloves')], pages)).toEqual(['0271']);
  });

  it('reads the end of a line as a space', () => {
    expect(locateTranslationSnippets([snippet('Council of Policy. Yesterday evening')], pages)).toEqual(['0269']);
  });

  it('finds a text that is on more pages on the page after that of the snippet before', () => {
    const twice: PageTranslation[] = [{ page: '0010', text: 'pepper from Banda' }, { page: '0011', text: 'cloves' }, { page: '0012', text: 'pepper from Banda' }];

    expect(locateTranslationSnippets([snippet('cloves'), snippet('pepper from Banda')], twice)).toEqual(['0011', '0012']);
  });

  it('finds the same text on each page that has it in turn, and twice on a page that has it twice', () => {
    const repeated: PageTranslation[] = [
      { page: '0010', text: 'pepper from Banda' },
      { page: '0011', text: 'pepper from Banda, and more pepper from Banda' },
      { page: '0012', text: 'pepper from Banda' },
    ];
    const four = Array.from({ length: 4 }, () => snippet('pepper from Banda'));

    expect(locateTranslationSnippets(four, repeated)).toEqual(['0010', '0011', '0011', '0012']);
  });

  // Lodewijk, 12 December 2026: a snippet of the translation between two scans had no scan
  describe('a snippet that runs from a page into the next', () => {
    const hit = (word: string) => `${hitStart}${word}${hitEnd}`;
    const two: PageTranslation[] = [
      { page: '0221', text: 'three coffee gardens: one garden\nwhich are not manured at all' },
      { page: '0222', text: 'Welligoddewatte, in which gardens as above: one garden of Don Francisco' },
    ];

    it('is on the page of its first marked word: the next page when the word is there', () => {
      const snippet = toTranslationSnippet(`are not manured at all Welligoddewatte, in which gardens as above: one ${hit('garden')} of Don`);
      expect(locateTranslationSnippets([snippet], two)).toEqual(['0222']);
    });

    it('is on the page where it starts when its marked word is there, also as the last word of that page', () => {
      const early = toTranslationSnippet(`one ${hit('garden')} which are not manured at all Welligoddewatte, in which`);
      expect(locateTranslationSnippets([early], two)).toEqual(['0221']);
      const last: PageTranslation[] = [{ page: '0010', text: 'they brought pepper' }, { page: '0011', text: 'and some cloves' }];
      expect(locateTranslationSnippets([toTranslationSnippet(`brought ${hit('pepper')} and some`)], last)).toEqual(['0010']);
      expect(locateTranslationSnippets([toTranslationSnippet(`brought pepper ${hit('and')} some`)], last)).toEqual(['0011']);
    });

    it('goes on after it on the next page', () => {
      const snippets = [
        toTranslationSnippet(`coffee gardens: one ${hit('garden')}`),
        toTranslationSnippet(`not manured at all Welligoddewatte, in which ${hit('gardens')} as above`),
        toTranslationSnippet(`one ${hit('garden')} of Don Francisco`),
      ];
      expect(locateTranslationSnippets(snippets, two)).toEqual(['0221', '0222', '0222']);
    });
  });

  it('has no page for a text that is on no page, and goes on with the next', () => {
    expect(locateTranslationSnippets([snippet('nutmeg'), snippet('some cloves')], pages)).toEqual([undefined, '0271']);
  });
});
