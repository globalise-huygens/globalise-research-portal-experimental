import { expect, test as it, type Locator, type Page } from '@playwright/test';
import { detail, menu, menuButton, menuItem, menuRow, secondLevel, tree } from './queryBuilderPage.ts';
import { expectResultsLoaded, queryProblems, resultTab, results, searchField, suggestions } from './searchPage.ts';

const describe = it.describe;

// Everything that the + menu offers finds something: the example of every item, the ways to search
// a mention, and the values of its trees. The items are read from the menu itself, so an item that
// is added is checked too. The tests go one item at a time and take minutes; they run side by side
describe.configure({ mode: 'parallel' });

// A word that no text and no record has, in quotes: without them it is also searched in its
// spelling variants, of which one is found. A page that is opened with it lists nothing, so a result
// that is listed afterwards is a result of what the menu wrote, and not one that was there already
const nothing = '%22xyzzyqq%22';

// The rows whose fields are of the records of one tab, and of no document: where their results are
const tabOfField: Record<string, string> = { 'country:': 'Places', 'scheme:': 'Concepts', 'collection:': 'Concepts' };

// What a thing writes when it is clicked, for the things that are not named as their field is
const things = ['Person', 'Place', 'Ship', 'Organisation / polity', 'Concept', 'Event'];

// The seven categories of the event ontology, and the kinds of concepts that the texts are tagged with
const eventCategories = [
  'Movement & transport', 'Possession, trade, finances', 'Communication & meetings', 'Relations, employment, leadership',
  'Coercion, control, punishment', 'Conflict & violence', 'Improvement & deterioration',
];
const kindsOfConcepts = [
  'Occupations', 'Person attributes', 'Ethnic, religious and caste categories', 'Statuses', 'Ship types', 'Commodities', 'Documents',
];

// A name to type for "A known …" of a field, of which the suggestions have a record with documents
const knownNames: Record<string, string> = { person: 'specx', place: 'bantam', origin: 'engeland', ship: 'hollandia', organisation: 'compagnie' };

// Letters to type for "A word in … mentions" of a field: a part of a word that the texts tag as it.
// Not a part that thousands of words have (`*jan*`): the index reads every word for such a
// pattern, and with three test runs at once it got no answer in its eight seconds
const partsOfWords: Record<string, string> = {
  person: 'swaard', profession: 'coopm', attribute: 'heer', identity: 'moor', status: 'vrij', place: 'bant', origin: 'engels',
  ship: 'leeuw', shiptype: 'jacht', organisation: 'comp', commodity: 'peper', document: 'brie',
};

