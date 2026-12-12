import { expect, type Locator, type Page } from '@playwright/test';
import { searchField } from './searchPage.ts';

// The + menu of the search bar, the query builder: what its tests find it by

export function menuButton(page: Page): Locator {
  return page.getByTestId('query-builder-toggle');
}

export function menu(page: Page): Locator {
  return page.getByTestId('query-builder');
}

export function menuRow(page: Page, label: string): Locator {
  return menu(page).getByRole('group', { name: label, exact: true });
}

export function menuItem(page: Page, label: string): Locator {
  return menu(page).getByRole('button', { name: label, exact: true });
}

// What opens under the groups for a thing or a field that is clicked
export function secondLevel(page: Page): Locator {
  return page.getByTestId('query-builder-second-level');
}

// The lines of the tree of values of a field, from the top
export function tree(page: Page): Locator {
  return page.getByTestId('query-builder-tree');
}

export function treeValue(page: Page, label: string): Locator {
  return tree(page).getByRole('button', { name: label, exact: true });
}

// The line under the items, about the item under the pointer or with the focus
export function detail(page: Page): Locator {
  return page.getByTestId('query-builder-detail');
}

// Opens the search page, with a query or without, and the menu. The bar is there once the page works
export async function openMenu(page: Page, query?: string) {
  await page.goto(query === undefined ? '/search' : `/search?q=${encodeURIComponent(query)}`);
  await expect(searchField(page)).toBeVisible();
  await menuButton(page).click();
  await expect(menu(page)).toBeVisible();
}
