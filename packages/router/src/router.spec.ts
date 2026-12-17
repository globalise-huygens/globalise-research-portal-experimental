import { describe, expect, it, vi } from 'vitest';
import type { AnyRoute } from '@tanstack/react-router';
import { getRouter, provideRouterSetup, type RouterSetup } from './router';

const Page = () => null;

// Set by Vite in a build
vi.stubGlobal('__APP_VERSION__', 'test');

provideRouterSetup({
  components: { __root__: Page, '/': Page } as unknown as RouterSetup['components'],
  loaders: {},
  stylesheets: { __root__: ['/assets/site.css'] },
  fallbacks: { notFound: Page, error: Page },
});

async function rootHeadLinks() {
  const root: AnyRoute = getRouter().routesById.__root__;
  const head = await root.options.head?.({ loaderData: undefined, params: {} } as never);
  return head?.links ?? [];
}

describe('the head of a route', () => {
  it('is the same for every request: the routers share the route tree', async () => {
    const first = await rootHeadLinks();
    await rootHeadLinks();
    expect(await rootHeadLinks()).toEqual(first);
    expect(first.filter((link) => link?.href === '/assets/site.css')).toHaveLength(1);
  });
});