describe('the + menu finds something', () => {
  it('lists the things, the event categories and the kinds of concepts that these tests go through', async ({ page }) => {
    await openMenuOnNothing(page);

    await expect(menuRow(page, 'Mentions').getByRole('button')).toHaveText(things);
    await menuItem(page, 'Event').click();
    await expect(tree(page).first().getByTestId('query-builder-value')).toHaveText(eventCategories);
    await menuItem(page, 'Concept').click();
    await expect(tree(page).first().getByTestId('query-builder-value')).toHaveText(kindsOfConcepts);
  });

  it('with the example of every item, and of every field of a thing', async ({ page }) => {
    it.setTimeout(600_000);
    await openMenuOnNothing(page);
    // Every item of the rows, and under a thing the fields of its second level
    const rows = await menu(page).getByRole('toolbar').getByRole('group').evaluateAll((groups) => groups
      .filter((group) => group.querySelector('h3'))
      .map((group) => [...group.querySelectorAll('button')].map((button) => button.textContent.trim())));
    const items: { thing?: string; item: string }[] = [];
    for (const item of rows.flat()) {
      items.push({ item });
      if (things.includes(item)) {
        await menuItem(page, item).click();
        const fields = await secondLevel(page).getByRole('group', { name: /^The fields of/ }).getByRole('button').allInnerTexts();
        items.push(...fields.map((field) => ({ thing: item, item: field.trim() })));
      }
    }
    expect(items.length).toBeGreaterThan(40);

    const tried = new Set<string>();
    for (const { thing, item } of items) {
      await openMenuOnNothing(page);
      if (thing) {
        await menuItem(page, thing).click();
      }
      const button = thing ? secondLevel(page).getByRole('button', { name: item, exact: true }) : menuItem(page, item);
      await button.hover();
      const example = detail(page).getByRole('button', { name: /^Try / });
      await expect(detail(page).locator('p code'), `the line about ${item}`).toHaveText(things.includes(item) ? /:$/ : item);
      const query = (await example.innerText()).replace(/^Try\s+/, '');
      // An example is searched once: a thing has that of its own field
      if (!tried.has(query)) {
        tried.add(query);
        await example.click();
        await expectFinds(page, `the example of ${thing ? `${thing} › ` : ''}${item}: ${query}`, tabOfField[item]);
      }
    }
    expect(tried.size).toBeGreaterThan(30);
  });

  it('with every way to search a mention: any of the kind, a word in the mentions, and a known record', async ({ page }) => {
    it.setTimeout(600_000);
    // The fields with ways, per thing: read from the menu
    await openMenuOnNothing(page);
    const fields: { thing: string; field: string; ways: string[] }[] = [];
    for (const thing of things) {
      await menuItem(page, thing).click();
      const listed = await secondLevel(page).getByRole('group', { name: /^The fields of/ }).getByRole('button').allInnerTexts();
      // A thing with one field has no line of fields: its ways are those of the thing
      for (const field of listed.length > 0 ? listed.map((label) => label.trim()) : [undefined]) {
        if (field) {
          await secondLevel(page).getByRole('button', { name: field, exact: true }).click();
        }
        const ways = await waysOf(page).allInnerTexts();
        fields.push({ thing, field: field ?? '', ways: ways.map((way) => way.replace(/\s+/g, ' ').trim()) });
      }
    }
    const tried = new Set<string>();
    const all = fields.flatMap(({ thing, field, ways }) => ways.map((way) => ({ thing, field, way })));
    expect(all.length).toBeGreaterThan(20);

    for (const { thing, field, way } of all) {
      // The way as it is written: `person:*`, `person:*…*`, `person:`. A field of two things is tried once
      const code = way.slice(way.lastIndexOf(' ') + 1);
      if (tried.has(code)) {
        continue;
      }
      tried.add(code);
      await openMenuOnNothing(page);
      await menuItem(page, thing).click();
      if (field) {
        await secondLevel(page).getByRole('button', { name: field, exact: true }).click();
      }
      await waysOf(page).filter({ hasText: code }).first().click();
      if (code.endsWith(':*…*')) {
        const letters = partsOfWords[code.slice(0, code.indexOf(':'))];
        expect(letters, `letters to type for ${code}`).toBeDefined();
        await page.keyboard.type(letters);
      } else if (code.endsWith(':')) {
        const name = knownNames[code.slice(0, -1)];
        expect(name, `a name to type for ${code}`).toBeDefined();
        await page.keyboard.type(name);
        // The first record that documents are found for
        await suggestions(page).filter({ hasText: /[1-9][\d,]* documents?/ }).first().click();
      }
      await searchField(page).press('Enter');
      await expectFinds(page, `${thing} › ${way}`);
    }
  });

  for (const category of eventCategories) {
    it(`with every event of ${category}, and with all of them`, async ({ page }) => {
      it.setTimeout(600_000);
      const open = async () => {
        await openMenuOnNothing(page);
        await menuItem(page, 'Event').click();
        await treeValueOf(tree(page).first(), category).click();
        await expect(tree(page).nth(1).getByTestId('query-builder-all')).toBeVisible();
      };
      await open();
      const classes = await tree(page).nth(1).getByTestId('query-builder-value').allInnerTexts();
      expect(classes.length).toBeGreaterThan(0);

      await tree(page).nth(1).getByTestId('query-builder-all').click();
      await searchField(page).press('Enter');
      await expectFinds(page, `all of ${category}`);
      for (const eventClass of classes) {
        await open();
        await treeValueOf(tree(page).nth(1), eventClass).click();
        await searchField(page).press('Enter');
        await expectFinds(page, `${category} › ${eventClass}`);
      }
    });
  }

  for (const kind of kindsOfConcepts) {
    it(`with all ${kind.toLowerCase()}, and with every concept right below them`, async ({ page }) => {
      it.setTimeout(600_000);
      const open = async () => {
        await openMenuOnNothing(page);
        await menuItem(page, 'Concept').click();
        await treeValueOf(tree(page).first(), kind).click();
        await expect(tree(page).nth(1).getByTestId('query-builder-all')).toBeVisible();
      };
      await open();
      const concepts = await tree(page).nth(1).getByTestId('query-builder-value').allInnerTexts();
      expect(concepts.length).toBeGreaterThan(0);

      // All of the kind: every mention of it
      await tree(page).nth(1).getByTestId('query-builder-all').click();
      await searchField(page).press('Enter');
      await expectFinds(page, `all of ${kind}`);
      for (const concept of concepts) {
        await open();
        await pickWithBelow(page, 1, concept);
        await searchField(page).press('Enter');
        await expectFinds(page, `${kind} › ${concept}`);
      }
    });
  }

  it('with the first value of the tree of every field that has one', async ({ page }) => {
    it.setTimeout(600_000);
    // The fields with a tree, by the thing that they are listed with; a document type is no mention
    const withTree: [thing: string | undefined, field: string][] = [
      ['Person', 'profession:'], ['Person', 'attribute:'], ['Person', 'identity:'], ['Person', 'status:'],
      ['Ship', 'shiptype:'], ['Concept', 'commodity:'], ['Concept', 'document:'], [undefined, 'doctype:'],
    ];
    for (const [thing, field] of withTree) {
      await openMenuOnNothing(page);
      if (thing) {
        await menuItem(page, thing).click();
        await secondLevel(page).getByRole('button', { name: field, exact: true }).click();
      } else {
        await menuItem(page, field).click();
      }
      const first = tree(page).first().getByTestId('query-builder-value').first();
      await expect(first, `the tree of ${field}`).toBeVisible();
      await pickWithBelow(page, 0, (await first.innerText()).trim());
      await searchField(page).press('Enter');
      await expectFinds(page, `the first value of ${field}`);
    }
  });
});

