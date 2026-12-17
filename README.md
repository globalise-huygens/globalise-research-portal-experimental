# Globalise Research Portal

The research portal of [Globalise](https://globalise.nl): a website to search and read the
archives of the Dutch East India Company (VOC), mostly 1605–1794. It gives access to about 4.8
million scanned pages with their machine transcriptions, the documents reconstructed from them,
their automatic annotations, and the reference data of persons, places, ships, organisations and
concepts.

Live: https://globalise.nl/ (this repository, branch `search-vibe`). Demo of upstream `main`:
https://dev.globalise.nl/

What you can do with it:

- **Search** the documents, persons, places, ships and more at `/search`, with a query language,
  suggestions, filters and spelling variants. See [MANUAL.md](MANUAL.md) for how to use it.
- **Read** a document in the viewer: the scan next to its transcription, as diplomatic or plain
  text, with its annotations, metadata and an English machine translation, and with the hits of a
  search marked.
- **Look up** a person, place, ship, organisation or concept on its object card.
- **Learn** from the editorial pages: guides, background and blog posts, from the
  [content repository](https://github.com/globalise-huygens/globalise-portal-content).

Docs:

- [Architecture](ARCHITECTURE.md): how the search is built and how it uses the other packages
- [Manual](MANUAL.md): how to search, with example queries
- [Decisions](DECISIONS.md): what was decided and why, task by task ([TASKS.md](TASKS.md))
- [Content](packages/content/README.md): (package) editorial pages
- [Design](packages/design/README.md): (package) design system and naming
- [Diplomatic](packages/diplomatic/README.md): (package) diplomatic view

## How it is built

A server-rendered React app in TypeScript, made with [TanStack Start](https://tanstack.com/start)
(TanStack Router and Query) on Vite, with MUI and React Aria for the components. It is a pnpm
monorepo: the app in `packages/app` puts together the packages next to it.

| Package | What it is |
| --- | --- |
| `app` | the app: pages, server functions, and `server.js` that serves the build |
| `router` | the routes, their url parameters and the page metadata |
| `search` | the search page, on Elasticsearch |
| `searchfield` | the search bar and the parser of the query language (`@knaw-huc/searchfield`) |
| `manifest` | the viewer of a document or scan (IIIF, OpenSeadragon) |
| `facsimile`, `diplomatic`, `plain` | the views of a transcription: on the scan, as diplomatic text, as plain text and translation |
| `metadata`, `object-card` | the metadata panel of the viewer, and the cards of persons, places and other records |
| `map` | the globe and maps |
| `content` | turns the editorial pages of the content repository into json for the app |
| `design` | the reusable components and the look of the portal |
| `common` | the types and helpers that the packages share |
| `e2e` | the end-to-end tests (Playwright) |

The app reads its data from:

- **Elasticsearch** at `https://search.globalise.nl`: the indexes of the documents and the
  reference data. Spelling variants come from the query expansion service kweepeer.
- **IIIF**: the manifests and images of the scans.
- **An SQLite database** (`GLOBALISE_DB`): where each word of a transcription is on its scan,
  to mark the hits of a search in the viewer. It is not in this repository.
- **The built content** (`GLOBALISE_CONTENT`): the json that `pnpm content:build` writes from the
  `content` submodule.

## Run it

Needs Node 22.18 or later and pnpm 11 (the version is in `package.json`).

```sh
pnpm install
pnpm content:init       # check out the content repository as a submodule
pnpm content:build      # build the editorial pages into packages/app/dist/content
pnpm start              # then open http://localhost:5173
```

`pnpm start` runs the dev server with the database at `data/globalise.db` and the content at
`packages/app/dist/content`. Without the database the app runs, but the hits of a search are not
marked on their scan. To use a database elsewhere, run
`GLOBALISE_DB=<path> pnpm --filter @globalise/app dev`.

Other commands:

- Test: `pnpm test` (unit tests, Vitest)
- E2e: `pnpm --filter @globalise/e2e exec playwright test` (against the live index; see
  ARCHITECTURE.md, "Tests")
- Check types: `pnpm typecheck`
- Lint: `pnpm lint`
- Build: `pnpm build` (tests, types, lint, then the app; run `pnpm content:build` again after it,
  because the build empties `dist`)
- Serve the build: `pnpm serve`

### With Docker

The `Dockerfile` builds the app with its content into an image. CI builds it on every push and
publishes it to `ghcr.io/globalise-huygens/globalise-research-portal-experimental`: from
`search-vibe` with the tag `search-vibe`, and from a version tag (such as `v1.0.1-e`) with that
tag.

`docker-compose.yaml` is an example setup with an nginx proxy and a mounted database.
Start it with `docker compose up -d`, and open http://127.0.0.1:3000.

- the SQLite database is mounted from `./data/globalise.db` to `/data/globalise.db`, and
  configured with `GLOBALISE_DB`
- `SEARCH_LOG_DB`, `MCP_LOG_DB` and `SITEMAP_DIR` are the query log, the MCP log and the sitemap;
  leave them out to keep or serve none (ARCHITECTURE.md, "The query log", "The MCP log", "The
  sitemap")
- server functions return a 503 when the event loop lags more than `MAX_LAG` ms; default `70`
- `nginx` is published on port 3000

## Packages

Adding a new package:

- add path to root tsconfig.json
- add dependency to consuming package.json
- add path to consuming tsconfig.json

## Social sharing images

Pages use the 1200 × 630 PNG at `packages/app/public/og/globalise.png` by default.
Content pages with an editorial `hero.src` use that image instead, together with
`hero.alt` (or the page title when alt text is unavailable). Hero dimensions are
not inferred from the default card. Image URLs are resolved against the serving
origin during server rendering and client navigation.

Edit `packages/app/seo/card.html` to change the default card. Its logo is a static
export of the existing design-system `LogoLockup`; its manuscript image comes
from the content repository's Gazetteer article (`Liesvelt.jpg`), credited there
to Nationaal Archief under CC0. The source assets are kept alongside the template
so regeneration does not depend on the content build or a network request.

Regenerate the checked-in PNG using `pnpm seo:image` after installing the e2e
Playwright browser (`pnpm --filter @globalise/e2e exec playwright install chromium`).
To use an installed Google Chrome instead, run `PLAYWRIGHT_CHANNEL=chrome pnpm seo:image`.
The generator uses the existing e2e Playwright dependency; it is not needed by
the production app. Inspect the regenerated PNG before committing it.

`robots.txt` allows all crawling and names the sitemap at
`https://globalise.nl/sitemap.xml`. The sitemap is written by `pnpm sitemap:build`
and served from the folder `SITEMAP_DIR`; see ARCHITECTURE.md, "The sitemap".
Canonical URLs are not set yet.

## Cite and license

To cite the portal, use [CITATION.cff](CITATION.cff); GitHub shows it as "Cite this repository".

The code is licensed under the [EUPL v1.2](LICENSE), the European Union Public Licence. The data
that the portal shows, and the editorial pages, have their own licences.
