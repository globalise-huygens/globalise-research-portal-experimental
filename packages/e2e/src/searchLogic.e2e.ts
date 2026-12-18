import { expect, test as it, type Locator, type Page } from '@playwright/test';
import {
  expectTabsCounted, facetCount, facetSearch, facetValue, pills, pillWay, pressAddToSearch, queryReading, results, resultTab, resultTitles,
  search, searchField, snippets, suggestions, tabCount, textOf, toReadingPattern, typeForSuggestions,
} from './searchPage.ts';

const describe = it.describe;

const toPill = (type: string, id: string, label: string) => `@{${[type, id, label].map(encodeURIComponent).join('|')}}`;
const swaardecroon = toPill('person', 'person:Person_26454', 'Hendrick Swaardecroon');
const jakarta = toPill('place', 'place:GLOB2_894', 'Jakarta');

const marks = (page: Page): Locator => snippets(page).locator('mark');
const toNumber = (count: string) => Number(count.replaceAll(',', ''));
// The line above the tabs about a part of the query that is searched in another way than it reads
const notices = (page: Page): Locator => page.getByTestId('query-notice');

async function open(page: Page, query: string) {
  await page.goto(`/search?q=${encodeURIComponent(query)}`);
  await expectTabsCounted(page);
}

const documents = async (page: Page) => toNumber(await tabCount(page, 'Documents'));

/**
 * What the search offers is what it searches (task 12, second run; DECISIONS.md): a suggestion, a
 * pill and the line under the bar say whether a search is by identity (the mentions that the
 * index links to a record) or by name (words in a tagged mention), and what is searched with it.
 */
