import { expect, test as it, type Locator, type Page } from '@playwright/test';
import { expectResultsLoaded, results, snippets } from './searchPage.ts';

const describe = it.describe;

const search = '/search?q=rijst&page=2';

// The snippet or the title that the page came back to
const opened = (page: Page): Locator => page.locator('[aria-current="true"]');

const titleOf = (result: Locator): Locator => result.getByTestId('result-title').getByRole('link');

async function openSearch(page: Page, address = search) {
  await page.goto(address);
  await expectResultsLoaded(page);
  await expect(snippets(page).first()).toBeVisible();
}

// Waits until the viewer is there
async function expectViewer(page: Page) {
  await expect(page).toHaveURL(/inventory:/);
  await expect(page.getByTestId('facsimile-labels').first()).toBeVisible();
}

// Follows a link of a result to the viewer
async function openInViewer(page: Page, link: Locator) {
  await link.click();
  await expectViewer(page);
}

// A snippet of a document far down the list, where the list does not open: a document gets its
// snippets when it comes into view
async function snippetFarDown(page: Page, place = 0): Promise<Locator> {
  const document = results(page).nth(6);
  await document.scrollIntoViewIfNeeded();
  const snippet = document.getByTestId('snippet').nth(place);
  await expect(snippet).toBeVisible();
  return snippet;
}

// The text of a link as the page has it, without the line breaks of how it is laid out
const textOf = async (link: Locator): Promise<string> => (await link.textContent()) ?? '';

// Where the middle of an element is in the part of the page that scrolls: 0 is its top, 1 its bottom
function placeInPage(element: Locator): Promise<number> {
  return element.evaluate((node) => {
    const page = node.closest('.site-content')!.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    return (rect.top + rect.height / 2 - page.top) / page.height;
  });
}

// In the middle of the page, give or take the snippets above it that come after it
async function expectInMiddle(element: Locator) {
  await expect(element).toBeInViewport();
  await expect.poll(() => placeInPage(element)).toBeGreaterThan(0.25);
  expect(await placeInPage(element)).toBeLessThan(0.75);
}

