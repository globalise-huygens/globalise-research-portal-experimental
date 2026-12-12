import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium, expect, test as it } from '@playwright/test';
import { facet, resultRange, resultTab, search, selectedFilters, suggestionList, typeForSuggestions } from './searchPage.ts';

const describe = it.describe;

// Lighthouse is run as the command line tool that it is, at a fixed version, so that it is no
// dependency of the repo; pnpm keeps it after the first run (DECISIONS.md, task 12)
const lighthouse = 'lighthouse@12.8.2';

type Audit = { id: string; score: number | null; title: string };
type Report = { categories: { accessibility: { score: number } }; audits: Record<string, Audit> };

// Audits the page as Lighthouse does it for a desktop or for a phone, in the browser of Playwright
async function audit(url: string, screen: 'desktop' | 'phone'): Promise<Report> {
  const { stdout } = await promisify(execFile)('pnpm', [
    'dlx', lighthouse, url, '--only-categories=accessibility', '--output=json', '--quiet',
    '--chrome-flags=--headless=new', ...(screen === 'desktop' ? ['--preset=desktop'] : []),
  ], { env: { ...process.env, CHROME_PATH: chromium.executablePath() }, maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(stdout) as Report;
}

// The audits that the page fails, for the message of a test that fails
const toFailures = ({ audits }: Report) => Object.values(audits).filter(({ score }) => score !== null && score < 1)
  .map(({ id, title }) => `${id}: ${title}`).join('\n');

// The search page is usable with a screen reader and the keyboard (task 12)
describe('accessibility', () => {
  for (const screen of ['desktop', 'phone'] as const) {
    it(`has a Lighthouse accessibility score of 90 or more on /search?q=batavia, on a ${screen}`, async ({ baseURL }) => {
      it.setTimeout(180_000);

      const report = await audit(`${baseURL}/search?q=batavia`, screen);

      expect(report.categories.accessibility.score * 100, toFailures(report)).toBeGreaterThanOrEqual(90);
    });
  }

  it('has a main part with a heading, and the filters as a part with a name', async ({ page }) => {
    await page.goto('/search?q=batavia');

    await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'Search the archives' })).toBeAttached();
    await expect(page.getByRole('main').getByRole('region', { name: 'Filter documents', exact: true })).toBeVisible();
  });

  // Review round 1 of task 12, second run (DECISIONS.md)
  describe('with the keyboard alone', () => {
    it('shows the name and the number of a tab that the keyboard has brought the focus to, as the pointer does', async ({ page }) => {
      await page.goto('/search?q=batavia');
      await expect(resultTab(page, 'Documents')).toHaveAttribute('aria-selected', 'true');

      await resultTab(page, 'Documents').focus();
      await page.keyboard.press('ArrowRight');

      await expect(resultTab(page, 'Persons')).toBeFocused();
      await expect(page.getByRole('tooltip')).toContainText('Persons');
    });

    it('opens the card of a settlement with Enter, and does not scroll the page with Space', async ({ page }) => {
      await page.goto('/search?q=batavia');
      const settlement = page.getByTestId('result-settlement').first();
      await settlement.focus();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog')).toHaveCount(1);

      const scrolled = () => page.evaluate(() => (document.querySelector('.site-content') ?? document.scrollingElement)!.scrollTop);
      const before = await scrolled();
      await page.keyboard.press('Space');
      expect(await scrolled()).toBe(before);
    });

    // The results, and the chips of the filters above them (review round 2)
    it('keeps what takes the focus on the way back up in view, under the bars that stick to the top', async ({ page }) => {
      await page.goto('/search?q=batavia&date=1700:1710&language=nld');
      // The list with its snippets, which come when a result is in view, so that nothing moves under the focus
      await expect(page.getByTestId('snippet').first()).toBeVisible();
      await page.getByTestId('result').nth(4).scrollIntoViewIfNeeded();
      await expect(page.getByTestId('result').nth(3).getByTestId('snippet').first()).toBeVisible();
      await page.getByTestId('result').nth(3).getByTestId('result-title').getByRole('link').focus();
      const tabsBottom = async () => (await page.getByTestId('result-tabs').boundingBox())!.y + (await page.getByTestId('result-tabs').boundingBox())!.height;

      const reached: string[] = [];
      for (let step = 0; step < 40 && !reached.some((name) => name.startsWith('Clear')); step++) {
        await page.keyboard.press('Shift+Tab');
        const focused = page.locator(':focus');
        if (await focused.evaluate((element) => element.closest('[data-test="results-of-tab"]') !== null)) {
          reached.push(await focused.evaluate((element) => element.getAttribute('aria-label') ?? element.textContent));
          // Not behind the bars: a few pixels of its ring at most (it was all of it, eleven times of 28)
          expect((await focused.boundingBox())!.y, `step ${step}`).toBeGreaterThanOrEqual(await tabsBottom() - 4);
        }
      }
      expect(reached.filter((name) => name.startsWith('Remove the filter'))).toHaveLength(2);
    });

    it('keeps "Expand words" in view on a phone on the way back up', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/search?q=batavia');
      await expect(page.getByTestId('snippet').first()).toBeVisible();
      await page.getByTestId('result').nth(2).scrollIntoViewIfNeeded();
      await page.getByTestId('result').first().getByTestId('result-title').getByRole('link').focus();

      const expand = page.getByLabel('Expand words');
      for (let step = 0; step < 12 && !await expand.evaluate((element) => element === document.activeElement); step++) {
        await page.keyboard.press('Shift+Tab');
      }

      // The point in its middle is its own: no bar is over it
      await expect(expand).toBeFocused();
      expect(await expand.evaluate((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        const top = document.elementFromPoint(x + width / 2, y + height / 2);
        return top !== null && (element.contains(top) || top.contains(element) || top.closest('label')?.contains(element) === true);
      })).toBe(true);
    });

    // A page at 400% (WCAG 1.4.10): the bar and the tabs together are as high as the view
    it('does not stick the bar and the tabs in a view of 320 by 256, where they would cover what has the focus', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 256 });
      await page.goto('/search?q=batavia');
      await expect(page.getByTestId('result-tabs')).toHaveCSS('position', 'static');
      // The first results with their snippets, which come when a result is in view: nothing moves under the focus
      for (const at of [0, 1, 2, 3]) {
        await page.getByTestId('result').nth(at).scrollIntoViewIfNeeded();
        await expect(page.getByTestId('result').nth(at).locator('ul[aria-busy="true"]')).toHaveCount(0);
      }

      // What takes the focus is in the part of the view under the header of the site, both ways:
      // going back it was behind the bars, going on at the bottom edge
      await page.getByTestId('result').nth(2).getByTestId('result-title').getByRole('link').focus();
      const top = await page.evaluate(() => document.querySelector('.site-content')?.getBoundingClientRect().top ?? 0);
      for (const key of ['Shift+Tab', 'Shift+Tab', 'Tab', 'Tab', 'Tab']) {
        await page.keyboard.press(key);
        const { y, height } = (await page.locator(':focus').boundingBox())!;
        expect(y, key).toBeGreaterThanOrEqual(top - 1);
        // With a line of it in view at least
        expect(y + Math.min(height, 24), key).toBeLessThanOrEqual(256);
      }
    });

    it('goes through the pages with Tab: the field of the page number does not send the list to its top', async ({ page }) => {
      await page.goto('/search?q=batavia&page=3');
      const pages = page.getByRole('navigation', { name: 'Pages of results' });
      await pages.getByRole('textbox').focus();

      await page.keyboard.press('Tab');

      await expect(pages.getByRole('button', { name: /Next/ })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/page=4/);
    });

    it('shows which end of the date slider has the focus', async ({ page }) => {
      await page.goto('/search?q=batavia');
      const from = facet(page, 'Date').getByRole('slider', { name: 'From year' });
      await from.focus();
      await page.keyboard.press('ArrowRight');

      const outline = await from.evaluate((input) => getComputedStyle(input.closest('[data-focus-visible]') ?? input).outlineStyle);
      expect(outline).toBe('solid');
    });

    it('closes the tooltip of a tab with Escape, and shows none on the open tab', async ({ page }) => {
      await page.goto('/search?q=batavia');
      await expect(resultTab(page, 'Documents')).toHaveAttribute('aria-selected', 'true');
      await resultTab(page, 'Documents').focus();
      await page.keyboard.press('ArrowRight');
      await expect(page.getByRole('tooltip')).toContainText('Persons');

      await page.keyboard.press('Escape');
      await expect(page.getByRole('tooltip')).toHaveCount(0);

      // The open tab shows its name and number itself
      await page.keyboard.press('ArrowRight');
      await expect(page.getByRole('tooltip')).toContainText('Places');
      await page.keyboard.press('Enter');
      await expect(resultTab(page, 'Places')).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('tooltip')).toHaveCount(0);
    });

    it('goes on at the results after the chip of a filter is removed, not at the top of the site', async ({ page }) => {
      await page.goto('/search?q=batavia&date=1700:1710');
      const remove = selectedFilters(page).getByRole('button', { name: /^Remove the filter/ });
      await remove.focus();
      await page.keyboard.press('Enter');
      await expect(selectedFilters(page)).toHaveCount(0);

      await page.keyboard.press('Tab');

      // In the part of the page with the results: on a result, or waiting at that part while the
      // list is on its way. Not at "Globalise home", the first link of the site, nor past the
      // results at its footer
      const focused = page.locator(':focus');
      expect(await focused.evaluate((element) => element.closest('[data-test="results-of-tab"]') !== null)).toBe(true);

      // And from there on into the list, once it is there
      await expect(page.getByTestId('result').first()).toBeVisible();
      if (await focused.evaluate((element) => element.closest('[data-test="result"]') === null)) {
        await page.keyboard.press('Tab');
      }
      expect(await focused.evaluate((element) => element.closest('[data-test="result"]') !== null)).toBe(true);
    });

    // Review round 2: from where the reader was, not from the first result
    it('goes on at the chip that is left after another is removed, and at "Show all" after "Show fewer"', async ({ page }) => {
      await page.goto('/search?q=batavia&date=1700:1710&language=nld');
      await selectedFilters(page).getByRole('button', { name: /^Remove the filter Date/ }).focus();
      await page.keyboard.press('Enter');
      await expect(selectedFilters(page)).toHaveCount(1);
      await page.keyboard.press('Tab');
      await expect(selectedFilters(page).getByRole('button', { name: /^Remove the filter Language/ })).toBeFocused();

      await expect(page.getByTestId('more-snippets').first()).toBeVisible();
      const place = await page.getByTestId('result').evaluateAll((items) => items.findIndex((item) => item.querySelector('[data-test="more-snippets"]')));
      const document = page.getByTestId('result').nth(place);
      await document.getByTestId('more-snippets').focus();
      await page.keyboard.press('Enter');
      await document.getByTestId('fewer-snippets').focus();
      await page.keyboard.press('Enter');
      await expect(document.getByTestId('fewer-snippets')).toHaveCount(0);

      await page.keyboard.press('Tab');
      await expect(document.getByTestId('more-snippets')).toBeFocused();
    });

    it('goes on from a click on the page, not from where the focus was lost before it', async ({ page }) => {
      await page.goto('/search?q=batavia&date=1700:1710');
      await expect(page.getByTestId('snippet').first()).toBeVisible();
      await selectedFilters(page).getByRole('button', { name: /^Remove the filter/ }).focus();
      await page.keyboard.press('Enter');
      await expect(selectedFilters(page)).toHaveCount(0);
      // The results without the filter, which take the place of those with it
      await expect(page.getByTestId('result-page')).toHaveAttribute('aria-busy', 'false');
      await expect(page.getByTestId('snippet').first()).toBeVisible();

      // On the paper of the third result, next to its text
      const third = page.getByTestId('result').nth(2);
      await third.click({ position: { x: (await third.boundingBox())!.width - 6, y: 6 } });
      await page.keyboard.press('Tab');

      const at = await page.locator(':focus').evaluate((element) =>
        [...document.querySelectorAll('[data-test="result"]')].findIndex((result) => result.contains(element)));
      expect(at).toBeGreaterThanOrEqual(2);
    });

    it('gives Tab a stop in the second level of the + menu while the menu is folded', async ({ page }) => {
      await page.goto('/search');
      await page.getByTestId('query-builder-toggle').click();
      await page.getByTestId('query-builder').getByRole('button', { name: 'Event', exact: true }).click();
      await expect(page.getByTestId('query-builder-value').first()).toBeVisible();
      await page.keyboard.type('ja');
      await expect(page.getByTestId('query-builder-unfold')).toBeVisible();

      await page.getByTestId('query-builder-unfold').focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');

      // After "Build a search" and the link to the guide: the first button of what is under them
      await expect(page.getByTestId('query-builder-second-level').getByRole('button').first()).toBeFocused();
    });
  });

  it('says that a page beyond the last one is not there, not which results it would show', async ({ page }) => {
    await page.goto('/search?q=batavia&tab=places&page=40');

    await expect(page.getByTestId('no-such-page')).toBeVisible();
    await expect(page.getByTestId('results-status')).toHaveText('There is no page 40 of these results.');
  });

  it('names the row of a filter value by its label and its number, and says what a hit is once', async ({ page }) => {
    await page.goto('/search?q=batavia');

    await expect(facet(page, 'Language').getByRole('row', { name: /^Dutch, [\d,]+ results$/ })).toBeVisible();
    await expect(page.getByTestId('result-page').getByText(/^A hit is a marked word/)).toHaveCount(1);
  });

  it('says to a screen reader how many results a search has, that it has none, and why a tab is not searched', async ({ page }) => {
    // One status that is on the page before the search is done and gets its text then: a screen
    // reader says a text that changes, not what comes onto the page with its text
    const status = page.getByTestId('results-status');
    await page.goto('/search');
    await expect(status).toHaveRole('status');

    // What the line above the list says, once the search is done
    await search(page, 'batavia');
    await expect(resultRange(page)).toContainText('the first 10,000');
    await expect.poll(async () => (await resultRange(page).innerText()).startsWith(await status.innerText())).toBe(true);
    await expect(status).toHaveText(/^1–10 of [\d,]+ documents$/);

    // In quotes: without spelling variants, which find something for every word
    await search(page, '"xyzzyplugh"');
    await expect(status).toHaveText('No documents found.');

    await search(page, 'year:1700');
    await resultTab(page, 'Concepts').click();
    await expect(status).toHaveText(await page.getByTestId('not-searched').innerText());

    // Another page of the same search
    await resultTab(page, 'Documents').click();
    await search(page, 'batavia');
    await page.getByRole('navigation', { name: 'Pages of results' }).getByRole('button', { name: /Next/ }).click();
    await expect(status).toHaveText(/^11–20 of [\d,]+ documents$/);
  });

  it('names the two ends of the date slider and the button of a chip by what they are', async ({ page }) => {
    await page.goto('/search?q=batavia&date=1700:1710');

    await expect(facet(page, 'Date').getByRole('slider', { name: 'From year' })).toHaveAttribute('aria-valuetext', '1700');
    await expect(facet(page, 'Date').getByRole('slider', { name: 'To year' })).toHaveAttribute('aria-valuetext', '1710');
    await expect(selectedFilters(page).getByRole('button', { name: 'Remove the filter Date: 1700–1710' })).toBeVisible();
  });

  // Lighthouse sees the page as it loads, not the list of suggestions
  it('has enough contrast for every text of the list of suggestions (4.5 to 1)', async ({ page }) => {
    await page.goto('/search');
    await typeForSuggestions(page, 'profession:koop');
    await expect(suggestionList(page).getByRole('option').nth(3)).toBeVisible();
    // With a line selected: its ground is lighter
    await page.keyboard.press('ArrowDown');

    const faint = await suggestionList(page).evaluate((list) => {
      type Colour = { r: number; g: number; b: number; a: number };
      const parse = (colour: string): Colour => {
        const [r, g, b, a = 1] = (colour.match(/[\d.]+/g) ?? []).map(Number);
        return { r, g, b, a };
      };
      const over = (top: Colour, under: Colour): Colour => ({
        r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1,
      });
      const ancestors = (element: Element): Element[] => (element.parentElement ? [...ancestors(element.parentElement), element] : [element]);
      const luminance = ({ r, g, b }: Colour) => {
        const [red, green, blue] = [r, g, b].map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      };
      return [...list.querySelectorAll('*')]
        .filter((element) => [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()))
        .flatMap((element) => {
          const ground = ancestors(element).reduce((under, layer) => over(parse(getComputedStyle(layer).backgroundColor), under), { r: 0, g: 0, b: 0, a: 1 });
          const opacity = ancestors(element).reduce((all, layer) => all * Number(getComputedStyle(layer).opacity), 1);
          const colour = parse(getComputedStyle(element).color);
          const [light, dark] = [luminance(over({ ...colour, a: colour.a * opacity }, ground)), luminance(ground)].sort((a, b) => b - a);
          const contrast = (light + 0.05) / (dark + 0.05);
          return contrast < 4.5 ? [`${contrast.toFixed(2)} ${element.className}: ${element.textContent}`] : [];
        });
    });

    expect(faint).toEqual([]);
  });

  it('names every bar of the date histogram by its years, its number of results and what a press does', async ({ page }) => {
    await page.goto('/search?q=batavia');

    const bars = facet(page, 'Date').locator('svg').getByRole('button');
    await expect(bars.first()).toBeVisible();
    for (const name of await bars.evaluateAll((all) => all.map((bar) => bar.getAttribute('aria-label')))) {
      expect(name).toMatch(/^\d{4}–\d{4}: [\d,]+ results?\. Select these years$/);
    }
  });
});