// The search page with a query that finds nothing, an empty bar, and the menu open
async function openMenuOnNothing(page: Page) {
  await page.goto(`/search?q=${nothing}`);
  await expect(searchField(page)).toBeVisible();
  await expectResultsLoaded(page);
  await expect(results(page)).toHaveCount(0);
  await searchField(page).press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await menuButton(page).click();
  await expect(menu(page)).toBeVisible();
}

// The ways to search the field whose second level is open
function waysOf(page: Page): Locator {
  return secondLevel(page).getByRole('group', { name: 'Ways to search' }).getByRole('button');
}

function treeValueOf(line: Locator, label: string): Locator {
  return line.getByTestId('query-builder-value').filter({ hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) });
}

/**
 * Picks a value of a line of a tree with everything below it. A value with values below it opens
 * them, and has "All of …" in the next line. A group that is too large to search as one has no
 * "All of …": then what is below it is there to pick, and its first value is picked.
 */
async function pickWithBelow(page: Page, line: number, label: string) {
  const value = treeValueOf(tree(page).nth(line), label);
  const opens = await value.getAttribute('aria-expanded') !== null;
  await value.click();
  if (!opens) {
    return;
  }
  const below = tree(page).nth(line + 1);
  await expect(below.getByTestId('query-builder-value').first(), `what is below ${label}`).toBeVisible();
  if (await below.getByTestId('query-builder-all').count() > 0) {
    await below.getByTestId('query-builder-all').click();
  } else {
    await pickWithBelow(page, line + 1, (await below.getByTestId('query-builder-value').first().innerText()).trim());
  }
}

// A search that was just started lists a result: on the Documents tab, or on the tab of a field of records
async function expectFinds(page: Page, what: string, tab?: string) {
  await expect(page, what).not.toHaveURL(new RegExp(`q=${nothing}(&|$)`));
  await expect(queryProblems(page), what).toBeHidden();
  if (tab) {
    await resultTab(page, tab).click();
  }
  await expect(results(page).first(), what).toBeVisible({ timeout: 30_000 });
}