// The way back to the result that was opened: from the viewer, or from an object card (task 21)
describe('the result that was opened', () => {
  it('comes back to the snippet that was opened, with the back button', async ({ page }) => {
    await openSearch(page);
    const snippet = await snippetFarDown(page, 1);
    const text = await textOf(snippet);
    await openInViewer(page, snippet);

    await page.goBack();

    await expect(page).toHaveURL(search);
    await expect(opened(page)).toHaveCount(1);
    await expect(opened(page)).toHaveText(text);
    await expect(opened(page)).toBeFocused();
    await expectInMiddle(opened(page));
  });

  // The press of a key comes after the router has left the search: the address that is
  // remembered is that of the search all the same
  it('comes back to a snippet that was followed with the keyboard', async ({ page }) => {
    await openSearch(page);
    const snippet = await snippetFarDown(page);
    const text = await textOf(snippet);
    await snippet.focus();
    await page.keyboard.press('Enter');
    await expectViewer(page);

    await page.goBack();

    await expect(opened(page)).toHaveText(text);
    await expectInMiddle(opened(page));
  });

  // As a hand presses it: the key stays down for a moment. The link is followed when the key
  // goes down; what was remembered on the press, when the key came up, was then never remembered
  it('comes back to a snippet and to a title that were followed with Enter held down for a moment', async ({ page }) => {
    await openSearch(page);
    const snippet = await snippetFarDown(page);
    const text = await textOf(snippet);
    await snippet.focus();
    await page.keyboard.press('Enter', { delay: 120 });
    await expectViewer(page);
    await expect(page.getByRole('button', { name: 'Back to search results' })).toBeVisible();

    await page.goBack();
    await expect(opened(page)).toHaveText(text);

    // Another result by its title: the one that is marked on the way back is that one
    const title = results(page).nth(2).getByTestId('result-title').getByRole('link');
    const name = await title.innerText();
    await title.focus();
    await page.keyboard.press('Enter', { delay: 120 });
    await expectViewer(page);
    await page.goBack();
    await expect(opened(page)).toHaveText(name);
  });

  it('lists the snippets again that "Show all" listed', async ({ page }) => {
    await openSearch(page);
    // The first document that has more snippets; by its place, as its button goes when all are listed
    await expect(page.getByTestId('more-snippets').first()).toBeVisible();
    const place = await results(page).evaluateAll((items) => items.findIndex((item) => item.querySelector('[data-test="more-snippets"]')));
    const document = results(page).nth(place);
    await document.getByTestId('more-snippets').click();
    await expect(document.getByTestId('snippet').nth(3)).toBeVisible();
    const snippet = document.getByTestId('snippet').last();
    const text = await textOf(snippet);
    await openInViewer(page, snippet);

    await page.goBack();

    await expect(opened(page)).toHaveText(text);
    await expectInMiddle(opened(page));
  });

  it('comes back to a document that was opened by its title', async ({ page }) => {
    await openSearch(page);
    const title = titleOf(results(page).nth(7));
    const text = await textOf(title);
    await openInViewer(page, title);

    await page.goBack();

    await expect(opened(page)).toHaveCount(1);
    await expect(opened(page)).toHaveText(text);
    await expect(opened(page)).toBeFocused();
    await expectInMiddle(opened(page));
  });

  // A record opens its object card, on every tab but the documents
  for (const tab of ['persons', 'places', 'ships']) {
    it(`comes back to a record of the ${tab} that was opened`, async ({ page }) => {
      const address = `/search?q=batavia&tab=${tab}&page=2`;
      await page.goto(address);
      await expectResultsLoaded(page);
      const title = titleOf(results(page).nth(7));
      const text = await textOf(title);
      await title.click();
      await expect(page).toHaveURL(/\/hdl:[^?]+\/[a-z]+:/);
      // Until the card is drawn, the list is still on the page: going back then leaves it as it is
      await expect(page.getByTestId('result-page')).toHaveCount(0);

      await page.goBack();

      await expect(page).toHaveURL(address);
      await expect(opened(page)).toHaveCount(1);
      await expect(opened(page)).toHaveText(text);
      await expect(opened(page)).toBeFocused();
      await expectInMiddle(opened(page));
    });
  }

  it('comes back to it from a link to the address of the search, as the viewer can have', async ({ page }) => {
    await openSearch(page);
    const snippet = await snippetFarDown(page);
    const text = await textOf(snippet);
    await openInViewer(page, snippet);
    const address = await page.evaluate(() => (JSON.parse(sessionStorage.getItem('opened-search-result')!) as { search: string }).search);
    expect(address).toBe(search);

    await openSearch(page, address);

    await expect(opened(page)).toHaveText(text);
    await expectInMiddle(opened(page));
  });

  it('opens another search at its top', async ({ page }) => {
    await openSearch(page);
    await openInViewer(page, await snippetFarDown(page));

    await openSearch(page, '/search?q=rijst');

    await expect(opened(page)).toHaveCount(0);
    expect(await page.locator('.site-content').evaluate((scroller) => scroller.scrollTop)).toBe(0);
  });

  it('comes back to it once: not when the list is shown again', async ({ page }) => {
    await openSearch(page);
    await openInViewer(page, await snippetFarDown(page));
    await page.goBack();
    await expectInMiddle(opened(page));

    await page.getByRole('tab', { name: /^Persons / }).click();
    await expect(snippets(page)).toHaveCount(0);
    await page.getByRole('tab', { name: /^Documents / }).click();
    await expect(snippets(page).first()).toBeVisible();

    await expect(opened(page)).toHaveCount(0);
  });
});

