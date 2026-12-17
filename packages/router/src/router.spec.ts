import { describe, expect, it, vi } from 'vitest';
import { type AnyRoute, createMemoryHistory } from '@tanstack/react-router';
import { getRouter, provideRouterSetup, type RouterSetup } from './router';

const Page = () => null;
const homeLoader = vi.fn<() => Promise<unknown>>(() => Promise.resolve());

// Set by Vite in a build
vi.stubGlobal('__APP_VERSION__', 'test');

provideRouterSetup({
  components: { __root__: Page, '/': Page, '/search': Page } as unknown as RouterSetup['components'],
  loaders: { '/': homeLoader },
  stylesheets: { __root__: ['/assets/site.css'] },
  homeMetadata: { title: 'Home' },
  shareImage: { src: '/og.png', alt: 'Globalise' },
  fallbacks: { notFound: Page, error: Page },
});

async function rootHeadLinks() {
  const root: AnyRoute = getRouter().routesById.__root__;
  const head = await root.options.head?.({ loaderData: undefined, params: {} } as never);
  return head?.links ?? [];
}

function createRequestRouter(origin: string, path: string) {
  const router = getRouter();
  router.update({
    ...router.options,
    origin,
    isServer: true,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return router;
}

function getShareImageUrl(router: ReturnType<typeof getRouter>) {
  return router.state.matches
    .flatMap(({ meta }) => meta ?? [])
    .find((tag) => tag && 'property' in tag && tag.property === 'og:image')
    ?.content;
}

describe('the head of a route', () => {
  it('is the same for every request: the routers share the route tree', async () => {
    const first = await rootHeadLinks();
    await rootHeadLinks();
    expect(await rootHeadLinks()).toEqual(first);
    expect(first.filter((link) => link?.href === '/assets/site.css')).toHaveLength(1);
  });

  it('has the origin of its own request, also when another request comes in meanwhile', async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>();
    homeLoader.mockReturnValueOnce(promise);
    const first = createRequestRouter('https://first.example', '/');
    const firstLoad = first.load();
    await vi.waitFor(() => expect(homeLoader).toHaveBeenCalled());

    await createRequestRouter('https://second.example', '/search').load();
    resolve('loaded');
    await firstLoad;

    expect(getShareImageUrl(first)).toBe('https://first.example/og.png');
  });
});