describe('what is offered is what is searched', () => {
  describe('a picked record', () => {
    it('finds as many documents as its suggestion says, and reads as a search by identity', async ({ page }) => {
      await page.goto('/search');
      await typeForSuggestions(page, 'swaardecroon');
      const suggestion = suggestions(page, 'Hendrick Swaardecroon');
      const offered = toNumber(/([\d,]+) documents/.exec(await suggestion.innerText())![1]);

      await suggestion.click();
      await expect(pills(page)).toHaveText(['Hendrick Swaardecroon✕']);
      await searchField(page).press('Enter');
      await expectTabsCounted(page);

      // The number of the suggestion is kept for an hour, and the index was still being filled
      // when this was written: the search finds that many, or the few that came since
      const found = await documents(page);
      expect(found).toBeGreaterThanOrEqual(offered);
      expect(found).toBeLessThan(offered * 1.05 + 1);
      await expect(queryReading(page)).toHaveText('Documents with the person “Hendrick Swaardecroon” (linked mentions)');
      // What is marked is what the data links to him, however it is spelled: his name, and in
      // other spellings than that of the pill, which a search by name would not mark. (That every
      // marked word is linked to him is checked on the index: documentsQuery.live.spec.ts)
      await expect(marks(page).filter({ hasText: /croon/i }).first()).toBeVisible();
      const marked = await marks(page).allInnerTexts();
      expect(marked.some((word) => !/^(hendrick|swaardecroon)$/i.test(word.trim()))).toBe(true);
    });

    it('is another search than its name: by name finds the words in a tagged name, linked or not', async ({ page }) => {
      await open(page, swaardecroon);
      const byIdentity = await documents(page);

      await pills(page).first().click();
      await pillWay(page, 'Any person whose name contains “Hendrick Swaardecroon”').click();
      await page.keyboard.press('Escape');
      await searchField(page).press('Enter');
      await expectTabsCounted(page);

      expect(await textOf(page)).toBe('person:"Hendrick Swaardecroon"');
      await expect(queryReading(page)).toHaveText('Documents with “Hendrick Swaardecroon” (as a person)');
      // The two are not the same documents: this spelling alone, against every spelling that is linked
      const byName = await documents(page);
      expect(byName).toBeGreaterThan(0);
      expect(byName).toBeLessThan(byIdentity);
      for (const mark of await marks(page).allInnerTexts()) {
        expect(mark).toMatch(/^(hendrick|swaardecroon)$/i);
      }
    });

    it('finds no more documents than its object card lists references: both are the mentions that are linked to it', async ({ page }) => {
      await open(page, swaardecroon);
      const found = await documents(page);

      await resultTab(page, 'Persons').click();
      await resultTitles(page).first().getByRole('link').click();

      // A document can have more than one mention: the card counts mentions, the search documents
      const references = page.getByRole('heading', { name: /^References \([\d,]+\)$/ });
      await expect(references).toBeVisible({ timeout: 30_000 });
      const listed = toNumber(/\(([\d,]+)\)/.exec(await references.innerText())![1]);
      expect(found).toBeGreaterThan(0);
      expect(found).toBeLessThanOrEqual(listed);
    });

    it('is, for a place, every mention that is linked to it; the associated place keeps to the derived words', async ({ page }) => {
      await open(page, jakarta);
      const linked = await documents(page);
      await expect(queryReading(page)).toHaveText('Documents with the place “Jakarta” (linked mentions)');

      await open(page, toPill('origin', 'place:GLOB2_894', 'Jakarta'));
      const derived = await documents(page);
      await expect(queryReading(page)).toHaveText('Documents with the associated place “Jakarta” (linked derived words)');

      expect(derived).toBeGreaterThan(0);
      expect(derived).toBeLessThan(linked);
      // What the earlier way of writing an id finds is what the pill finds
      await open(page, 'placeId:GLOB2_894');
      expect(await documents(page)).toBe(linked);
    });

    it('says that a place without a record of its own is linked to no text, and does not search its name instead', async ({ page }) => {
      await open(page, toPill('place', 'http://sws.geonames.org/2673730/', 'Stockholm'));

      await expect(notices(page))
        .toHaveText(['“Stockholm” has no record of its own, so no text is linked to it. For its name as words, write place:Stockholm.']);
      expect(await documents(page)).toBe(0);
    });

    it('says that a pill of a type that is no field is searched as text', async ({ page }) => {
      await open(page, toPill('voyage', 'v1', 'retour'));

      await expect(notices(page)).toHaveText(['“voyage” is not a field; “retour” is searched as text.']);
      await expect(marks(page).first()).toHaveText(/^retour$/i);
    });
  });

  describe('a search by name', () => {
    it('finds words that all have to be found each as a tagged name, and reads them so: not any two words near a name', async ({ page }) => {
      await open(page, 'person:(jan batavia)');
      await expect(queryReading(page)).toHaveText('Documents with “jan” (as a person) and “batavia” (as a person)');
      const each = await documents(page);

      // Was: the two words anywhere in a document that has a name of a person between them
      await open(page, '"jan" "batavia"');
      expect(each).toBeGreaterThan(0);
      expect(each * 5).toBeLessThan(await documents(page));
    });

    it('finds words of a name near another word each near it, and reads them so', async ({ page }) => {
      await open(page, '(person:(jan pietersz) batavia)~10');
      await expect(queryReading(page))
        .toHaveText(toReadingPattern('Documents with “jan” (as a person), “pietersz” (as a person) and “batavia” (+N variants) within 10 words of each other'));
      const near = await documents(page);

      // Was: the two names anywhere in the document, and only their stretch near the word
      await open(page, 'person:(jan pietersz) batavia');
      expect(near).toBeGreaterThan(0);
      expect(near * 5).toBeLessThan(await documents(page));
    });

    it('finds the words of a phrase each tagged: not a place name after an untagged word', async ({ page }) => {
      await open(page, 'place:"van batavia"');
      const tagged = await documents(page);

      await open(page, '"van batavia"');
      expect(tagged * 10).toBeLessThan(await documents(page));
    });

    it('searches a name that is typed in the names of its own tab, however many records have it', async ({ page }) => {
      // The places with a name that starts with "ba": 704, which needs no lookup of any of them
      await page.goto('/search?q=place:ba*&tab=places');

      await expect(results(page)).toHaveCount(10);
      await expect(page.getByTestId('results-of-tab').getByRole('alert')).toHaveCount(0);
    });

    it('says so when a name has more records than a tab looks up, and does not show the results of a part of them', async ({ page }) => {
      // The ships of the persons called Pieter: 46,000 persons have the name
      await page.goto('/search?q=person:pieter&tab=ships');

      await expect(page.getByTestId('results-of-tab').getByRole('alert').first())
        .toContainText(/“pieter” is the name of [\d,]+ records: more than the 300 that a search looks up\. Write more of it, or pick one from the suggestions\./);
      await expect(results(page)).toHaveCount(0);

      // A name that few have is looked up whole
      await page.goto(`/search?q=${encodeURIComponent('person:"Pieter Alexandersz"')}&tab=ships`);
      await expect(results(page).first()).toBeVisible();
    });
  });

  describe('a search by name in the suggestions', () => {
    it('searches the names with a word that starts with what is typed, as its line says', async ({ page }) => {
      await page.goto('/search');
      await typeForSuggestions(page, 'swaard');

      await suggestions(page, 'Any person whose name has a word starting with “swaard”').click();
      expect((await textOf(page)).trim()).toBe('person:swaard*');
      await searchField(page).press('Enter');
      await expectTabsCounted(page);

      await expect(queryReading(page)).toHaveText('Documents with a person starting with “swaard”');
      await expect(marks(page).first()).toBeVisible();
      for (const mark of await marks(page).allInnerTexts()) {
        expect(mark).toMatch(/^swaard/i);
      }
    });

    it('says after a field that Enter searches the whole word, and offers the start of a word next to it', async ({ page }) => {
      await page.goto('/search');
      await typeForSuggestions(page, 'person:swaard');

      await expect(suggestions(page).first()).toContainText('Any person with the word “swaard” in the name');
      await expect(suggestions(page).first()).toContainText('person:swaard');
      await expect(suggestions(page, 'Any person whose name has a word starting with “swaard”')).toContainText('person:swaard*');
    });
  });

  describe('a polity', () => {
    it('is found where a word is linked to it, picked or by its name, and not by its name as words', async ({ page }) => {
      const pill = toPill('polity', 'polity:Polity_6', 'Mataram');
      await open(page, pill);
      const picked = await documents(page);
      await expect(queryReading(page)).toHaveText('Documents with the polity “Mataram” (linked mentions)');
      await expect(notices(page)).toHaveCount(0);

      await open(page, 'polity:Mataram');
      await expect(queryReading(page)).toHaveText('Documents with a polity with “Mataram” among its names or rulers (linked mentions)');
      // Every polity with the name: at least the one that was picked
      expect(await documents(page)).toBeGreaterThanOrEqual(picked);
      expect(picked).toBeGreaterThan(0);

      // The name as words in a place is another search: the links are also on other words, in
      // documents that do not have the name
      await open(page, `${pill} NOT place:Mataram`);
      expect(await documents(page)).toBeGreaterThan(0);
    });
  });

  describe('a concept', () => {
    // merchant (voc), with chief merchant and junior merchant below it
    const merchant = toPill('profession', 'thesaurus:d4a516a0-5299-45d8-a267-b7260e22d586', 'merchant (voc)');

    it('says that it is searched with the concepts below it, picked or typed, and that a typed one is its word too', async ({ page }) => {
      await open(page, merchant);
      await expect(queryReading(page)).toHaveText('Documents with the occupation “merchant (voc)” (linked mentions, with narrower concepts)');

      await search(page, 'profession:koopman');
      await expect(queryReading(page)).toHaveText('Documents with the occupation “koopman” (as a word or a concept, with narrower concepts)');

      await search(page, 'concept:koopman');
      await expect(queryReading(page)).toHaveText('Documents with a concept named “koopman” (linked mentions, with narrower concepts)');
    });

    it('finds the largest group as one search: every commodity that the texts are tagged with', async ({ page }) => {
      // Until 11 December the search server did not take a search that names so many concepts
      await open(page, toPill('commodity', 'thesaurus:c8075ed3-cc8d-4ff6-8a42-4ee9fc80ba22', 'commodities'));

      expect(await documents(page)).toBeGreaterThan(100_000);
      await expect(results(page)).toHaveCount(10);
      // The snippets too: the highlighter of the index failed on a list of this length
      await expect(marks(page).first()).toBeVisible();
    });

    it('looks up a label that is typed in a field of one kind of concepts among that kind: a merchant is no commodity', async ({ page }) => {
      await open(page, 'profession:koopman');
      const merchants = await documents(page);

      // Was: the concept of the merchant, whatever the field
      await open(page, 'commodity:koopman');
      expect(await documents(page) * 10).toBeLessThan(merchants);
    });

    it('does not find a document by its type: that is doctype:', async ({ page }) => {
      await open(page, 'doctype:letter');
      const ofType = await documents(page);
      await expect(queryReading(page)).toHaveText('Documents with the document type “letter” (with narrower ones)');

      await search(page, 'concept:letter');
      await expectTabsCounted(page);
      await expect(queryReading(page)).toHaveText('Documents with a concept named “letter” (linked mentions, with narrower concepts)');
      // The documents that mention a letter, which are other documents than the letters
      expect(await documents(page)).not.toBe(ofType);
    });
  });

  describe('a polity on the Persons tab', () => {
    it('finds with the + of a value of its filter as many persons as the value counted', async ({ page }) => {
      await page.goto('/search?tab=persons');
      await expectTabsCounted(page);
      await facetSearch(page).fill('Buton');
      const buton = facetValue(page, 'Polity', 'Buton');
      const counted = await facetCount(buton);

      await pressAddToSearch(buton);

      // Was: also the persons of the polities that have "Buton" among their names
      expect(await textOf(page)).toBe('polity:Buton');
      await expectTabsCounted(page);
      expect(toNumber(await tabCount(page, 'Persons'))).toBe(counted);
    });
  });

  describe('the spelling variants of a word', () => {
    it('are counted in the line under the bar while they are searched, and not when they are switched off', async ({ page }) => {
      await open(page, 'peper');
      await expect(queryReading(page)).toHaveText(toReadingPattern('Documents with “peper” (+N variants)'));
      const withVariants = await documents(page);

      // The box itself is hidden behind its drawing
      await page.getByRole('checkbox', { name: 'Expand words' }).uncheck({ force: true });

      await expect(queryReading(page)).toHaveText('Documents with “peper”');
      await expectTabsCounted(page);
      expect(await documents(page)).toBeLessThan(withVariants);
    });

    it('are not counted for a word that is searched as written: in quotes, or in a field', async ({ page }) => {
      await open(page, '"peper" place:batavia');

      await expect(queryReading(page)).toHaveText('Documents with the exact word “peper” and “batavia” (as a place)');
    });
  });
});