// The button in the bottom bar of the viewer that leads back to the search results (task 28)
describe('the button back to the search results', () => {
  const backButton = (page: Page): Locator => page.getByRole('button', { name: 'Back to search results' });
  const scanPicker = (page: Page): Locator => page.getByRole('button', { name: 'First scan' });
  // The same way back at the start of the viewer, for the keyboard
  const skipLink = (page: Page): Locator => page.getByTestId('skip-to-search-results');

  it('is in the bottom bar of the viewer, before the scan navigation, with its label', async ({ page }) => {
    await openSearch(page);
    await openInViewer(page, await snippetFarDown(page));

    await expect(backButton(page)).toBeVisible();
    await expect(backButton(page)).toHaveText('Search results');
    // Left of the scan navigation, in the same bar
    const [back, first] = [(await backButton(page).boundingBox())!, (await scanPicker(page).boundingBox())!];
    expect(back.x + back.width).toBeLessThanOrEqual(first.x);
    expect(Math.abs((back.y + back.height / 2) - (first.y + first.height / 2))).toBeLessThan(2);
    await expect(page.locator('.bottom-bar .back-button-divider')).toBeVisible();
    // What it does, for a pointer
    await backButton(page).hover();
    await expect(page.getByRole('tooltip')).toHaveText('Back to search results');
  });

  it('leads back to the snippet that was opened, also after other scans', async ({ page }) => {
    await openSearch(page);
    const snippet = await snippetFarDown(page);
    const text = await textOf(snippet);
    await openInViewer(page, snippet);
    await page.getByRole('button', { name: 'Next scan' }).click();
    await page.getByRole('button', { name: 'Next scan' }).click();

    await backButton(page).click();

    await expect(page).toHaveURL(/\/search\?q=rijst&page=2$/);
    await expect(opened(page)).toHaveText(text);
    await expectInMiddle(opened(page));
    // Without loading the page anew: the search is still in the browser
    expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
  });

  it('is not there in a viewer that was not opened from a search', async ({ page }) => {
    await page.goto('/hdl:20.500.14722/inventory:1053/0005');
    await expectViewer(page);

    await expect(scanPicker(page)).toBeVisible();
    await expect(backButton(page)).toHaveCount(0);
    await expect(page.locator('.back-button-divider')).toHaveCount(0);
    await expect(skipLink(page)).toHaveCount(0);
    // The way to the scan navigation is of every viewer; without a search there are no hits to skip to
    await expect(page.getByTestId('skip-to-scan-navigation')).toHaveCount(1);
    await expect(page.getByTestId('skip-to-search-hit')).toHaveCount(0);
  });

  // Lodewijk, 12 December: the scan navigation and the search hits are in the same bar, and are
  // not reached with Tab going forward either
  it('has two more stops after it for the keyboard: to the scan navigation and to the next search hit', async ({ page }) => {
    await openSearch(page);
    const snippet = await snippetFarDown(page);
    await snippet.focus();
    await page.keyboard.press('Enter');
    await expectViewer(page);
    const toScans = page.getByTestId('skip-to-scan-navigation');
    const toHit = page.getByTestId('skip-to-search-hit');
    await expect(page.getByRole('button', { name: 'Next search hit', exact: true })).toBeVisible();

    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(toScans).toBeFocused();
    await expect(toScans).toHaveText('Skip to the scan navigation');
    await expect(toScans).toBeInViewport();
    expect((await toScans.boundingBox())!.width).toBeGreaterThan(100);
    await page.keyboard.press('Tab');
    await expect(toHit).toBeFocused();
    await expect(toHit).toHaveText('Skip to the next search hit');
    // Not to be seen without the focus
    expect((await toScans.boundingBox())!.width).toBeLessThanOrEqual(1);

    // The focus goes to the control itself: Enter there is the next hit
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Next search hit', exact: true })).toBeFocused();

    // And to the first control of the scan navigation that can take it, from where Tab goes on in the bar
    await toScans.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.bottom-bar').getByRole('button', { name: /^(First|Previous|Next) scan$/ }).first()).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.bottom-bar :focus')).toHaveCount(1);
  });

  // Lodewijk, 12 December: the button is the last part of the viewer, after every word of the scan
  // and of the text, where Tab does not get to. For the keyboard the way back is the first stop
  it('is a link at the start of the viewer for the keyboard: the first stop of Tab, seen while it has the focus', async ({ page }) => {
    await openSearch(page);
    const snippet = await snippetFarDown(page);
    const text = await textOf(snippet);
    await snippet.focus();
    await page.keyboard.press('Enter');
    await expectViewer(page);

    // There for the keyboard, and not to be seen
    expect((await skipLink(page).boundingBox())!.width).toBeLessThanOrEqual(1);

    await page.keyboard.press('Tab');

    await expect(skipLink(page)).toBeFocused();
    await expect(skipLink(page)).toHaveText('Back to search results');
    expect((await skipLink(page).boundingBox())!.width).toBeGreaterThan(100);
    await expect(skipLink(page)).toBeInViewport();

    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/search\?q=rijst&page=2$/);
    await expect(opened(page)).toHaveText(text);
    // Without loading the page anew
    expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
  });

  describe('on a phone', () => {
    it.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    it('is the arrow alone, at the start of the row of the scan navigation, and leads back', async ({ page }) => {
      await openSearch(page);
      const snippet = snippets(page).first();
      const text = await textOf(snippet);
      // A phone opens the viewer on the text, without the scan
      await snippet.click();
      await expect(page).toHaveURL(/inventory:/);

      await expect(backButton(page)).toBeVisible();
      // Its label has no room on the row: the name of the button says what it does
      await expect(backButton(page).getByText('Search results')).toBeHidden();
      const [back, first] = [(await backButton(page).boundingBox())!, (await scanPicker(page).boundingBox())!];
      expect(back.x + back.width).toBeLessThanOrEqual(first.x);
      expect(Math.abs(back.y - first.y)).toBeLessThan(2);
      // As large as a finger needs
      expect(Math.min(back.width, back.height)).toBeGreaterThanOrEqual(44);
      await expect(page.locator('.bottom-bar .back-button-divider')).toBeVisible();

      await backButton(page).click();

      await expect(page).toHaveURL(/\/search\?q=rijst&page=2$/);
      await expect(opened(page)).toHaveText(text);
    });
  });
});

