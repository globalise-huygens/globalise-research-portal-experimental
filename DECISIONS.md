# Decisions

Logs from old to new: what was decided and why?

Older decisions are never changed. A decision that no longer holds is replaced by a new one that
names the old one and gives the reason.

## Task 1: baseline (2 December 2026)

### 1. Live indexes: nothing changed since the snapshot in TASKS.md

Checked `/_cat/indices`, `/_cat/aliases` and the mappings of `documents`, `autocomplete` and
`persons` on 2 December 2026. Indexes, aliases and document counts are the same as the snapshot of
2 December in TASKS.md. This is the snapshot to compare with in task 2.

| Index | Documents | Fields in the mapping |
| --- | --- | --- |
| `documents` → `annotated-documents.2026.11.05` | 337,817 | `annotatedText` (annotated_text), `title` (text), `archiveDescription`, `dateBucket`, `id`, `identifier`, `inventoryNumber`, `name`, `settlement` (keyword), `startDate`, `endDate` (date), `scanCount` (integer), `documentTypeIdPaths`, `eadIdPaths`, `professionIdPaths` (text, with `.tree`) |
| `autocomplete` | 771,467 | `labels` (completion), `type`, `identifier` (keyword). `preferredLabel` is in the source, not in the mapping. Types: Person 728,921, Ship 23,388, Concept 9,336, Place 7,207, FinancialExchange 2,068, Polity 277, Group 270 |
| `persons` → `persons.2026.11.04` | 729,245 | `identifier`, `titles`, `occupations`, `statuses`, `identities`, `relations` (keyword), `start`, `end` (date), `occupationIdPaths`, `statusIdPaths`, `identityIdPaths` (text, with `.tree`) |

What the data showed, for the tasks that need it:

- **No translation field** in `documents` yet (task 3).
- **`dateBucket` is empty**: no document has a value. The copied facet code asks for `dateBuckets`,
  which does not exist. `startDate` is filled for every document (1600 to 1805), so the date
  filter and histogram of tasks 3 and 7 can use `startDate` and `endDate`.
- **`documentTypeIdPaths` is filled for 24 documents** of 337,817. `eadIdPaths` is filled for all,
  `professionIdPaths` for 313,967. The Document Type facet stays nearly empty until the reindex.
- The open points of the snapshot (which organisation index, `persons` or `person-objects`) are
  not touched by task 1 and stay open for tasks 5 and 6.

### 2. Task branches are named `search-vibe-<task-id>-<short-name>`

The rules ask for `search-vibe/<task-id>-<short-name>`. Git cannot create that branch while the
branch `search-vibe` exists: a branch name cannot be both a branch and a folder of branches
(`cannot lock ref 'refs/heads/search-vibe/1-baseline': 'refs/heads/search-vibe' exists`). GitHub
has the same limit. The nearest name that works replaces the slash by a hyphen:
`search-vibe-1-baseline`. Everything else of the rule holds: branched from `search-vibe`, one pull
request into `search-vibe`, never merged by Claude.

To get the names of the rules, `search-vibe` itself would have to be renamed, which also means
changing the image build workflow (outside this package). Question for Lodewijk: is the hyphen
fine?

### 3. The search page is copied from `@globalise/search` as a whole, once

Task 1 says: build the page from what `@globalise/search` exports, and copy only what must change.
The package exports the page as one closed component (`Search`), plus `getSearchState`,
`getManifestSearchState` and `highlightDocumentQueryOptions`. None of the parts of the page are
exported, so a part cannot be replaced without owning the whole page, and every task from 2 to 8
replaces a part.

Options:

- **Render `Search` of `@globalise/search` and copy nothing.** Meets the criteria of task 1, but
  the first task that changes anything must then copy the whole page together with its own work.
- **Copy the whole page now, unchanged, in its own commit** (chosen). The copy is checked against
  the current search by an end-to-end test, and later commits show only real changes. This also
  follows decision 6 of TASKS.md: prefer copying over working around.

What is imported instead of copied: everything that is exported and does not have to change
(`getSearchState`), and the highlighting for the viewer, which stays in `@globalise/search`. The
full list of copies is in ARCHITECTURE.md.

Cost: the app loads both packages, so the server fetches the labels of the facets once for each
package.

### 4. Known gaps of the current search are kept in the copy

The baseline is the current search, with what it does not do yet. Kept on purpose, with the task
that solves it:

- The date range does not filter, and its histogram shows example numbers (tasks 3 and 7).
- A result shows "TODO" for its dates, scans and archive, and the raw result as JSON (tasks 6
  and 8).
- `sort` and `page` are read from and kept in the url, but do not change the results. Selecting a
  facet drops them from the url. More results load by scrolling (task 6).
- A query with a mistake (an unclosed bracket or quote, `near(a)`) is searched as well as possible
  without a message (tasks 2 and 4).
- A place or person picked from the suggestions is searched by its label as plain words (task 3).
- The selected query expansions are shown but do not change the search: nothing sends them to
  Elasticsearch. Task 3 says expansion "still applies" to plain words; in the current code it
  never did, so task 3 has to build it.

### 5. A failed or empty search shows a message (more than the current search)

The definition of done says the search never shows a blank page or an uncaught error. The current
search does both: `type:constructor` replaces the whole page, navigation included, with the error
page of the route ("Something went wrong!"), and a search that finds nothing leaves the list blank.

Added in this package: `RequestErrorBoundary` around the result list and around each facet, and
"No documents found." in the result list. The boundary uses `CatchBoundary` of TanStack Router,
which is already a dependency; there was no error boundary in the repo to reuse. It resets on the
next search.

Not solved: the message appears after about 8 seconds, because the request is retried three times
first (the default of TanStack Query). Kept, because retries help with a network error, and tasks
2 and 4 report a query error before any request is sent. The retry message for failed requests is
task 12.

### 6. Query expansion is tested with a mocked service

`https://kweepeer.dev.huc.knaw.nl` answers 403 from outside the HuC network, for the current
search too. The page then shows no expansions, and searches as usual. The end-to-end tests cover
both: the service mocked with one expansion of *paard*, and the service answering 403. The real
expansions were not seen while building this task. Question for the dev team: will the service be reachable
for the portal at launch?

### 7. End-to-end tests compare with the current search, on two dev servers

"Shows the same results as the current search" is tested literally: `sameAsCurrentSearch` opens
the same url in this search (dev server with `VITE_SEARCH_VIBE=true`) and in the current search
(dev server without the flag) and compares titles, snippets, selected filters, facet values with
their counts, and the url. It was checked that the test fails when the two differ.

- The tests and their config are in `e2e/` of this package, with the setup of `packages/e2e`
  (`@playwright/test` 1.61.1, already in the lockfile). The folder has its own `tsconfig.json`, so
  the tests get Node types without giving them to the browser code.
- The config starts both dev servers when they are not running. Two Vite dev servers of the same
  app ran side by side without problems.
- The example of task 1, `/search?q=paard&document_type=…`, finds nothing, because no document with
  *paard* has a document type (see decision 1). It is compared anyway (both find nothing), next to
  urls that do find documents: a profession, an archive with `sort` and `page`, and a document
  type without a query (18 documents).
- The offset database `data/globalise.db` (P6) is not in this checkout. The tests ran with
  `GLOBALISE_DB` pointing to the database of the sibling checkout `../globalise-research-portal`.

### 8. Dependencies follow `@globalise/search`

`package.json` lists the same dependencies as `@globalise/search`, plus `@globalise/search` itself
and `@playwright/test`. No new dependencies in the lockfile. Like `@globalise/search`, the package
uses `@tanstack/react-query`, `@tanstack/react-start` and `@tanstack/react-router` without listing
them: they come with the app.

### 9. Code review of task 1: what changed, and what replaces decision 5

A fresh session ran `/code-review` on the branch. Seven findings; each is fixed or answered here.

1. **"Scrolling stops loading results after a search that found nothing."** Not reproduced: in the
   browser, more results load after an empty search, with and without the change. Still, the list
   now always contains the element that triggers loading, so this does not depend on how React
   treats a list that was hidden. New test: "loads more results at the end of the list, also after
   a search that found nothing".
2. **A failed search stayed failed.** True, and it replaces a line of decision 5 ("It resets on the
   next search"): TanStack Query keeps a failed request for five minutes and showed it again as
   failed without asking the server, for example after searching something else and coming back.
   Now `RequestErrorBoundary` forgets failed requests when it shows its message, and the message
   has a "Try again" button. Every later search asks the server again. New tests: "sends a failed
   search again with Try again" and "… when it is searched again later".
3. **One failed request for the values of a facet broke that facet for every visitor until the
   server restarts.** True, and it comes from the copied code: the server keeps the values of a
   facet without a query in memory, also when the request failed. Fixed in this package
   (`elasticsearch/cachePromise.ts`, with unit tests). `@globalise/search` still has it; reported
   in the pull request under "Needed outside this package".
4. **The reason of a failed search could be an internal message** of Elasticsearch or of the
   validation. True. This replaces the other line of decision 5 (the reason in the result list):
   the message is now the same for every failure, "This search could not be run. Check the query,
   or try again." Messages that name the mistake in a query come with tasks 2 and 4, before a
   request is sent.
5. **The tests could run against the wrong search**, when a dev server of the current search was
   already running on port 5173. Fixed: the tests use their own ports, 5183 and 5184.
6. **The path of the database was wrong for a checkout in a folder with a space.** Fixed
   (`fileURLToPath`).
7. **The branch name does not follow the rule.** See decision 2: waiting for Lodewijk's answer.

The review also found three sentences in the docs that did not match the code. They are corrected.

### 10. The search-to-viewer test is retried, because the viewer is flaky

`searchToViewer` ("opens the first snippet on scan with hit highlighted") fails now and then: the
viewer opens at scan 601 with the search hits, but the text is not scrolled to the hit, so the hit
is not on screen. Run six times one after another, it failed 3 times against the current search
(no code of this package involved) and 1 time against this search. The second test, with the
diplomatic view, did not fail.

The cause is in the viewer, outside this package, so it is not solved here. The two tests of this
file are retried up to two times, so the test run stays usable for the next tasks; Playwright
reports a test that needed a retry as "flaky". No other test is retried. Reported in the pull
request under "Needed outside this package".

### 11. The review of GitHub Copilot on the pull request

Copilot reviewed the first push of the pull request and left five comments. Three were the same
as findings 1, 2 and 3 of decision 9, already fixed. The other two came with the copied code and
are fixed in this package:

- **The open and close buttons of the facets were all called "Close" or "Open"** for a screen
  reader, without the name of the facet. They are now called "Close Archive", "Open Date", and so
  on. `@globalise/search` still has this.
- **When loading more results failed, nothing told the user.** The list now says "More results
  could not be loaded." with "Try again". New test: "tells when more results cannot be loaded, and
  loads them with Try again".

### 12. Answers of Lodewijk on the open questions of task 1 (2 December 2026)

- **Branch names: the hyphen is fine.** Task branches are named `search-vibe-<task-id>-<short-name>`
  from here on. This settles the question of decision 2.
- **Query expansion runs at `https://kweepeer.globalise.nl`.** This replaces decision 6. The search
  of this package now asks that address; it answers from every network. The end-to-end test of the
  expansions no longer mocks the service: it checks the real variants of *paard*. Only the test
  for a service that does not answer still mocks it. `@globalise/search` still asks the old
  address (`kweepeer.dev.huc.knaw.nl`), which answers 403 outside the HuC network, so the current
  search shows no expansions there. Reported in the pull request.
- **A new offset database is at `/Volumes/storage/globalise.db`** on Lodewijk's machine (P6). Run
  the tests with `GLOBALISE_DB=/Volumes/storage/globalise.db`. All 24 end-to-end tests pass with it.

The flaky viewer test of decision 10 is not caused by the old database. With the new one, the test
"opens the first snippet on scan with hit highlighted" was run eight times one after another on
each search, each run with up to two retries: this search passed 5 times at once, 2 times after a
retry and failed 1 time; the current search passed 4 times at once, 2 times after a retry and
failed 2 times. So the two retries of decision 10 are not always enough, and the cause stays in
the viewer.

## Setup change (2 December 2026, afternoon)

### 13. The search is built in `packages/search` itself; task 1 moved there

The dev team revised upstream PR #296: no separate `search-vibe` package, no `VITE_SEARCH_VIBE`
flag, and the rules (`CLAUDE.md`) and these docs at the root of the repo. Lodewijk merged the
revision into the fork (PR #3). This replaces decision 3 (the copy), decision 7 (comparing with the
current search on two dev servers) and decision 8 (dependencies of the copy).

Task 1 was moved, not redone (PR "Move task 1 into packages/search", by Claude Opus 5.5):

- The changes made in the copy after copying it (commits `02ba215f..c7494ddf`) were replayed on
  `packages/search` unchanged. `packages/search/src` now equals the final copy, apart from the
  name of the page component (`SearchVibe` → `Search`). The known gap of decision 4 that task 1
  fixed in the copy (a failed facet request cached until a restart) is now fixed in the search
  itself.
- The end-to-end tests moved to `packages/e2e`: `searchPage`, `searchUrl` and their helper as they
  were; the retries of decision 10 went to the existing `searchToViewer`; `sameAsCurrentSearch`
  was dropped, because there is only one search left to compare. The Playwright config of
  `packages/e2e` now starts the app itself, with `GLOBALISE_DB`, as the config of the copy did.
- The docs moved to the root. `ARCHITECTURE.md` was rewritten for `packages/search`; this file
  keeps the earlier decisions as they were; `MANUAL.md` is the manual of the copy, with the
  reference to the flag removed. The screenshots of task 1 are in `docs/screenshots/task-1`. The
  branch `search-vibe-1-baseline` stays, because PR #2 shows its screenshots from there.

Checked after the move: `pnpm build` passes (350 unit tests), and all 19 end-to-end tests pass
with `GLOBALISE_DB=/Volumes/storage/globalise.db` (the viewer test needed its retry once, as in
decision 12).

## Task 2: the query language (2 December 2026)

### 14. Live indexes: nothing changed since decision 1

Checked `/_cat/indices`, `/_cat/aliases` and the mapping of `documents` on 2 December 2026, at the
start of task 2. Indexes, aliases, document counts and the fields of `documents` are the same as in
decision 1. There is still no translation field, so the parser takes `translation:` from the field
registry (decision 21), and the compiler of task 3 has to wait for the field.

### 15. Open upstream pull requests that touch the parser

Checked the open pull requests of `globalise-huygens/globalise-research-portal` for changes to
`packages/searchfield` and the parsing in `packages/search`:

- **#289** (query expansion, Sebastiaan) adds `queryExpansion/getExpandableTerms.ts`, which walks the
  query tree with a `switch` that must handle every node type, and gives `getSearchState` a second
  argument. Its `getSearchState` change fits this task's (which only passes the fields to the
  parser). When #289 is brought in, `getExpandableTerms` needs cases for the new node types:
  `proximity` like `near`, and nothing to expand for `wildcard`, `any`, `year` and either side of
  `not-in` (as task 3 asks). Task 3 builds query expansion on #289.
- **#281 and #282** (query guide, Jona) add `insertQuery` to the bar. It finds the clause at the
  cursor by the `Clause` nodes of the grammar, which this task keeps. Relevant for task 9.
- Nothing else touches the parser or the grammar.

### 16. The grammar knows no field names; the field list does

Any word before a `:` is a field in the grammar. What a field means comes from a list of fields
that the parser takes as an option (`getQuery(source, { fields })`): name, aliases and kind. The
search passes the field registry of `packages/search` (decision 21). Without a list, every field is
used as written, as before: `@knaw-huc/searchfield` stays usable on its own.

The kind tells the parser what it needs to know: a `year` field takes a year or a range; a
`translation` field takes a search in another text, without pills; a `region` field can't be
searched; and the positional kinds (`object`, `property`, `category`, `concept`), which are
annotations at the positions of their words, are the only fields allowed inside `( … )~N` and after
`NOT IN`. `year` has a kind of its own, though task 3 counts it as document metadata, because its
value is parsed differently.

### 17. `NOT IN` is read by a small tokenizer, so `IN` stays a word

`batavia NOT IN place` and `peper NOT nagelen` start the same. A grammar rule for `NOT IN` makes
the parser choose between the two at `NOT`, before it sees what follows, and it read
`peper NOT nagelen` as a broken `NOT IN`. Lezer's answer for this is an external tokenizer
(`lucene/tokens.ts`, `@lezer/lr` is already a dependency): it reads `NOT IN` as one token only where
the parser can use it (after a term) and only when `IN` is a whole word. So `peper NOT INdia`,
`a IN b` and a query that starts with `NOT IN` keep their old meaning.

### 18. Numbers are words; `~N` and `^N` are single tokens

In the old grammar a number was an `Integer` token, not a word, so `1680` and `year:1680-1690`
could not be parsed at all. Now `~` with its number (`~5`) and `^` with its boost are one token
each, and a number is an ordinary word. The distance of `near(a, b, 5)` is read from its last
argument. Old queries parse as before.

### 19. New node types next to the old ones

The query tree gets `wildcard` (`*javaans*`, `j?cob`), `any` (`ship:*`, `translation:*`), `year`,
`proximity` (`( … )~N`) and `not-in`. `prefix-wildcard` stays for a trailing `*` (`slav*`), and
`near`, `containing` and `notcontaining` stay for the old functions, so that the compiler keeps
working and old links print as they were written. A picked suggestion (`entity`) gets the field
of its type, when the registry has one: `@{Group|…}` is an organisation.

How operators bind, from tight to loose: `NOT`, `NOT IN`, `AND`, `OR`, and then the space between
terms. So `peper OR nagelen Banda` is `(peper OR nagelen) AND Banda`, as in the prototype, and
`(slaa* OR slav* place:*javaans*)~5` needs no inner brackets. AND and OR are flattened:
`a OR (b OR c)` is one OR of three terms.

### 20. Diagnostics: errors and warnings

Each diagnostic has a position in the query, a severity and a short message that says what to
do. An **error** means the query can't be searched as written; task 4 shows it under the bar and
doesn't search until it is fixed. A **warning** means it is searched, but maybe not as the user
thinks. Until task 4, the page searches the part of a query that can be read, as it did before.

Choices the spec leaves open:

- **An unknown field is searched as the text it is**: `Comp:s` (a common abbreviation in the
  texts) becomes the word `Comp:s`, with the warning "“Comp:” is not a field; searched as text."
  The standard tokenizer keeps `comp:s` together as one word, in the texts and in the query, so this
  finds the abbreviation as written.
- **Regions (`header:`, `margin:`, `text:`) are errors.** The prototype searched them in the whole
  document with a note. Since 24 November they are out of scope, and searching the whole document
  without asking would give results the user didn't ask for.
- **Beyond the list of task 2:** a field that is not in the text (`title:`, `year:`,
  `translation:`) inside `( … )~N` or after `NOT IN`, something other than a word, phrase, pill or
  OR of those before `NOT IN`, something other than a field after it, an invalid year, a fuzzy
  wildcard, and the old functions with the wrong arguments. The compiler can't search these, so
  they get a message rather than a failed request.

### 21. The field registry

`packages/search/src/fields/fieldRegistry.ts` lists the fields of section 1.3 of #122 with their
aliases, label and kind. Choices:

- Aliases: `occupation:` for `profession:`, `ethnicity:` for `identity:`, `organization:` and
  `group:` for `organisation:` (`Group` is the type of organisations in the autocomplete index and
  the annotations), `documenttype:` for `doctype:`, `marginalia:` for `margin:`, `main:` for
  `text:`.
- `commodity:`, `quantity:` and `date:` (listed under annotation categories in 1.3) and `document:`
  are left out: the index has no annotation type or field for them that the spec explains. Task 3
  adds them if it finds one. `role:` and `voyage:` are in, as in 1.3.
- The fields of the old query language that the manual named, `type:`, `placeId:` and `personId:`,
  are in the registry, so old links keep working. The old compiler also took any annotation type as
  a field (`payment:x`, `humanmadeobject:x`); those were not documented and are now searched as text
  with the warning. `type:payment` and, after task 3, `event:Payment` replace them.

### 22. The round trip: same query, not same text

"A query string survives parse → print → parse unchanged" is tested as: printing a parsed query
and parsing the result gives the same query tree, and printing that again gives the same text.
The printer writes one form for each query: fields by their name (`occupation:` becomes
`profession:`), `NOT IN place` as `NOT IN place:*`, `AND` as a space, and brackets only where they
are needed or help reading. So `peper AND nagelen` prints as `peper nagelen`. The url keeps the text
the user typed; the printer is for queries that the page builds (the `+` menu, "add to search" on a
facet).

### 23. What the search does with the new syntax until task 3

The documents compiler of task 1 now runs `( … )~N` as `near(…)`, `x NOT IN place:*` as
`notcontaining(type:place, x)`, `field:*` as the annotation type of the same name (`place:*`,
`person:*`, `event:*`), and wildcards with a `wildcard` query. `year:` and `field:*` for a field
without an annotation type of its name (`ship:*`, `profession:*`) fail with "This search could not
be run" until task 3 builds the compiler from the registry. `translation:`
searches a field that doesn't exist yet and finds nothing; task 3 adds the message "Translations
are not searchable yet".

### 24. Regular expressions keep their escapes

The old parser removed every backslash from a regular expression, so `/\d+/` searched for `d+`.
Now only `\/` (a slash in the expression) loses its backslash.

### 25. Text regions are left out of the query language

Lodewijk (2 December 2026): `header:`, `margin:` and `text:` were planned, but have been removed
from the list; ignore them from now on. This replaces the regions in decisions 16, 20 and 21: the
field kind `region`, the three fields and their aliases (`marginalia:`, `main:`), and the message
"… is not available" are removed. `header:missive` is now an unknown field like any other: searched
as the text `header:missive`, with the warning "“header:” is not a field; searched as text."

### 26. Code review of task 2

A fresh session ran `/code-review` on the branch. Eight findings:

1. **`group:` found nothing any more.** True: the registry makes `group:` an alias of
   `organisation:`, which the compiler did not know. The compiler now searches `organisation:` in
   Group annotations, as `group:` before.
2. **`inventoryNumber:` (the Elasticsearch field) stopped working.** True: it is now an alias of
   `inventory:`, and the compiler searches `inventory:` in `inventoryNumber`. Other fields of the
   index that the old syntax passed through without being documented (`name:`, `identifier:`) are
   not in the registry; task 3 decides on them.
3. **A missing term just before `)` was reported as "This bracket has no opening bracket."**
   (`(peper AND)`, `(place:)`). True; now "Put a term after AND." and "Put a value after …".
4. **`type:*`, `ship:*` and `NOT IN ship` give no diagnostic but fail on the server.** Known and
   logged in decision 23: the parser can't know what the compiler supports. Task 3 builds these.
5. **`a NOT IN (place:* OR person:*)` printed without its brackets**, which parses to another
   query. True; fixed and tested.
6. **`*` on its own scans the whole index** (1.5 s for a count). Now an error: "Add letters to the
   wildcard, as in slav*." `*paard*` stays allowed; its speed is task 3.
7. **Queries with errors are still searched.** Known and logged in decision 20: task 4 shows the
   errors and holds the search back. Until then the page searches what can be read, as before.
8. **A boost on the distance of `near(a, b, 5^2)` was dropped.** Now an error. A boost on the
   field after NOT IN is kept in the query; the compiler of task 3 decides what it means.

### 27. Second review of task 2, and Lodewijk's answers (2 December 2026)

Task 2 was built by another model than task 1, so Lodewijk asked for a second review, by the
session that built task 1. It ran about 170 queries of its own through the parser and the printer,
regenerated the parser from the grammar (identical to the committed one), and ran the build and the
end-to-end tests. Verdict: sound; every query of the table parses as described. Five small faults,
all fixed with tests:

1. **A mistake inside `( … )~N` was reported twice** (`(year:abc a)~5`): a group that could not be
   a proximity group was read a second time. Each term is now read once.
2. **`()` and `person:()` gave no message**, and `peper person:()` dropped the field without a
   word. Now: "Put a term between the brackets."
3. **Two queries did not survive printing.** `near((a b), c, 5)` printed as `near(a b, c, 5)`, which
   can't be read; an argument of `near`, `containing` and `notcontaining` now keeps its brackets.
   `person:(jan^2)` printed as `person:jan^2`, which boosts the field and not the word; a boosted
   word in a field keeps its brackets.
4. **`near(a NOT b, c, 5)` said "The query ends too early."** Terms without a comma inside
   `near( … )` now say: "The terms of near( … ) are separated by commas. Put a comma before “NOT”,
   or brackets around terms that belong together." An empty place between commas says which term
   is missing.
5. **Decision 26, point 8, did not hold for the short form:** `batavia NOT IN place^2` was an
   error, while `batavia NOT IN place:*^2` kept its boost. Both keep it now.

Decided by Lodewijk:

- **A comma or a single slash between words is a notice, not an error.** `Batavia, 1680` and `1/2`
  are what people paste. An error would hold the search back once task 4 does that. The words are
  searched as if the character wasn't there. The price: `/pa+rd` without its closing slash is
  searched as the word `pa+rd`, with the notice, instead of being stopped. Inside `near( … )` a
  comma separates the terms, so a comma in the wrong place there stays an error.
- **Text regions are no part of the search, in any form.** This confirms decision 25. TASKS.md
  still asked for a "not available" message in task 2 and said the parser may recognise them; both
  are corrected.

Found in the review, for later tasks:

- **Task 3: capitals in a word with a wildcard or `~`.** The index stores words in small letters,
  and Elasticsearch does not lower the case of a prefix, wildcard or fuzzy term for this field.
  On the live index `*paard*` finds 29,989 documents and `*Paard*` none, `slav*` 42,440 and `Slav*`
  none, `paerd~1` 13,565 and `Paerd~1` 6,021. Prefix and fuzzy did this before task 2; the new
  wildcard does it too. The compiler of task 3 should lower the case of these terms.
- **Task 3: `title:*` and `year:*`** are read as "any title", "any year", and then fail on the
  server. The compiler or the registry should say which fields can be "any".
- **Task 3: a word that is only punctuation** (`peper - nagelen`, `a && b`) is a term that matches
  nothing, so the whole query finds nothing. The compiler should leave such terms out.
- **Task 4: wildcards have no node in the grammar.** `*` and `?` are part of the word token, so the
  bar can't colour them from the grammar; it has to use the place of the `wildcard` and
  `prefix-wildcard` nodes of the query tree. The bar lost the colour of the `*` in `slav*` with
  task 2.
- **Task 4: the bar does not get the field list yet.** `SearchField.tsx` has to pass the registry
  (`fields`) to the editor, or its diagnostics will not know the fields.

## Task 3: the field registry and the documents query (2 December 2026)

### 28. Live indexes: unchanged; which reference indexes are used

Checked `/_cat/indices`, `/_cat/aliases` and the mappings of `documents`, `persons` and the object
indexes at the start of task 3. Nothing changed since decisions 1 and 14: still no translation
field, `dateBucket` empty, a document type on 24 documents.

The two open points of the snapshot in TASKS.md, answered from the data:

- **Organisations: `organization-objects`** (270 records). It has the format of the other object
  indexes, ids on `id.globalise.nl`, and as many records as the autocomplete has groups.
  `organisation-objects` (540) is an older format with ids on another host.
- **Persons: `person-objects`** for the records (728,921, as many as the autocomplete has persons;
  `title` holds every spelling). `persons` is used for one thing: its `statusIdPaths` and
  `identityIdPaths` give the narrower concepts of a status or identity.

In every object index the document id is the last part of the id of the record
(`person:Person_26454`), `title` holds every spelling, and `label` the preferred one (for persons
only "Person Identified by …").

### 29. Upstream pull requests: query expansion follows #289

Checked the open pull requests upstream that touch `packages/search` and `packages/searchfield`:
#281 and #282 (query guide, task 9), #289 (query expansion) and a dependency update. Only #289
touches this task. It could not be merged in: it changes the compiler that this task replaces and
was made before the indexes were untangled. Its design is taken over, with the same names, so
that bringing it in later is a small step: `queryExpansions` in the search state and the requests,
`getExpandableTerms`, the selection in `TermSelectionProvider` with `selectedExpansions`, results
that wait for the variants, and each variant searched as a phrase. Differences, each for a reason:

- **Which terms get variants** follows task 3: plain words and phrases, not the value of a pill
  (`person:adriaan`, which #289 expands), not either side of NOT IN, and no numbers.
- **Kweepeer gets the words, not the query.** It reads a query in its own way (`person:coen` as two
  words), so it gets the plain words and phrases only, a phrase in quotes.
- **A score threshold** (decision 36).
- **The viewer searches the variants too** (decision 36).

### 30. The registry says how the documents index searches each field

`fields/fieldRegistry.ts` gives each field its tabs and `search.documents`, one of ten ways
(`DocumentsSearch`). The compiler, the lookups and the messages only read the registry, so a field
that the index gets or renames is a change in that file. Task 6 adds `search.<tab>` per field for
the other tabs; `tabs` is filled in as far as it is known, and is not used yet.

The deviations from the list in task 3, and the choices it leaves open:

- **A concept is found by the id paths of the document or by the concept ids in the text.** The
  task names the paths. The text holds only the concept itself (`personId:<id>`), so the narrower
  concepts are read from the paths (`findNarrower`) and searched as ids in the text too. That marks
  the mentions in the snippets, and makes a concept work inside `( … )~N` and with NOT IN. For
  *military occupations* the paths find 181,571 documents and the ids in the text 208,382: the
  union is searched.
- **A typed concept is looked up by its labels.** A concept whose label is exactly the value goes
  before concepts that have the value in a longer label, at most 20 concepts.
  `profession:"Military occupations"` is two concepts with that label (one from a Japanese scheme).
- **`status:` and `identity:`** have no paths in the documents index: only the ids in the text.
- **`role:`** is the words inside a Person annotation. The index has no roles apart from the
  concept ids that `profession:` and `status:` already search.
- **`ship:`** is the annotation type `HumanMadeObject`, which also holds papers and goods.
  `ship:*` is therefore "any object that people made".
- **A typed `person:`, `ship:` or `organisation:`** is the words inside an annotation of that
  kind, not the labels of records: #122 asks for both, and the records are the Persons tab (task
  6). Only a picked record is looked up, for its spellings.
- **`polity:`**: a typed name is looked up in `polity-objects` (at most 20 polities); the place
  mentions with any of their names are searched. `polity:*` can't be searched and says so.
- **"Any" of a property of persons** (`profession:*`) is any person mention: the text can't tell
  which persons have an occupation. "Any" of a metadata field is "has a value"; an empty
  settlement (112,379 documents) is no value.
- **`settlement:` and `inventory:`** take the value as it is, regardless of case, and wildcards
  when written. `archive:` finds its words anywhere in the description of the archive: that field
  is one long line.
- **A term of only punctuation is left out**, and **words with a wildcard or `~` are searched in
  small letters** (both from decision 27).

### 31. Event types and categories: a provisional grouping

Task 3 asks for the event categories of #149. The index does not hold the 79 classes and 10
categories of #149: its text has 28 older event types (`Payment`, `Move`, `CorrespondenceEvent`,
…). So `fields/annotationTypes.ts` places each type of the index in the category of #149 that fits
it best (the table is in MANUAL.md). `event:Payment` is exact; `event:"Trade & finance"` is
Payment, Purchase, Production and Obligation. Two categories have no types and find nothing
(*Coercion & punishment*, *Illness & death*); four types are too general for a category.

This is a guess at the meaning of the types by someone who did not make them. **Question for
Lodewijk and Stella: is this grouping good enough for launch, and when does the index get the
classes of #149?** Then the list in `annotationTypes.ts` is the one place to change.

### 32. Looked up first, compiled after; the client is handed in

The compiler needs the reference data (concept ids, narrower concepts, spellings). It is split in
`resolveQuery` (the requests, with their answers kept while the server runs) and `compileQuery`
(no requests), so that the compiler is tested with snapshots and what was looked up is visible.

`indices/documents/index.ts` is loaded in the browser too: the server functions validate with the
list of indexes, and everything that file imports comes along. Importing the Elasticsearch client
there broke the page ("Class extends value undefined"). So the server functions hand the client to
`index.compile(query, { elastic, expansions })`.

### 33. One worked example of #122 finds nothing, because of the data

`doctype:letter settlement:Ternate slav*` finds no documents: only 24 documents have a document
type, 18 of them letters, and none of those is from Ternate. Its parts work: `doctype:letter` finds
the 18, and `settlement:Ternate slav*` 2,306. The tests check the parts. The other worked examples
(without regions) find documents: payments near Batavia 592, `batavia NOT IN place:*` 45,712,
`person:"Hendrick Swaardecroon"` 131, military occupations 208,875.

### 34. Wildcards are fast enough; a search stops after ten seconds

`*javaans*` takes 0.4 seconds (18,301 documents), and `*e*`, about the broadest there is, 1 second,
with snippets. So no wildcard is refused beforehand. Every search gets a time limit of ten
seconds; when Elasticsearch stops it, the page says "This wildcard is too broad to search quickly;
add more letters." or, for a query without a wildcard, "This search takes too long. …". Such a
search is not sent again by itself.

Only the message of an error on the server reaches the browser, so these two messages are known
by their text (`searchMessages.ts`). Any other error keeps the general message of decision 9.

### 35. Messages from the registry, without a request

What the registry knows needs no server: translations that are not there yet, a value that is no
event or annotation type, an "any" that can't be searched. `queryMessages.ts` reads these from the
query tree. An error is shown in place of the results and the search is not sent; a notice (the
line about polities) is shown above the results. On the server such a part compiles to "finds
nothing", so the facets don't fail.

### 36. Spelling variants: a threshold, and the viewer

- **Variants that score below 0.5 are left out.** The word embeddings of kweepeer answer with
  the ten nearest words for anything. For real words these score 0.6 to 0.96 (*paard*: *paart*,
  *paerd*); for a made-up word 0.3, and ten unrelated words (*paarlen*, *origo*). Without a
  threshold `qqqzzzxxy` found documents. The lexicon has no scores and is kept as it is.
- **The viewer searches every variant.** The link to the viewer holds the query, not which
  variants were selected. Without variants a hit on *paerd* was no hit in the viewer, and the
  snippet opened without a highlight. So `highlightDocument` asks kweepeer itself and searches all
  variants. A variant that was unticked on the search page is highlighted in the viewer anyway.
- **Not everything kweepeer calls a variant is one**: for *nagelen* (cloves) the lexicon gives
  *genageld* (nailed). The user can untick them; the quality is kweepeer's.
- **When kweepeer does not answer within five seconds**, the words are searched as written.

### 37. The date filter, and what it does not do yet

A selected date range keeps the documents whose `startDate` to `endDate` overlap the years, as
`year:` does, in the results and in the counts of the other facets. The histogram still shows
example numbers and the range still runs to 1899 (task 7); `dateBucket` is empty (decision 1).

### 38. Translations: the assumed field

The index has no translation field. The registry assumes one field `translation` with an English
analyzer, and holds `available: false`. The compiler is tested as if it were there
(`translation:((pepper cloves)~5) place:Batavia`: the words near each other in `translation`, the
place in `annotatedText`). If the translations come per scan, as nested documents, the compiler
needs a `nested` query around the translation part: a change in `compileQuery`, not in the query
language.

### 39. Tests on the live index, and the test of the viewer

- **`documentsQuery.live.spec.ts`** compiles queries and runs them on the live index: the marked
  words of the first results fit the query (a marked *batavia* is never a place for NOT IN), no
  document of `peper NOT nagelen` contains *nagelen*, and so on. It is a Vitest file that is
  skipped unless `LIVE_INDEX=true`, so `pnpm test` needs no network. It can read the annotations
  of the marked words, which the page does not show.
- **`searchToViewer`** expected inventory 10962, scan 601 as the first hit for *paard* (task 1).
  With spelling variants another document comes first. The test now reads the document from the
  link of the first snippet and knows the hit by the marked word.
- Found on the way, for task 8: the viewer highlights some hits a letter short (*paar* of
  *paart*), and a snippet links to the first scan of its document, after which the viewer moves to
  the scan of the hit.
- **A query with an error from the parser is still searched** (task 4 holds it back). `(a NOT
  b)~5` fails on the server with the general message.

### 40. Code review of task 3

A fresh session ran `/code-review` on the branch: 17 findings. Each is fixed or answered here.

Fixed, each with a test that failed before:

1. **A term of only punctuation inside `( … )~N` emptied the result** (`(peper - nagelen)~5`
   found nothing). It is left out there too.
2. **A wildcard in `polity:`, `placeId:` or `personId:` was dropped** (`polity:Mat*` searched the
   name "Mat"). The records are now looked up by the wildcard, and an id in the text is searched
   by it. The notice names the polity as it was written.
3. **When kweepeer did not answer, that was taken for "no variants" and kept for five minutes**,
   without a word to the user; and a new answer when the window got the focus reset what was
   unticked. Now a failed request is a failure: the words are searched as written, a line says
   "The spelling variants could not be loaded. The words are searched as written.", the next search
   asks again, and the variants are not asked again on focus. This corrects "searched as written"
   in decision 36, which did not say that the failure was kept.
4. **A value that a pill can't take found nothing without a word** (`settlement:Ternate~1`,
   `profession:/koop.*/`). The page now says which values the field takes.
5. **Decision 35 said the facets don't fail on what the page explains; they did** for those parts
   inside `( … )~N` or after NOT IN (`batavia NOT IN concept`). They now compile to "nowhere".
6. **The viewer asked kweepeer for every hit, and a failure there was kept.** The variants of a
   query are kept on the server, and a failure is not. The viewer still shows a hit on a variant
   without a highlight when kweepeer does not answer it; the proper fix is to give the viewer the
   selected variants in its link (task 8).
7. **A facet tree closed and went blank while the variants of the next query loaded.** The facets
   now keep the search before until the new one can run.
8. **`date=1700:99999` failed every request**: the filter made it a date that Elasticsearch can't
   read. A range must be two years of at most four digits.
9. **The date facet asked its numbers without the query while variants loaded.** Solved with 7.
10. **A boost on a pill was dropped** unless the pill was an annotation (`profession:koopman^3`).
11. **NOT inside the value of a pill**: `polity:(siam NOT mataram)` was searched as
    `polity:siam`, and `person:(jan NOT coen)` failed with the general message. The page now says
    that NOT has no meaning there. And the parser now reports a field that is not in the text
    before NOT IN (`doctype:letter NOT IN place`), as it did after NOT IN.
12. **No limits on what a request can ask.** A query can have at most 50 pills that are looked up;
    a request at most 50 words with 200 variants each; what was looked up is kept for an hour
    (so a concept that the thesaurus gets later is found), not for long keys, and a failed lookup
    is not kept.
13. **`containing(field, x)` searched any field name the browser sent**, as the earlier compiler
    did. It now takes the metadata fields of the registry only.
14–16. **Tests that could not fail.** The check of `inventory:` compared with a count of 0; both
    checks of the date filter compared it with `year:`, which shares its code; one check passed on
    an empty list. They now check the dates and the inventory of the documents themselves. New:
    a check that kweepeer answers a phrase under its text and leaves out a made-up word, and unit
    tests of the lookups with a made-up Elasticsearch.
17. **Docs that did not match the code** are corrected here (3, 5) and in MANUAL.md.

Corrected without a change in the code:

- **Decision 34 said every search gets a time limit of ten seconds.** Only the result list has
  it. The facets and the viewer have none: a facet that is cut off would show counts that are too
  low without saying so.

Answered, not changed:

- **`polity:(siam mataram)` is either polity**, not both: a place mention is one polity.
- **The checks on the live index don't run in `pnpm test`** (decision 39). They were run for this
  task: 21 pass.
- **`searchToViewer` no longer checks which scan the viewer opens**, only that the hit is in view:
  which scan holds the first hit depends on the index and on the variants.

## Task 4: the search bar (2 December 2026)

### 41. Live indexes: unchanged

`/_cat/indices` and `/_cat/aliases` are as in decisions 1 and 28: the same indexes, counts and
aliases. The search bar asks nothing of the indexes that the earlier tasks did not.

### 42. Upstream pull requests that touch the bar

- **#282** (Jona, insert examples from the query guide) adds `insertQuery` to
  `packages/searchfield/src/SearchField.ts` and `react.tsx`, the files this task changes most. It
  adds a method and a ref entry; nothing here is in its way. It is for task 9.
- **#281** (the query guide) changes `SearchField.module.css` and `Layout.tsx`: a button next to
  the bar. Also task 9.
- **#289** (query expansion) is what task 3 followed (decision 29). **#304** (dependabot) bumps
  the CodeMirror packages of `packages/searchfield` by a patch or minor version.
- No open pull request highlights the query, shows diagnostics or changes the history. Nothing to
  build on, nothing duplicated.

### 43. What a pill is in the bar

#122 calls everything of the form `field:value` a pill. In the bar two things look different:

- **A picked suggestion**, `@{type|id|label}` in the text, is an atomic token with an icon: the
  cursor steps over it and Backspace removes it whole. This is what the task asks of pills, "as
  entity tokens are now", and what "pasting a query with pills (`@{…}` text)" refers to.
- **A typed `person:adriaan`** stays text, with the field name in its own colour. It has to be
  typed letter by letter, so it can't be atomic while it is typed. Turning it into a token when it
  is finished, and editing a token, belongs with the suggestions per field (task 5) and the pill
  options of #122 section 2.1.

### 44. Colours of the parts of a query

The grammar gives each node a highlight tag; the theme of `SearchField.tsx` gives each tag a class
with a colour of `@globalise/design`: words white, phrases mint, operators parchment and bold,
field names turquoise, wildcards vermilion and bold, `~N` and `^N` the olive of the polity
annotations, brackets grey. Words and phrases had one tag (`string`); a word is now `literal`.
Wildcards have no node in the grammar (decision 27), so they are marked inside the word token, in
the same pass as the escapes. The colours are a first choice from the design tokens: how the bar
looks is Jona's to decide (#122: "the visual design is up to Jona"), and it is one class per part
in `SearchField.module.css`.

### 45. The faint operators come from the syntax tree

The prototype found the gaps between terms by reading the text again with its own rules. Here they
are read from the syntax tree of the parser: two expressions after each other in the query or in a
group. So the bar can't show another split than the one that is searched. They are widgets with
`aria-hidden`, after the term before them; the text of the bar, what is copied and what is searched
don't contain them.

### 46. Problems: when they show, and what holds the search back

- **When.** A problem that is solved goes at once. A new problem shows when the typing stops
  (600 ms) or on Enter. Without the pause, every `(` and `"` would be an error while the rest is
  still being typed.
- **Where.** Under the bar, as a list with "Error" or "Note" before each message, and underlined
  in the bar (red or orange, wavy). The list is an `alert` for screen readers, and the text box
  refers to it.
- **Errors of the registry are shown here too.** "Translations are not searchable yet." and the
  other messages of decision 35 were shown in place of the results. They are errors like the
  others, so they are under the bar now, with their place in the query, and they hold the search
  back in the same way. This replaces "in place of the results" in decision 35. The notice about
  polities stays above the results: it is about what was searched.
- **With an error the search is not run.** Enter leaves the url and the results as they are. This
  replaces "queries with errors are still searched" of decisions 20, 23, 27 and 39.
- **A query with an error in the url** (typed, or a link from before this task) is not searched
  either: the bar shows the messages, and the result list says "This query can’t be searched. See
  the message under the search bar." The facets still count the part of such a query that can be
  read. That only shows for a url made by hand, and is left as it is.

### 47. The history, and the bar following the page

- A new query is a new entry in the browser history (`navigate` without `replace`); a filter, the
  sort or the page replaces the entry, as before. So the back button goes to the query before, not
  through every tick of a facet.
- The bar took its query once, when it was made. It now follows the query of the page
  (`setQuery`), or the back button would change the results and not the bar.
- The query that the bar searched itself also comes back from the page, a moment later. The bar
  leaves that one alone: it only takes a query that differs from the last one it knew the page to
  have. Otherwise what the user typed right after Enter would be lost.

### 48. A copied pill keeps its text

The bar copied a pill as its label only, so cutting a pill and pasting it elsewhere in the query
turned a specific person into loose words, without a sign. A pill is now copied as it is written
(`@{person|…|Hendrick Swaardecroon}`), and pasting that text gives the pill back: a query can be
copied whole, to another tab or into a message. The text is less readable outside the bar. This
changes what the dev team built on purpose; if they want the label for other programs, the fix is
to put both on the clipboard (the label as plain text, the token as a second type).

### 49. Escape clears the bar

The task asks for keyboard shortcuts for undo, redo and clear. Undo and redo have the usual keys.
Clear had none; it is Escape, as in a search box of the browser. While suggestions are open,
Escape closes them first. Clearing is an edit, so undo brings the query back. The clear button now
also puts the cursor in the bar.

### 50. Icons and colours of pills come from the registry

A field in the registry says which entity type its pill is shown as (`shownAs`): `voyage` as a
ship, the properties of persons that are concepts as a concept, `role` as a person. The icon and
the annotation colour follow from that (`fields/pillPresentation.ts`), so a new field needs no
change in the bar. The widget is drawn outside React and needs the icon as an SVG element. Person
and place had a raw SVG next to their component for that; ship, organisation, document, concept
and event now have the same (`packages/design/src/components/icons`), with unchanged names and
props. A polity had the person icon in the bar; it has the organisation icon now, as in
`EntityIcon`.

### 51. The bar grows with the query

The bar was 48 pixels high, whatever the query. A query of three lines, which is soon reached on a
phone or with a few pills, was cut off. The height is now a minimum.

### 52. Left as it is

- **The React component of the bar keeps the options of its first render** (`react.tsx` makes the
  editor once). The callbacks that `SearchField.tsx` passes are stable, so this does not show. A
  later task that wants to change an option after the start (another field list per tab, task 6)
  has to add a way to reconfigure.
- **The one-line reading of the query** (#122 section 2.3, last point) is task 10.

### 53. Lodewijk's answers: Escape and the copied pill (2 December 2026)

Asked in PR #7, answered the same day: "escape is fine; and copy as @{…} text is also fine". So
Escape stays the key that clears the bar (decision 49), and a pill is copied as its `@{…}` text
(decision 48).

### 54. Code review of task 4

A fresh session ran `/code-review` on the branch and checked what it found in the browser: 12
findings. Each is fixed or answered here.

Fixed, each with a test that failed before:

1. **Going back to a query with `\r\n` in it broke the page** ("Something went wrong!"). The bar
   put the cursor at the length of the query, and the editor reads `\r\n` as one line break, so
   the cursor was past the end. It only happens with an address made by hand. The cursor now goes
   to the end of the text as the editor has it.
2. **A space at the end of a query, then Enter, then typing on: the bar was rewritten**
   (`peper ` + Enter + `nagelen` gave `pepernagelen`). The page trims the query, so it came back
   as another text than the bar had searched, and the bar took it for a new query. A space around
   a query is no difference now. This is what decision 47 promised and did not keep.
3. **A query longer than about 3,000 characters showed problems it did not have**, or hid one it
   had. The editor reads a long text in steps, and the problems were read from the unfinished
   syntax tree and never again. Until the tree is whole, the query is now read from its text.
4. **"Clear … filters" also emptied the query**: the url lost its `q`. That was so before this
   task, when the bar kept its text; now that the bar follows the page, it emptied the bar as
   well, also of text that was not searched yet. The button now removes the filters only.
5. **An error that quotes the text flickered while it was corrected** (“feest” is not an event
   type … went away for 0.6 s with every key). A shown problem was known by its message. It is
   now also known by its place in the text, followed through the edit.
6. **The result list pointed to a message that could be gone.** For a query with an error in the
   url it said "See the message under the search bar", which is not there once the bar is
   corrected without Enter. It now says "This query has an error, so it is not searched. Correct
   it in the search bar and press Enter." This replaces the sentence in decision 46.
7. **Escape did nothing on the first press right after typing**: the autocompletion took the key
   while it was still looking up suggestions. Escape now drops that lookup and clears the bar.
   Open suggestions are still closed first.
8. **The list of problems had no list role, and the bar referred to an element that was not
   always there.** The alert is now an element that is always on the page, with the list in it.
9. **The faint *and* stood before a comma that the parser skips** ("peper *and*, nagelen"). It
   now stands before the term after it. This replaces "after the term before them" in decision 45.
10. **A pill made the bar three pixels higher**, so the page moved when a suggestion was picked.
    A pill now fits in the line.
11. **Missing tests** are added: what is typed after Enter is kept; a problem does not show
    while typing (the test passed if it did); the browser's own selection leaves the faint words
    out; the buttons in the menu of a narrow screen; the alert and the description of the bar.
12. **The document icon was given a raw form that nothing uses.** It is a component again, as it
    was. This corrects decision 50, which lists it: four icons were changed, not five.

Found on the way, not changed:

- **The parser can't read more than about 460 terms joined by OR in one group**: it reports a
  bracket that is not closed. This is a limit of the Lezer parser on how deep a query can be
  (task 2). A query of that size is not typed by hand; the spelling variants are not part of the
  query text. Left as it is.

Answered, not changed:

- **The facets count the part that can be read of a query with an error in the url** (decision
  46). The reviewer found no crash and no failed request there.

## Upstream updates (2 December 2026)

### 55. Upstream main into main, and main into search-vibe

Lodewijk asked for the updates of upstream before task 5. `main` of this fork was 8 commits
behind `globalise-huygens/globalise-research-portal` and 15 ahead (the search-vibe setup), so it
could not be fast-forwarded: upstream `main` was merged into `main` through PR #8, and `main` into
`search-vibe` through a pull request of its own, as CLAUDE.md asks. Neither merge had a conflict.

What came in: the fix for scrolling to a search hit in the viewer (upstream #327), the voyage and
ship redirects of the object cards (#291, #297), and the at-a-glance card and the featured blog
posts on the landing page (#325, #326). None of it touches `packages/search` or
`packages/searchfield`.

- **The test of the viewer.** `searchToViewer` "opens the first snippet on scan with hit
  highlighted" failed about one run in four on its own, and more often in the full suite
  (decisions 10 and 39; PR #7). With #327 it passed 6 runs in a row without a retry, and the full
  suite passed twice without one. That is not proof that it is cured, so the test keeps its
  retries; task 8 looks at it again.
- **For later syncs:** fetch `upstream`, branch from `main`, merge `upstream/main`, run
  `pnpm build`, open a pull request into `main`; then merge `main` into `search-vibe` through a
  pull request, with the end-to-end tests run there.

## Task 5: suggestions (2 December 2026)

### 56. Live indexes: unchanged; the autocomplete index is no longer used

`/_cat/indices`, `/_cat/aliases` and the mappings of the object indexes, the thesaurus, `persons`
and `autocomplete` are as in decisions 1, 28 and 41. What this task found in them:

- **The `autocomplete` index** (771,467 records, a completion field on the labels) was what the
  bar used. A completion field only finds a label by its start: `swaard` does not find *Hendrick
  Swaardecroon*, which the task asks for. And it has no place for counts or a hierarchy. The
  suggestions now come from the object indexes and the thesaurus index, with `match_phrase_prefix`
  on `title`, which finds the text at the start of any word of any spelling.
- **`label`** is the preferred label in the object indexes and the thesaurus (English there),
  except for persons: all 728,921 have "Person Identified by Person_…".
- **The thesaurus index has no hierarchy**: no broader or narrower field, only `conceptScheme`.
- **`title` is not folded**: `perzie` does not find *Perzië*, `perzië` does.

### 57. Upstream pull requests that touch the suggestions

None changes the autocomplete. #281 and #282 (the query guide, task 9) change `SearchField.tsx`,
`SearchField.ts` and `react.tsx`, where this task changed the options of the bar: the editor was
generic over the kind of record it suggested (`SearchField<E>`), and is not any more. Their
changes add a method and a button and don't use that, so they still fit.

### 58. The registry says where the suggestions of a field come from

Each field has `suggest`: the records of a reference index; thesaurus concepts, with the path
fields in which the concepts of that field sit; the events; the titles; or the values of a field
of the documents. A field without it has none (`year:`, `archive:`, `inventory:`, `role:`,
`translation:` and the fields of the earlier query language). A new field with suggestions is a
line in the registry. For words without a field, the fields that suggest records, events or
titles are asked, and of the concept fields only `concept:`: occupation, status and the others
would list the same concepts again.

### 59. The number of documents is counted with the search's own query

Each candidate is written as a pill, compiled by `compileQuery` and counted, all candidates of a
request in one `_msearch`. So the number is what picking the suggestion finds, also for a concept
with its narrower concepts or a polity by its names. The prototype counted with queries of its
own. Counts are kept for an hour. The number is of the Documents results; other tabs (task 6) will
have their own.

### 60. Which records are counted

The index does not say how often a record is found in the documents, and counting takes a search
per record. `jan` has more than 10,000 persons. So the 30 records that the reference data knows
most about are counted (a script counts their places and dates), and of those the most found are
shown: 3 per group for words, 10 after a field. This finds *Hendrick Swaardecroon* for `swaa` and
*Jakarta (Batavia)* for `bat`. A person who is mentioned often but has a bare record can be
missing for a short text. A number of mentions per record in the index would solve it.

### 61. The preferred label, and what stands in for it

- Places, ships, organisations, polities and concepts show `label`, with next to it the name that
  matched when the label does not show the text (*Jakarta*, "Batavia").
- Persons have no preferred label (decision 56). The name that matches the text is shown, or else
  the first name: the fallback of the prototype, now by the matching name where it took the first.
- Records with the same label in one list get their id next to it (the ships called *Batavier*).

### 62. The Dutch label of a concept comes from its record

The index has the English label and, in `title`, every label without its language. The Dutch
preferred label is in the record of the concept, at the address the concept card reads
(`thesaurusBase` of `@globalise/common`, with `Accept: application/json`). The server fetches it
for the concepts it shows, keeps it for a day, and waits at most 0.2 s: a label that is not there
in time is there the next time. When neither the English nor the Dutch label shows what was
typed, the label that matched is shown instead. A language per label in the index would make the
extra request unnecessary.

### 63. The hierarchy comes from the paths in the documents and persons

The task says the hierarchy comes from the thesaurus index; that index has none (decision 56). The
documents and the persons have paths of concept ids, from broad to narrow (`professionIdPaths`,
`documentTypeIdPaths`, `occupationIdPaths`, `statusIdPaths`, `identityIdPaths`). One aggregation
gives, for a list of concepts, the paths that end in them and the concepts one step below them.
So:

- a concept shows every path it is on (two under its name, and how many more);
- only concepts that a document or person has are in the hierarchy. A concept that only the
  thesaurus has shows no path. The records of the concepts have `broader` and `narrower` for all of
  them, but a path to the top would take a request per level;
- the hierarchy of a field is that of its own path fields: `status:` shows statuses only.

Not hard-coded: the path fields are in the registry.

### 64. Which concepts are listed

The thesaurus is asked for 50 concepts, the 20 whose label fits the text best are counted, and
those that a document or a person has are listed, the best fit first and then the most found. The
step in between is needed: *captain* has so many labels that the index puts it far down for
`kapitein`, though one of its labels is exactly that. After `concept:` at most three concepts
that nothing has are listed after the others, marked "thesaurus only"; in every other place they
are left out.

### 65. Events: Dutch labels, and the category as a suggestion

The event types of the index (decision 31) had English labels only. Each now has a Dutch label, so
that `betaling` finds *Payment*: the labels of #149 where the type has a class there, and a
translation of mine for the others. This is provisional in the same way as the grouping. A type
that matches brings its category along as a suggestion of its own; a category that is opened
lists its types. `event:betaling` is now also read by the search itself. The two categories
without a type in the index find nothing and are not listed.

### 66. Enter still searches

The list opens with its first line selected, and that line is the text as it is typed: "Search
for the word “swaard”", or "Search as typed" after a field. Picking it runs the search. So typing
a word and pressing Enter searches, with or without the list. Tab picks as Enter does. A search
closes the list and drops suggestions that are still on their way.

### 67. Words, spaces and the last word

Up to five words since the last operator, bracket, quote or pill are looked up together, so a
name with spaces keeps narrowing. When no name has all the words, the server tries the last word,
and the pick replaces only that word. After `field:` the value can have spaces too; when the value
as a whole has no suggestions, the words after its first word are tried as words without a field,
which is how the query is read (`person:jan pietersz` is `person:jan` and `pietersz`).

### 68. Opening a level

A suggestion with something below it has a › at its end; → or a click on it shows the concept
"as a whole", the concepts above it and the concepts below it, in place of the list. ← goes to the
concept above, or back to the list for the text. The arrow keys only do this on a suggestion that
has a hierarchy; on the first line they move the cursor in the text, as always. Typing on leaves
what was opened.

### 69. Speed

The list is asked for 150 ms after the last key. Measured on the live indexes: a text that was
asked before answers in about 0.01 s, so the list is there about 0.3 s after the typing stops. A
first lookup takes 0.1 to 0.5 s on the server in most cases (names, a concept after its field),
and now and then up to 1 s (a short word that is a concept, a ship and a name at once). The
end-to-end test of the half second asks for a text a second time, and says so. A request that is
no longer wanted is cancelled, and the editor drops an answer that comes after a later one.

### 70. Changes in the editor package

`AutocompleteConfig` was a list of records with a way to read their id, type and label. It is now
one function, `suggest`, that gets what is being typed and gives suggestions, each with what
picking it does. The package finds what is being typed, shows the list and handles the keys; it
knows nothing of fields, counts or concepts. `createEntityCompletionSource` is gone.

### 71. Left as it is

- **Accents**: typed accents work; a text without them does not find a name with them (decision
  56). It needs a folded field in the index.
- **Clicking a pill** to see what it refers to, or to switch it to "any … containing this text"
  (#122 section 2.1, last point), is not in the criteria of this task.
- **The `+` menu** (#122 section 2.2) is task 9.

### 72. Code review of task 5

A fresh session ran `/code-review` on the branch and checked its findings in the browser and on
the live indexes: 15 findings. Each is fixed or answered here.

Fixed, each with a test that fails on the code before:

1. **The wait after the last key, and the cancelling, did nothing while typing.** The editor only
   stops a lookup on a key when it is asked to, and it was not. Every pause of 0.1 s cost a full
   lookup, and the list for `swaard` waited for the answer for `swaa`. Now typing on stops the wait
   and cancels the request in the browser. This makes "a request that is no longer wanted is
   cancelled" of decision 69 true, which it was not.
2. **Picking from an opened level replaced more than the list was for**: in `peper koopman`, with
   the list for *koopman*, opening *merchant* and picking it removed *peper* too. An opened list
   now replaces what the list it was opened from replaced.
3. **No suggestions for the rest of a query after a wildcard, a field with a value or a `~`**:
   after the bar's own "Any ship" (`ship:* `), `batav` had no list. The words now start again after
   anything that is no word.
4. **Escape emptied the bar while the list was being refreshed** for the last key. A list that is
   shown is now always closed first.
5. **A count that failed inside Elasticsearch was shown, and kept for an hour, as 0.** One request
   counts many pills, and a search in it that fails gets an error in its place, which was read as
   "nothing found": a concept would be left out as unused. That is a failure now, and not kept.
   The same for the paths of the concepts.
6. **A pill could be written inside an open phrase or in the middle of a quoted value**
   (`"generale batav` gave `"generale @{…}`). There are no suggestions inside a phrase or in the
   middle of a word; a value in quotes is replaced up to its closing quote.
7. **What a request can open was not checked**, and the id went into the address of the record of
   the concept before it was known to exist. It is now checked to be the id of a concept, an event
   category or an event type, and the record is only asked for concepts that the thesaurus index
   has. A first lookup of a word also took 143 requests to Elasticsearch; it takes 44 now: the
   names of the records are handed to the counting, in place of being looked up again per pill,
   and fewer candidates are counted when three are shown.
8. **A record of a concept that could not be read left the concept without a Dutch label for a
   day**, and a server that was down was asked again by every request. A failure is now
   remembered for ten minutes, and only an answer is kept for a day.
9. **Enter after a field without a value wrote something else in the bar**: `person:` + Enter
   became `profession:`, and `year:` offered "Any year". The first line is now always the query as
   it is typed, and "any" is only offered for a field that has suggestions. This makes decisions 58
   ("a field without it has none") and 66 ("Enter still searches") true in these cases.
10. **A short text only saw the first names of the alphabet**: `wil` reached 54 of the 20,551
    persons called Willem, because the query looked at the first 200 words that start with the
    text. One word is now a prefix query, which sees every name; more words get room for 10,000.
    This replaces "`match_phrase_prefix` on `title`" in decision 56.
11. **What was opened stayed opened after the list closed**: after Escape the next list was the
    hierarchy again. It is forgotten when the list closes.
12. **Tests that could not fail or tested less than their name**: the test of the half second
    says in its name that it is for a text that was asked before; the test of a late answer now
    checks that the list does not wait for it; a test of typing without a pause checks that one
    request is sent; the check that could not fail is gone. New unit tests, with a made-up
    Elasticsearch, for the concepts and their hierarchy, the Dutch labels, and which lookups a
    request needs. The test of the kinds of suggestions no longer depends on one polity.
13. **Docs that did not match the code** are corrected here and in ARCHITECTURE.md and MANUAL.md.
    Also: the paths of concepts are not kept for an hour, as ARCHITECTURE.md said; counts and
    labels are.
14. **Code that was written twice**: a pill is written by the function of the editor package
    (`encodeEntityToken`), so that what is counted and what is written can't differ;
    `escapeRegex` and the shortest text to look up are in one place; the language of a label is
    read with `isLanguageValue` of `@globalise/common`.

Numbers of earlier decisions that changed with this: the records that are counted are 12 for
words and 30 after a field (decision 60 said 30), and the concepts 10 and 20 (decision 64 said 20).

Answered, not changed:

- **Records with "0 documents" are listed** when few others match (15). They are in the reference
  data, and the Persons and Places tabs of task 6 will show them. Asked Lodewijk in PR #10 whether
  to leave them out until then. A concept that only persons have is listed too; the criterion asks
  for that.
- **The server finishes a lookup that the browser no longer wants**, and there is no limit on how
  often one visitor can ask (7). With finding 1 fixed the bar asks once per pause, and what was
  counted is kept. A limit per visitor belongs to the server as a whole, not to this function.
- **The half second is not met for every first lookup** (12): 0.3 to 0.7 s after the last key was
  measured, 0.3 s for a text that was asked before. Decision 69 says so; no test can show a first
  lookup, because the server keeps what it counted.


## Task 6: tabs per object type (3 December 2026)

### 73. Live indexes: unchanged; which index each tab uses

`/_cat/indices`, `/_cat/aliases` and the mappings are as in the snapshot of 2 December. What this
task found in the object indexes:

- **They are built alike**: `id` (the address of the record, which opens its object card),
  `label`, `title` (every name and spelling, as text), `identifier`, and where the type has them
  `place`, `dateBegin` and `dateEnd`, plus fields of the type (`personOccupation`,
  `shipClassification`, …). So the tabs with records share one compiler and one result.
- **Persons: `person-objects`**, not the `persons` alias. Its names are text (`title`), so a word,
  a phrase, a wildcard and a fuzzy word work as they do in the documents; `persons` has them as
  whole values (`titles`, keyword). It has the address that the object card opens, dates and
  places, and it is built as the other object indexes. `persons` is still read for one thing: the
  paths of concept ids (`occupationIdPaths.tree` and the like), which give the narrower concepts.
- **Organisations: `organization-objects`**. `organisation-objects` holds the same 270 records in
  an older form, without label, place or dates.
- **`personOccupation`, `personStatus` and `personIdentity` hold the concept itself**, not its
  broader concepts, as an address (`https://id.globalise.nl/hdl:20.500.14722/thesaurus:<id>`).
  Every occupation of a person is also in `personStatus`.
- **Stored but not searchable**: `placeCountry`, `organizationClassification` and the `related` of
  organisations are in the records but not in the mapping, so they can be shown and not filtered.
- **`related` of a polity** holds the names of its rulers, as whole values (keyword).
  `polityRuler` holds their labels, which are the "Person Identified by …" placeholders.
- **Conversions** have their begin and end the other way round in most records
  (`dateBegin` 1691-12-31, `dateEnd` 1691-01-01). A search by year still finds them.

### 74. Upstream pull requests, and the dev team's draft plan

No open pull request changes the url parameters of the search or adds tabs. #289 (query
expansion), #281 and #282 (the query guide) change `Layout.tsx` and `Results.tsx`, where the tabs
were added: a small conflict when they are merged. #293 and #294 (polity card) change the url
parameters of the object card, not of the search.

The draft plan for multiple indexes (`git show cf62fbd1:multi-index-search-plan.md`) was followed
where it fits: an index per tab in `indices/`, one `_msearch` for the counts, a `tab` url
parameter, facet parameters with the tab before their key and the date shared, and the query
expansion banner above the tabs. Where this task differs:

| The plan | This task | Why |
| --- | --- | --- |
| Persons from the `persons` alias, names by a case-insensitive wildcard | `person-objects`, names as text | Decision 73 |
| A part of the query that a tab can't search is dropped | The tab shows "–" | The task and #122 ask for the dash; and `person:jan doctype:letter` is not a search for every Jan (decision 76) |
| Plain words don't search the persons | Plain words search the names of the records of every tab | The design (#158) shows counts on every tab for a plain word |
| The facet keys of every index are in the router | The router checks the form of a key (`persons.occupation`); the search checks the key | The router can't import the search, and task 7 would change both |
| The open tab in a React context | Read from the url where it is needed (`useActiveIndex`) | The url is the one place where it is kept |

### 75. The tabs follow the index definitions of the reference data

The reference data pipeline defines the object indexes
(`reference-data-pipeline/data/paths/*.yaml`: person, place, ship, organization, polity, concept,
conversion). Each has a tab. Voyages have no definition: they are part of their ship (departure,
arrival, dates), so they have no tab, and `voyage-objects` stays empty. The tabs and their order
are in `@globalise/router` (`searchTabs`), because the tab is a url parameter; their label, icon
and index are in `fields/tabs.ts`. A tab whose index has no records is not shown: the server
looks that up once an hour.

### 76. What a tab with records searches, and when it shows a dash

- **Plain words are searched in the names of the records** (`title`): `batavia` finds the ships,
  places and persons with that name. With the selected spelling variants, as in the documents.
- **A field is searched as the registry says for that tab** (decision 77).
- **Every part of the query has to apply to the tab.** If one does not, the tab shows "–" with the
  reason on hover, and the reason in place of the results when it is opened: "“doctype:” is about
  documents and concepts, so this query is not searched in the ships." This also holds inside OR
  and NOT. Dropping the part instead would answer another question than was asked.
- **`( … )~N`, `NOT IN` and `containing( … )` are about the text of documents**, so every tab with
  records shows the dash for them.
- **A query whose parts all apply but match nothing is 0**, not a dash: `person:jan peper` on the
  Persons tab asks for a person named both.

### 77. How each tab searches each field

In `fields/fieldRegistry.ts`, as `search.<tab>` next to `search.documents`. The earlier list of
tabs per field (`tabs`) is gone: a field applies to the tabs that have a search for it.

| Field | Tab | How |
| --- | --- | --- |
| `person:`, `place:`, `ship:`, `organisation:`, `polity:` | Its own tab | The value in the names of the records; a picked record by its id |
| `polity:` | Places | The places with a name of the polity, as in the documents |
| `profession:`, `status:`, `identity:` | Persons | The persons with the concept or a narrower one, in the field of that property |
| `concept:` | Persons | As above, in any of occupation, status, appellation and relation |
| `profession:`, `status:`, `identity:`, `concept:`, `doctype:` | Concepts | The concept itself and its narrower concepts |
| `title:` | Every tab | The value in the names of the records |
| `year:` | Persons, ships, organisations, polities, conversions | The records whose dates overlap the years. Places and concepts have no dates |
| Any other field | – | Not searched: the tab shows the dash |

- **The narrower concepts** are read from the paths of concept ids of `persons` and `documents`
  (`resolveQuery`), because the object indexes hold the concept itself only. A typed concept is at
  most 20 concepts with that label, as in the documents (decision 30).
- **`profession:*` on the Persons tab** is every person with an occupation. On the Concepts tab
  "any occupation" has no meaning, so it shows the dash.
- **`place:` is not searched on the Persons, Ships and other tabs**, although their records have
  places. That is the place facet of task 7.

### 78. A polity is found by its rulers, and the places by the names of a polity

#122 says a rulership is found with `polity:Y`. The names of dynasties and reigns are in `title`;
the names of the rulers are in `related`, as whole values. So on the Polities tab a word or phrase
is also searched in `related`, as whole words: `polity:"Arung Palakka"` finds Bone, and `jan` does
not find a ruler called Panjang. A wildcard or a fuzzy word is searched in `title` only.

On the Places tab `polity:Siam` finds the places with a name of the polities called Siam: the same
names as the place mentions that the documents search. The records link a polity to its places
too (`place`); that would be more exact and is left for when it is needed.

### 79. The counts

One request counts all tabs (`elasticsearch/countTabs.ts`, one `_msearch`), so the counts appear
together. A tab that can't search the query is not asked. A count that fails or takes longer than
ten seconds shows "?" on its tab; the other tabs keep their count. Each tab is counted with its
own facets, so the number on the tab is the number of results in its list. While a new search is
counted, the counts of the search before stay, dimmed.

### 80. The url, and the tab after a new query

- **`tab`** is the open tab; the documents are the tab of a url without it, so existing links
  keep working and `/search?tab=ships` opens the ships (for the Explore tiles, #129).
- **Facets of a tab** have the tab before their key (`persons.occupation`); those of the documents
  keep their own key (`ead`), as they had. The router accepts every key of that form; which keys a
  tab has is for task 7. A shared key, the date, has no tab before it.
- **Opening a tab is a new entry in the history**, so back and forward go through the tabs.
- **A new query from the bar keeps the open tab.** #122 says that a search from the homepage or
  the bar opens the documents "always". A link from another page has no `tab`, so it opens the
  documents. On the search page itself, someone who is looking at ships and changes the query
  stays with the ships: going back to the documents on every Enter would undo their choice. Asked
  Lodewijk in the pull request whether that is what he meant.

### 81. The tabs are the segmented buttons of the viewer

As the design asks (#141, #158). They use the classes of the toggle group of `@globalise/design`,
on the tabs of `react-aria-components`, which gives the roles and the keyboard: the arrow keys
move through the tabs, Enter or space opens one. The reason for a dash is the `title` of the tab
(shown on hover) and its description for a screen reader. On a narrow screen the row scrolls
sideways.

The facets and the chips of the selected filters are those of the open tab. The records have no
facets until task 7: the sidebar says so.

### 82. The result of a record is provisional

Task 6 says to ask Lodewijk for the fields per type (#159) and to build the tabs first. Asked on
3 December; he asked for a list of what the indexes will hold (given, from the pipeline
definitions and the live indexes) and will then say what to show. Until then a record shows its
label, its other names, and for a concept its definition, which the acceptance criteria name. Its
title opens the object card. A person has no label in the index: the first name stands in
(decision 61).

### 83. What each tab shows in a result (replaces decision 82)

Lodewijk gave the fields per result type on 3 December ("Search results: what each tab shows",
kept as `docs/search-results-per-tab.md`). Every tab has the same row: the date on the left, the
label as the title, and at most one more line. No badges, counts of mentions or snippets for the
records: the indexes have none. What a record does not have stays empty, without a placeholder.

| Tab | Date | Title | Second line |
| --- | --- | --- | --- |
| Documents | Start and end date | Title | Number of scans, where it was sent from; below it the archival path, then the snippets |
| Persons | Years | The first name (decision 61) | Occupations, then statuses |
| Places | – | Label | Place type, and "part of" a place |
| Ships | Years | Label | Ship type |
| Organisations | Years | Label | Organisation type |
| Polities | Years | Label | Polity type |
| Concepts | – | Label | Nothing yet |
| Conversions | Years | Label | Nothing |

- **A concept shows no definition any more.** The acceptance criterion of task 6 says that
  `concept:binna` shows the concept "with its definition"; the list of fields, which is newer,
  says that the second line of a concept is its broader concept, and that it stays empty until
  the index has one. The definition is on the object card, which the title opens.
- **A click on the title opens the object card**, also for a conversion (the card has a body for
  conversions). The title of a document opens the viewer with the search, as its snippets do.
- **The type badge in front of a result is gone** ("person", "ship"): the tab says the type, and
  the list of fields asks for rows without badges.
- **No tab for voyages**, as decision 75 has it: they are part of their ship.

### 84. The values of the second line

- **The values are ids in the index** (concepts, places). Their labels are looked up once for a
  page of results, in one request for all the records of the page
  (`elasticsearch/findLabels.ts`), and only for the values that are shown. A value whose record is
  not in an index is left out.
- **Three values at most, then "+n"**, on every tab. The list of fields asks for it for the
  persons; a ship or place with more than three types gets the same.
- **A value that is in two fields counts once.** Every occupation of a person is among the
  statuses too (decision 73), so the statuses that are also an occupation are left out.
- **The order is that of the index** (occupations before statuses, each as stored), not by
  importance: the index does not say which occupation is the main one.
- **"Part of" names one place.** 97 places are part of more than one place, of different kinds
  (an island and a government), not one above the other. The first of them that has a label is
  named; the index does not say which is nearest.
- **The type of an organisation** is stored with the record but not searchable (decision 73);
  showing it needs the stored value only.
- **The type of a polity** is `polityType`, filled for 6% of the polities, so most have no second
  line.

### 85. The dates in the list

- **A document** shows its dates as short as they allow: "1734" when it is dated to a year,
  "1734–1736" for whole years, "11 Feb 1694" for a day, and both days otherwise.
- **A record shows years**: the earliest and the latest of all its dates ("1684–1725"). The index
  holds the bounds of what is known (earliest and latest start, earliest and latest end), so a
  day in them is often the first or last day of a year. The object card has the days. Taking the
  earliest and latest of all dates also reads the conversions right, whose begin and end are the
  other way round (decision 73).
- The object card writes its dates differently ("between 1694-02-11 and …"); its functions
  (`formatDateRange`) are for one event with its bounds, not for a column in a list.

### 86. Pages instead of endless scrolling

Lodewijk asked for pages on 3 December: ten results on a page, and the choice of 25 or 50. The
acceptance criterion said "paging or infinite scroll as on the Documents list now"; it is paging
on every tab.

- **The page and its size are in the url**: `page` (as before) and `size` (new in the router, 25
  or 50; ten is not written). A new query, another tab, another order and another size start at
  the first page. The size stays for the other tabs and the next query.
- **The list says which results it shows** ("11–20 of 188,154 documents") and lists the pages:
  the first, the last and two on each side of the open one.
- **Elasticsearch pages 10,000 results deep** (`index.max_result_window`, checked on the live
  indexes). A search with more says so above the list; its last page is the one that ends at
  10,000. Going deeper needs another way of paging (`search_after`), which can't jump to a page;
  narrowing the search is the better answer for a researcher.
- **A page beyond the last**, from a url, says "There is no page N of these results" with a
  button to the first page. A page beyond 10,000 results is not asked from the server.
- **While another page loads, the page before stays**, dimmed; the list then starts at its top.
- **The number of results** now comes with the results (`track_total_hits`), next to the count
  on the tab, which is a request of its own.
- The buttons are those of the design package (`ToolButton`, `ToggleGroup`). The search took the
  look of every `button` away; that rule now leaves the buttons of the design package alone.
- **"Try again" after a page that failed.** The error boundary forgot a failed request when it
  caught the error, at which moment the list that asked for it was still on the page, so the
  request was kept and shown as failed again. It now forgets it once the message is shown.

### 87. The order of the results

Lodewijk asked for sorting on 3 December, now or as a todo; it is small next to the pages, so now.

- **Relevance** (as it was), **Oldest first** and **Newest first**, as segmented buttons above
  the list. The order is in the url (`sort=oldest`, `sort=newest`; relevance is not written).
- **Oldest first** sorts by the first date of a result, **newest first** by its last. What has no
  date comes last; within the same date the order is by relevance.
- **Only on the tabs whose results have dates.** Places and concepts have one order, so no
  buttons; a `sort` in the url is ignored there.
- **Not by name.** The object indexes hold `label` and `title` as text to search, which
  Elasticsearch can't sort by. It needs a keyword field for the label in the index definitions
  (`reference-data-pipeline/data/paths`): a question for the pipeline.
- **Without a query, relevance is the order of the index**, as before.

### 88. Check for hierarchy in the indexes (3 December), and what is set for task 7

Lodewijk asked to check at the start of every task whether the index definitions or the live
indexes have got broader or path fields, and to switch a facet to a tree, and fill the second line
of a concept, when they have.

- **3 December**: `reference-data-pipeline/data/paths` on origin/main is unchanged since
  1 December (a697aca), the live object indexes since 1 December. No new broader or path field.
  Still only `placeHierarchy` (the places a place is part of; a list, not a path) and the paths in
  `documents` and `persons`.

The list of fields also sets the facets per tab. That is task 7; recorded here so that it is not
asked again:

| Tab | Facets, in this order |
| --- | --- |
| Documents | Date, archive, document type. No occupation or other entity facets |
| Persons | Date, place, occupation, status, identity, relation, polity |
| Places | Place type, part of, country (once filterable). No date |
| Ships | Date, place, ship type, owner, departure, arrival |
| Organisations | Date, place, organisation type (once filterable) |
| Polities | Date, place, polity type (one facet), dynasty type, dynasty, ruler |
| Concepts | Concept scheme, collection |
| Conversions | Date, place, unit, commodity |

A facet whose values are in a hierarchy is a tree with counts per level; while the index has no
hierarchy for it, a flat list of labels. The ruler is shown by the first name of the person. The
status facet shows the index as it is, with the occupations. To do in task 7: the country and
organisation type facets once they are filterable; whether the globe map can filter the places by
area; the names of the concept schemes, which are not in the index.

### 89. A new query keeps the open tab: confirmed

Lodewijk confirmed on 3 December what decision 80 asked: someone on the Ships tab who changes the
query stays on Ships.

### 90. Code review of task 6

A fresh session ran `/code-review` on the whole branch and checked its findings in the browser
and on the live indexes: 12 findings. All are fixed, each with a test.

1. **A url with a filter of a tab with records broke the whole page** (`ships.type=fluit`: the
   error page of the route, without search bar). The router keeps such a parameter (decision 80),
   and it went into the state of the library, which breaks on the chip of a facet it does not
   know. Decision 80 said "which keys a tab has is for task 7"; until then these parameters stay
   in the url as they are and are kept out of the state, so they do nothing and break nothing.
2. **The order was lost when a filter changed.** The library builds a new state without the
   order when a filter is added or removed. The url now keeps its order, as it keeps the tab and
   the size of a page.
3. **After a search failed on one tab, every other tab showed the same error**, without asking
   the server. The error message stayed until the query, a filter or the page changed; it now
   also goes when the tab or the size of a page changes.
4. **The tabs showed counts for a query with an error**, which the page does not search:
   `person:` gave the number of all records on every tab. Such a query is not counted now; the
   tabs show no counts.
5. **A record with only a first or only a last date** (8,514 persons with a start and no end; 534
   records the other way round) showed its year, but `year:` did not find it and one of the two
   orders put it with the undated. Now the one date stands for both in `year:`, and the order
   looks at the dates in both fields, as the row does. That takes a script in the sort: 0.1 s at
   most, for all persons without a query. `year:*` finds a record with either date.
   This changes decision 87: oldest first is by the earliest date of a result, newest first by
   its latest, in both date fields.
6. **A tab could be gone for an hour after one failed count** of its records, which was read as
   "no records". A count that fails keeps the tab.
7. **A failed lookup of the labels failed the whole page of results**, for instance while one
   object index is being built again. The lookup now skips an index that is not there, and when
   it fails the rows are shown without their second line. This changes decision 84, which let it
   fail.
8. **Another tab or size asked the server twice**: once for the page that was open, and then for
   the first page. The page and the order are now read from the url, as the tab and the size are.
9. **The line above the list named the next page while the rows of the page before were still
   shown.** It now says which rows are shown: the results come with their place in the list.
10. **The row of tabs stayed "busy" for assistive technology after the counts failed.**
11. **"Previous" on a page beyond the last** went to another page that does not exist; it goes to
    the last page.
12. **Two small repetitions**: the two compilers share how a wildcard, a regular expression and a
    fuzzy word are searched (`queryParts.ts`), and the tabs write a number as the pages do.

Checked by the review and found right: the arithmetic of the pages and the 10,000 limit on both
sides, the history entries, which results stay while a page loads, the validation of the
requests, the label lookup for both addresses of a record, the queries on the record indexes on
the live indexes, and the change to the button styles.

### 91. The rows after Lodewijk tried them (3 December)

Lodewijk tried the result lists and asked for these changes. Where they differ from decisions
83–87, this one holds.

- **The badge of the type is back, in the full colour of its type**, as the design has it
  (glob-portal-infomodel#158, the comment with the result lists). Decision 83 read "no badges" in
  the list of fields as including this one; it meant the badges that the index has nothing for.
  The design package tints the badge, as on the object card; the result list sets the full
  colour itself, with the colour variables of the design package.
- **The dates are under each other, centred** under the badge: the first date, a dash, the last
  date. On a narrow screen next to each other ("13 Feb 1750 – 25 Nov 1750"). A result with one
  date or year shows one line.
- **A place names every place that it is part of**, not the first (this changes decision 84).
- **The place of a document in the archive is on one line.** A level that does not fit is cut
  short; the first level and the last, the volume itself, stay whole as long as they can. The
  whole path is the tooltip. On a narrow screen only the volume is shown. As the prototype has it
  (`globalise-search-prototype/unified`, `archive-trail`).
- **The documents can be ordered by inventory number** (`sort=inventory`), which is the order of
  the archive: by the number, then the letter after it ("11008A" before "11008B"), then the place
  in the volume. The index holds the number as text, in which "10000" comes before "1053", so
  the sort reads the number with a script (0.1 s for all documents). Only on the Documents tab.
- **Fonts**: Noto Serif for the titles of the results and of the facets, Noto Sans for everything
  else. The list had the serif as its own font, so the line under the title, the place in the
  archive, the snippets and the line about the spelling variants were in it. The placeholder of
  the search bar is in the sans too.
- **The hits in the snippets were hard to see**: they are bold, and in the serif at medium weight
  that hardly stood out. In the sans it does. Marking them with a colour, and keeping the colours
  of the annotations, is task 8.
- **Three snippets fit** in a result again; with the sans they are a little higher.

Added to task 7 at his request, in TASKS.md: one search field at the top of the facet bar that
searches the values of all facets of the open tab.

### 92. Three snippets, and a button for the rest

Lodewijk on 3 December: it has to be visible when a document has more than three snippets. A wide
screen showed three in a box that scrolled, without a sign that there was more; a narrow screen
showed all of them, which is too much for a long document.

- **Every document shows its first three snippets**, on every screen. Under them a button says
  how many more there are ("Show 4 more snippets") and shows them in place; "Show fewer snippets"
  hides them again. No box that scrolls inside the list.
- **Ten snippets are listed at most.** A long document can have hundreds of hits. When it has more
  than ten, a line under the opened list says "These are the first 10" with a link to the
  document in the viewer, where every hit is marked. The index is asked for eleven snippets per
  document, to know whether there are more than ten; that takes no more time than the five it
  gave before (measured), only more bytes: 3 kB per document.
- **The snippets are in the order of the text**, as before.
- **Not the number of hits in a document** ("347 mentions" in the design of #158). The index
  gives snippets, not a count; a count needs the whole text of every document on the page, as the
  prototype fetched it in the background. That fits task 8, which is about the snippets.

### 93. Every snippet of a document, its scan, and a narrower list (replaces parts of decision 92)

Lodewijk on 3 December: ten snippets are not enough; show the scan that a snippet is on, as the
prototype did; and the grey bars and the whole list are too wide. He asked whether the count
needs a new index. It does not.

- **Every snippet can be reached.** A document shows three snippets; "Show 10 more" adds ten, and
  after that fifty at a time, down to the last one. "Show fewer" goes back to three. The limit of
  ten of decision 92 and its link to the viewer are gone.
- **The number of snippets is shown** next to the button: "3 of 21 snippets". It is the number of
  snippets, not of hits: a snippet can hold more than one hit. The design of #158 has "347
  mentions" there.
- **Each snippet says on which scan it is** ("Scan 939"): the scan of its first hit. The number
  is that of the scan in its inventory number, as in the address of the viewer.
- **How.** The search gives the first three snippets of each document, as before. When a document
  comes into view, the list asks the server for that document
  (`elasticsearch/documentSnippets.server.ts`): all its snippets for the search (the index gives
  them in one request), and its text, in which each snippet is found, in order. The offset
  database, which the viewer uses for its highlights, says which scan that place in the text is
  on. So the scans need the offset database (`GLOBALISE_DB`); without it the snippets show no
  scan.
- **Cost, measured on the live index**: 0.06 s for a usual document; 1.2 s for the worst case
  found, the most common word ("de") in the longest document (2,826 scans, 5,431 snippets). The
  text of a document is kept on the server for ten minutes, the last twenty documents.
- **Limits.** At most 10,000 snippets of a document are counted ("10,000+"). When this request
  fails, the snippets of the search stay, without scans, with a message and "Try again".
- **Width.** A row is no wider than 46rem for its text (about 95 characters of a snippet), and the
  list, the line above it and the pages below it end there too, however wide the screen is. A
  snippet is a bar as wide as its text, a shade lighter than the page instead of the grey slab,
  and lights up under the pointer. On a narrow screen the scan is above the text.
- This is part of task 8 (snippets), done here because it was asked about the result list. What
  task 8 still has: the colours of the annotations in the snippets, the translation snippets, and
  the viewer.
- The index definition of the documents no longer names the component of a result: that
  component now asks the server for more, and the server functions load the index definitions.

### 95. Second code review of task 6: what changed after the first

A fresh session reviewed what changed after the first review (decisions 91–93), in the browser and
on the live index. One important finding, the others small. Fixed, each with a test where a test
can see it:

1. **The three snippets of a document were replaced by three others when the row loaded.** The
   search of the list gives the best passages of a document, not the first: for `peper` in one
   document the passages 29, 50 and 53 of 60. The request per document gives them in the order of
   the text. Decision 93 said that the search gives "the first three", which it does not, and the
   highlighter has no way to ask for that. Now a row shows no snippet of the list search: it keeps
   the room for them (the list search says how many, three at most) and shows the first three of
   the request per document, in the order of the text, with their scans. So what "Show more" adds
   comes after what is shown, and nothing is replaced. The request takes 0.06 s for a usual
   document.
2. **A row asked for its snippets only when it was in view**, so each row filled while it was
   looked at. The margin around the window did nothing, because the list is inside an element
   that scrolls. Rows up to 400 px outside the view now ask ahead (`scrollMargin`).
3. **A request per document that Elasticsearch stopped showed a part of the snippets as all of
   them**, for five minutes. It is a failure now, with "Try again".
4. **The number on "Show more" was wrong while more were loading**, the button could ask for more
   than can be listed, and the keyboard lost its place when the button went away after the last
   snippets. The focus then goes to "Show fewer".
5. **The place in the archive was only whole in a tooltip**: not for a finger or the keyboard, and
   on a narrow screen the levels above the volume could not be reached at all. A press on the line
   now shows all of it. A screen reader gets the path once, as the name of the line, and no longer
   reads the signs between the parts ("›", "•").
6. **The text of documents was kept on the server in a way that did not help** (emptied when
   full, with fewer places than a page has rows). It is not kept any more: asking it again takes
   less than 0.1 s for the longest document.

Known, and left for task 8, which is about the viewer:

- **A snippet whose text is in a document more than once opens at the first of them** in the
  viewer, though its scan in the list is its own: the link gives the viewer the text to look for,
  and the viewer takes the first place it finds. Measured: 1 to 4 in a hundred snippets.
- **The viewer may mark its hits one character early** in a document whose text starts with a
  line break (12 of 40 documents looked at): it counts in the highlighted text, which
  Elasticsearch gives without that line break, and the offset database counts in the text as it
  is stored. Found by the review, in code of before this task; not checked in the viewer itself.
  The scans of the snippets count in the stored text and are right.

## Query expansion, as the prototype has it (3 December 2026)

### 94. The line and the list of the query expansion

Lodewijk on 3 December: make the query expansion as in the prototype
(`globalise-search-prototype/unified/proposal3`): its wording, and what it shows when it is
opened; without the sentence "From kweepeer. Untick what you don't want; the search updates at
once."; in the design of the portal, not that of the prototype; and with an overlay that fits
what it holds. On its own branch and pull request, because it is not part of task 6 and the
component is the dev team's.

- **Upstream**: #289 (Sebastiaan, "Apply selected query expansions to the search query", open,
  last changed 1 December) changes the same component. This rewrite keeps the state as #289 has
  it (`TermSelectionProvider`) and adds to it; `QueryExpansion.tsx` and its styles are new, so
  that file will conflict when #289 is merged and is then taken from here.
- **The line** replaces the button "There are applied synonyms for the search term(s): paard":
  a checkbox "Expand words", then "Also searching variants of **paard** +29, **zadel** +27", then
  "Show variants" / "Hide variants". The number is that of the different variants that are
  ticked.
- **"In documents," is left out** of the prototype's sentence: here the variants are also
  searched in the names of the records on the other tabs (decision 76). The tooltip of "Expand
  words" likewise leaves out that the other tabs search names as typed.
- **The other states, in the prototype's words**: "Off: only the words as typed are searched.",
  "No variants found for these words.", "The expansion service could not be reached; the words
  are searched as typed." (this replaces the sentence of decision 40, point 3). The prototype's
  "(some words could not be expanded)" has no use here: the variants are asked in one request.
- **"Expand words" off** searches no variants and keeps what was ticked. It is not in the url: a
  reload starts with the variants on, as a link does.
- **The list shows everything at once**: each word with its number of variants, under it each
  method with its number, under that the variants, all with a checkbox. Before, a word and a
  method had to be opened first, and "Term:" and "Method:" stood in front of them.
- **The overlay is as large as what it holds**, up to 44rem wide and 60% of the height of the
  screen, and then scrolls. It was half the screen in both directions, whatever it held.
- **The line shows for every query with words**, also when they have no variants; a query of
  pills only has none.

### 96. Code review of the query expansion

The second review (decision 95) also read the new query expansion. Fixed, each with a test:

1. **"Expand words" off still waited for the expansion service** before it searched: 3.6 s with a
   slow service. Off, there is nothing to wait for; the search runs at once.
2. **The line was gone while the variants were looked up**, so the tabs under it moved up and
   down again with every query. The line stays, and says "Looking up variants…".
3. **A variant that two methods give stayed searched when it was unticked under one of them**,
   without a sign. It now goes off and on under both, as in the prototype.
4. **For a screen reader**, the number ran into the word ("paard29"): a word and a method are now
   named "paard, 29 variants". The explanation of "Expand words" was a tooltip only; it is now
   also its description.

Known, and left: **the viewer marks every variant**, also with "Expand words" off or a variant
unticked. The link to the viewer carries the query, not what is ticked (decision 36 says this
for unticked variants). The switch makes it easier to meet. It belongs with the viewer, task 8.

Kept as it is: "+0" behind a word of which every variant is unticked. It says what is searched.



## Task 7: facets per tab (3 December 2026)

Decision 97 is the merge of main into search-vibe of 3 December, in its own pull request (#14).

### 98. Live indexes and index definitions: unchanged; no new hierarchy

`/_cat/indices`, `/_cat/aliases` and the mappings are as in the snapshot of 2 December.
`reference-data-pipeline/data/paths` on origin/main is unchanged since 1 December (a697aca). The
check that Lodewijk asked for at the start of every task (decision 88):

- **No new broader or path field.** `personOccupation.tree` and `placeHierarchy.tree` are made for
  paths (they split on `|`), but hold single ids: no value in either has a `|`. So every facet of
  the records is a list, and a concept still has no second line.
- **For the date:** `dateBucket` of the documents is in the mapping and empty. `language` (in
  #148) is not in the mapping. `documentTypeIdPaths` is filled for 24 documents, as before.

### 99. Upstream pull requests

No open or merged pull request in globalise-huygens/globalise-research-portal changes the facets.
#289 (query expansion), #281 and #282 (the query guide) change `Layout.tsx`, where the search
field of the facets was added: a small conflict when they are merged. #192 (a globe for the places
of a person) changes `packages/map`, which this task looked at and does not use (decision 109).

The facets build on #265 ("indices untangled"), which gave every index a `hierarchyFacets` and a
`rangeFacets` record. An index now has one list, `facets`, with a third type for the lists of the
records; `indices/documents/facets.ts` of #265 is replaced by `fields/facets.ts`.

### 100. Which facets each tab has

One place holds the facets of every tab, in their order: `fields/facets.ts`. They follow #148 and
the list of Lodewijk of 3 December (decision 88), which is newer and wins where they differ.

| Tab | Facets | Field in the index, and how filled |
| --- | --- | --- |
| Documents | Date, Archive, Document type | `startDate`/`endDate` (all), `eadIdPaths` (all), `documentTypeIdPaths` (24 documents) |
| Persons | Date, Place, Occupation, Status, Ethno-religious appellation, Relation, Polity | `dateBegin`/`dateEnd` (94%), `place` (86%), `personOccupation` (94%), `personStatus` (97%), `personIdentity` (5,989), `personRelation` (19,161), `personPolity` (3,055) |
| Places | Place type, Part of | `placeClassification` (91%), `placeHierarchy` (23%) |
| Ships | Date, Place, Ship type, Owner, Departure, Arrival | dates (6%), `place` (94%), `shipClassification` (40%), `shipOwner` (24%), `shipDeparture` (82%), `shipArrival` (87%) |
| Organisations | Date, Place | dates (76%), `place` (91%) |
| Polities & rulers | Date, Place, Polity type, Dynasty type, Dynasty, Ruler | dates (95%), `place` (97%), `polityType` (16 polities), `polityDynastyClassification` (32%), `polityDynasty` (85%), `polityRuler` (84%) |
| Concepts | Concept scheme, Collection | `conceptScheme` (all), `conceptCollection` (56 concepts) |
| Conversions | Date, Place, Unit, Commodity | dates (all), `place` (97%), `conversionUnit` (all), `conversionCommodity` (33%) |

**Hidden, to switch on when the index has them.** Each is one line in `tabFacets`:

| Facet | Why it is not there |
| --- | --- |
| Places: country | `placeCountry` is stored with the record but not in the mapping, so it can't be filtered or counted |
| Organisations: organisation type | The same for `organizationClassification` |
| Documents: language (#148) | Not in the index |
| Documents: settlement (#148) | In the index (`settlement`, empty for a third of the documents), but the list of Lodewijk has date, archive and document type only. `settlement:Ternate` searches it |
| Places: date (#148) | The places have no dates |

- **The documents lost their occupation facet**, as the list asks ("no occupation or other entity
  facets"). `profession:` in the query still searches it. An old link with `profession=…` opens
  without that filter: the router no longer knows the parameter.
- **"Ethno-religious appellation"** is the label of the identity facet, as the field of the query
  language and the suggestions have it.
- **Polity type is one facet** (`polityType`): `polityPolityClassification` holds the same.
- **Status shows the index as it is**, with the occupations among the statuses (decision 88).

### 101. The date

- **1600 to 1799, in bars of 25 years**, as #66 asks, on every tab with dates. The slider and the
  two fields have these bounds.
- **A real count.** `dateBucket` is empty, so the bars are counted in one request with a filter
  per period. A result counts in every period that its dates overlap, as the filter finds it in
  each of them; so the bars together are more than the number of results.
- **It filters every tab that has dates**: the documents by `startDate` and `endDate`, the records
  by `dateBegin` and `dateEnd`. A record with only a first or only a last date counts by that
  date, as `year:` and the result row read it (decision 90, point 5).
- **One key in the url, `date`, for all tabs**, so a period carries over. Places and concepts have
  no dates: they show no date facet and no chip, and are not filtered.
- **All years is no filter.** Setting the slider back to 1600–1799 removes the filter instead of
  filtering on it. Otherwise what has no date would go from the results, and what is wholly
  outside these years: 399 persons before 1600 and 1,471 after 1799, 43 polities, 8 documents.
  Those can't be picked with the slider; `year:1820` in the query finds them.
- **The histogram is for the query and the other facets**, not for the selected period itself, so
  it keeps showing every period.

### 102. The lists of the records

- **The values are ids; a list shows labels.** The label of a value is that of its record in an
  object index, found in one request for all values of a list, by its id or by an identifier.
  Not every field names a record by the address of the record itself:
  - the owners of a ship are `…/actor:Person_726488`, the record is `person:Person_726488`;
  - the rulers of a polity are the placeholder label "Person Identified by Person_24726";
  - the places of a person are mostly GeoNames addresses with a slash at the end
    (`http://sws.geonames.org/2759794/`); the record of Amsterdam has that address, without the
    slash, among its identifiers.
  A person is shown by the first name of the record, as in the result list (decision 61).
- **A record is found by its own identifier only.** The records also list identifiers of other
  records: a polity those of its rulers and dynasties. So a value is matched to the record whose
  id ends with the identifier, or that has the value as an address elsewhere; without this, every
  ruler of Bone was shown as "Bone" (found by an end-to-end test).
- **A value without a record is left out**: there is nothing to show but an id. That is most of
  the places of the persons: 416 of their 8,768 places have a record (60% of the uses); the
  others are GeoNames places that the gazetteer does not have, such as Stockholm and Gdańsk. And
  153 of the 280 values of "Part of" (`NEW_ADMIN_…`, decision 84). A question for the pipeline:
  labels for these places.
- **Ten values, then "Show more"** (thirty at a time), with "10 of 414" next to it, as the
  snippets have it; no box that scrolls. A list has the hundred values with the most results at
  most; the search field above the facets finds the others (decision 106). "Show fewer" makes the
  list short again and keeps it on the screen: what was under it would otherwise come up in its
  place. The keyboard then goes on from "Show more".
- **The selected values are listed first**, also one without results for the search, so that it
  can be seen and unticked.
- **The labels are kept for ten minutes** on the server, also that a value has none. Counting all
  values of the largest list (the places of the persons) takes 0.05 s, looking up their labels
  0.06 s.
- **The names of the concept schemes and collections** are not in an index. They are read from
  their records in the thesaurus, which the concept card reads too (English label, else Dutch),
  and kept for a day.

### 103. What the numbers and the ticks mean

As #122 section 3.1 has it. The values of one facet are alternatives (ship type *sloop* or
*pankor*); every facet with a selection has to fit (and place Makassar). The number of a value is
for the query and the other facets, not for the other values of its own facet: ticking *sloop*
leaves the number of *pankor* as it is.

- **Every tab remembers its own selection**, under its own keys in the url (`ships.type`); the
  chips are those of the open tab. Only the date is shared.
- **A facet value is the concept itself**: the object indexes hold no broader concepts
  (decision 98). So "soldier" in the occupation facet is the persons with exactly that
  occupation, while the pill `profession:soldier` also finds the occupations below it.

### 104. The concept scheme is a list, not a tree

The acceptance criterion says "hierarchical concept scheme facet (#156)". The index has the
scheme of each concept, and no broader concepts: 17 schemes and 3 collections, flat. The list of
Lodewijk says to show such a facet as a flat list of labels until the index has the hierarchy.
The record of a scheme names its top concepts, but the index can't say which concepts are below
one of them, so a tree could not filter. When the index gets a path of concepts, this facet
becomes a `hierarchy` in `tabFacets`, like the archive.

### 105. Add to search

Every value has a "+" that writes it in the search bar and takes it out of the selection of its
facet; the search then runs again. One step in the history, so the back button returns to the
search before. A query with alternatives is put between brackets first: `(peper OR nagelen)
year:1680-1690`.

**A value becomes the thing it is**, as a pill, not the relation of the facet: the departure
Texel becomes the place Texel. That is what #122 means by taking something from the sidebar to
combine it or to keep it on the other tabs.

| Facet | Written as |
| --- | --- |
| Date | `year:1680-1690`, with a button under the two years once a period is selected |
| Archive | A pill of `archive:` with the path of the part; found by `eadIdPaths` |
| Document type | A pill of `doctype:` |
| Occupation, status, ethno-religious appellation | A pill of `profession:`, `status:`, `identity:` |
| Relation, and the types, units and commodities of the other tabs | A pill of `concept:` |
| Place, departure, arrival | A pill of `place:` |
| Owner | A pill of `person:` or `organisation:`, whichever the owner is |
| Ruler | A pill of `person:` |
| Polity (of a person), dynasty | `polity:"…"`: these are names in the index, not ids |
| Part of; concept scheme; collection | No "+": see below |

- **The tab of the facet has to find the pill**, or it would show a dash after the "+". So the
  field registry now says how the tabs with records search these fields (a unit test checks it
  for every facet): `place:` on the persons, ships, organisations, polities and conversions (the
  records with that place); `person:` on the ships (owner) and polities (ruler); `organisation:`
  on the ships; `polity:` on the persons; `concept:` on the places, ships, polities and
  conversions (their types, units and commodities). This replaces the last point of decision 77
  ("`place:` is not searched on the Persons, Ships and other tabs"). A typed value works too:
  `place:batavia` on the Ships tab is the ships with a place called Batavia.
- **So these tabs now show a number where they showed a dash**: `polity:Siam` finds 45 persons.
- **A pill can find more than the facet value did**: `place:Texel` is the ships with Texel as any
  of their places, not only as departure; an occupation pill includes the narrower occupations.
  Never less.
- **No "+" where the query language has no field for it.** "Part of": `place:Ambon` on the Places
  tab is Ambon itself, not the places within it. A concept scheme and a collection are no
  concepts. Logged rather than given a pill that finds something else.

### 106. The search field above the facets

Added to the task on 3 December (decision 91). One field searches the values of all facets of the
open tab; its placeholder is "Search the properties", as in the design of #158.

- **It searches labels**: every word of the text has to be in the label, in any order, whatever
  the capitals and accents (`curacao` finds Curaçao).
- **And the other names of a record.** The label of the place that the archives call Batavia is
  Jakarta, and a concept has its English label. So a value is also found by any other name of its
  record (`batavia`, `soldaat`), and the row then shows that name behind the label.
- **The lists are searched on the server**, which has the labels of all values and not only of
  the hundred that a list gets. **The archive and document type trees are searched in the
  browser**, which has the whole tree: what fits stays, with the path to it, opened.
- **A facet without a value that fits says so**; the date has nothing to search and stays.
- **The text is that of the tab**: another tab starts empty. The lists follow 250 ms after the
  last key; an emptied field at once.
- **What is ticked stays at the top of its list**, also when it does not have the text that is
  searched: the list keeps the selection by the values it shows, and a value that was not there
  would go from the selection with the next tick.

### 107. The chips

A chip names its facet and the label of the value ("Ship type: sloop", "Date: 1700–1710"). The
chips ask the server for their labels themselves: on a narrow screen the facets are not on the
page, and a list does not always have the value. Before, a chip took its label from the tree of
its facet. A value without a label says "unknown" rather than an id.

### 108. The url

- `date`, `ead` and `document_type` as before; the facets of the other tabs as `<tab>.<key>`
  (`ships.type`, `persons.occupation`, `polities.dynasty_type`), which the router accepted since
  task 6. A value is what the index holds: mostly the address of a record.
- **A parameter of that form that is no facet** (`ships.colour`) stays in the url and does
  nothing, as before (decision 90, point 1).
- **The router lost `profession`** from its list of facets (decision 100). That is the only
  change outside `packages/search`.

### 109. The globe is no coordinates facet

Lodewijk asked to check whether the globe map of the repo can filter the places by area.
`packages/map` (`WorldMap`) draws places and voyages on a globe that can be turned, with a click
and a popover per place; it has no way to select an area. `place-objects` has the coordinates
(`geoPoint`), so a filter by a box on the map is possible, but selecting an area is new work on
the map. Not built; a facet for later.

### 110. Known, and left

- **The pill of a part of the archive has no icon or colour**: the pills take theirs from the
  entity types of the design package, which has none for the archive.
- **A ticked value of the archive tree that has no documents for a new query** is not in the tree,
  and goes from the selection when another value is ticked: the library keeps the selection by
  the tree it is given. This was so before. The lists don't have it: they always list what is
  ticked.
- **The place facet of the polities** has one polity per place for nearly all of its 261 values.
  It is in the list of facets, so it is there.

### 111. Code review of task 7

A fresh session ran `/code-review` on the whole branch and checked its findings in the browser and
on the live indexes: 12 findings and some smaller points. Fixed, each with a test, unless it says
otherwise:

1. **A period in the url outside 1600–1799** (the slider went to 1899 before, so such links
   exist) gave a wrong pill: for `date=1750:1850` the button wrote `year:1750-1799` and the filter
   stayed; for `date=1800:1899` it wrote `year:1800-1799`, which the bar refuses. The date facet now
   reads the period of the url itself: the chip and the "+" have its years, the slider shows the
   part of them that it has. The filter was right all along. An emptied year field no longer
   writes `NaN` to the url (this was so before the task).
2. **"+" on a value while another value of the same facet was ticked** found far fewer than the
   number behind the value: *sloop* ticked and "+" on *pankor* (1,160) gave 0, the ships that
   are both. "+" now empties the selection of its facet, so that it finds what the number says.
   This changes decision 105, which said that only the value itself goes from the selection.
3. **A searched tree could not be closed, and stayed open after the field was emptied.** A
   searched tree now starts open down to what was found, and no further: a level that has the
   text itself stays closed (decision 106 says "the path to it, opened"; the levels below it were
   opened too). Its arrows work, and an emptied field gives the tree as it is without a text.
4. **The "+" of a document type below another** wrote a pill with the path as its id, which the
   Concepts tab took for a concept it does not know. The pill of a document type is now the
   concept, the last level of its path; only a part of the archive is its path.
5. **A facet request that Elasticsearch stopped after ten seconds was sent three more times.**
   The facets now leave such a request, as the result list does. Not tested: it needs a search
   that takes ten seconds.
6. **Values of a request reached the thesaurus and the kept labels unchecked.** A selected value
   is only asked from the thesaurus when it is an address of the thesaurus, a hundred at most; and
   that a value has no record is only kept for values of the index, not for whatever a request
   comes with. A lookup that waits for its answer no longer loses what was kept when that expires.
7. **A selection of more than 200 values failed every request.** Unticking one part of a level of
   the archive leaves all its other parts selected, and the largest level has 2,924. The limit,
   which this task added, is now 3,000. Not tested in the browser: a link with that many values is
   too long anyway.
8. **The label lookup could miss a record, and took any of several records with the same
   address.** It asks for more hits, and for an address that a place shares with the forts and
   offices in it (Makassar: `GLOB_189`, `GLOB_189_HUM_1`), it takes the place itself.
9. **A failure looked like no value.** A chip whose label could not be asked says "label not
   loaded", not "unknown", and keeps the labels it has while one more is asked. The concept scheme
   facet fails with "could not be loaded" when the thesaurus can't be read, instead of saying
   that it has no values.
10. **Smaller**: an emptied search field of the facets is followed at once, also when typing goes
    on right after it; every list is named after its facet for a screen reader ("Values of Ship
    type"), as are "Show more" and "Show fewer"; "No values with …" is announced; the separator of
    paths is defined once; the test of the owners now tests a person too, and the ruler by its
    number.

**Known, and left: a place can be in a list twice.** The persons name a place by its Globalise
address or by its GeoNames address, and for 28 places some persons have the one and some the
other: "Makassar 118" and "Makassar 62", "Cape of Good Hope 33,719" and "759". Each row finds the
persons with that form of the address only. Making one row of them means that a tick stands for
more than one value of the index, which the selection, the url and the chips don't do now. Mostly
the second row is small and far down the list. Better solved in the index: one address per place
(a question for the pipeline, with the labels of decision 102). The pill does find both: the "+"
of either row writes the place itself, which finds all 180 persons (checked on the index).

Also left:

- **A list facet that failed while a text was searched stays failed while typing on**, until "Try
  again": the message goes when the url changes, and the text of the search field is not in the url.
- **A query that ends in `OR`** gets the added part as another alternative. Such a query has an
  error and is not searched until it is corrected.
- **More than 10,000 values in one list** would be cut short without a sign. The largest has 8,768.
- From before this task: Space on a row does not tick it, the remove buttons of the chips all
  have the same name, and the bars of the histogram have no name.

Checked by the review and found right: every pill finds its own value on its own tab (all values
of all facets, on the live index); the counts and filters; the selection per tab and the shared
date; the history; a narrow screen; the keyboard; what of a request reaches Elasticsearch.

## Task 7, after Lodewijk tried it (3 December 2026)

### 112. The hierarchy of the thesaurus comes from its records, not from the index

Lodewijk on 3 December: the data has more hierarchy than the facets showed; can that be solved
outside the index (a mapping made from the JSON records, which feeds the facets), because adding
it to the index is hard? It can, and it is.

- **A hierarchy file.** Every record of the thesaurus names the concepts above it. A script reads
  all records (9,336 concepts, 17 schemes; a few seconds) and writes
  `packages/search/src/data/conceptHierarchy.json`: per concept its broader concepts and its
  schemes, per scheme its label and top concepts. `pnpm --filter @globalise/search hierarchy:build`
  makes it again when the thesaurus has changed. The file is in the repo, so the search needs no
  other server for it and a build is the same every time. It is only read on the server (1.5 MB).
  Putting it on the object store instead is a small change: one place reads it
  (`hierarchy/conceptHierarchy.server.ts`).
- **Trees.** A facet whose values are concepts is a tree: occupation, status, identity and
  relation of the persons; the types of places, ships, organisations and polities; dynasty type;
  unit and commodity of the conversions; and the concept scheme of the concepts. The index still
  says which records have which concept; the file says what is above it.
- **A concept with two broader concepts is in the tree twice**, with the same count: 1,522
  concepts have two, some up to seven. The deepest way is nine levels.
- **Counts per level are exact.** The values are counted as before; then one more request counts,
  for every level, the records with any of the values at or below it. A person with two
  occupations under one level counts once. On the largest case, the occupations of all 728,921
  persons (562 values under 210 levels), that request takes 0.05 s.
- **A ticked level is also everything below it.** The filter and the count of a level are the
  same set of concepts. The url holds the way to the level (`persons.occupation=<top>|…|<level>`),
  as for the archive.
- **The pill of a level** is the concept, and on the tabs with records a concept pill now also
  finds the concepts below it by the hierarchy file. Before, those came from the paths of the
  `persons` and `documents` indexes only, which the types of ships and places are not in. So
  `concept:watercraft` finds every ship with a type. The documents still use the paths of their
  index: their text holds a token per concept, and a broad concept has thousands below it.
- **Status starts at the concept schemes**, because its values are of several schemes
  (occupations, person related concepts, …). A scheme is no concept, so it has no "+".
- **The concept scheme facet is the thesaurus itself** (this replaces decision 104): the schemes,
  and below them the concepts that have concepts below them. A concept without any is a result,
  not a level. A level counts the concepts at or below it.
- **Searching the filters** finds a level by its label or another of its labels (`soldaat`), and
  opens the tree down to it.

Where the hierarchy is still not shown, and why:

| Facet | Why |
| --- | --- |
| Document type (documents) | It is a tree already, from the paths in the index. But only 24 of the 337,817 documents have a type there. Which document has which type has to be in the index: a filter and a count can't be made from records outside it |
| Part of (places) | The index has the places that a place is in as a list, and 153 of its 280 values have no record. A tree needs the place records read the way the thesaurus is; not done |
| Entities and events in the documents | Lodewijk expects these tags in the index later. The annotated text already has a token per annotation type, and counting twenty of them for a search takes 0.05 s, so a facet "Events" (category, then type) and one for the kinds of entities can be made now. Not built: the list of facets for the documents does not have them yet. A question for Lodewijk |

### 113. Country and organisation type, without a new index

Lodewijk asked where these two facets are. The index has both with its records, not in its
mapping, so it can't filter or count them (decision 100). Elasticsearch can read a field from the
records at the time of a search (a runtime field): 0.13 s for the 7,206 places, 0.04 s for the 270
organisations. So both facets are there now: **Country** (a list of 224 names, no "+": the query
language has no field for it) and **Organisation type** (a tree of concepts, with `concept:` on
the Organisations tab). `stored: true` in `tabFacets` marks them; when the mapping gets the
fields, that flag goes and nothing else changes.

### 114. The names of places outside the gazetteer, from GeoNames

Lodewijk suggested a mapping from GeoNames for the birthplaces that the gazetteer does not have
(decision 102: 8,352 of the 8,768 places of the persons had no name). `places:build` reads the
GeoNames addresses that the records have from the index, and their names from the file of
GeoNames with all places (`allCountries.txt`), into `packages/search/src/data/geonamesPlaces.json`:
8,266 of 8,275 have a name. The Place facet of the persons now lists 8,597 of its 8,768 values.

- A place with a record is shown by its record, as before; the GeoNames name is for the others.
- Such a place can be ticked, and has no "+": it is no record, so no pill can find it.
- Only the name is taken: places with the same name (two villages called Oosterhout) look alike.
- GeoNames is licensed CC BY 4.0; the file says where it is from.

### 115. The globe on the Places tab

Lodewijk asked where the globe of the design is. Decision 109 said it can't filter by area, which
still holds. It can show: under the facets of the Places tab is the globe of `@globalise/map`
with a dot for every place of the results that has coordinates (6,902 of the 7,206 have them). It
turns to the middle of the dots; the pointer on a dot names the place, a click opens its card. It
is loaded only on the tab that has it. The search package now depends on the map package.

### 116. Layout and wording (Lodewijk, 3 December)

- **The tabs fit every screen.** They fill the width of the column of the results: all in one row
  when that fits (from about 1,500 px of screen), four next to each other below that, two on a
  phone. No row that scrolls sideways (this changes decision 81).
- **Everything in the column is as wide as the tabs**: the order ends where the tabs end, the size
  of a page too, and the rows are as wide. The column is no wider than the tabs need for one row
  (72rem). This replaces the width of decision 93 (a row no wider than 46rem).
- **On a wide screen the facets and the results are in the middle.**
- **The search bar is above the results**, as wide as they are, not above the facets.
- **The search field of the facets is on one line with the tabs**, as high as they are, and says
  "Search the filters". What is said about the query (the spelling variants) is above both, with
  more room under it.
- **The titles of the results are a size smaller** (1.125rem).
- **On a phone the filters come in from the right**, where their button is.
- **The date histogram** no longer shows a dark bar behind the bar under the pointer, and its
  tooltip is in the sans.
- **Names**: "Identity" (was "Ethno-religious appellation"; the field of the query language and
  the suggestions keep that name, from #123), "Voyage departure place" and "Voyage arrival place".

### 117. A concept shows its other labels (replaces part of decision 83)

Under the label of a concept in the result list are its other labels, in every language: eight of
them, and "+7" for the rest. The list of 3 December had the broader concept there; Lodewijk asked
for the alternative labels instead.

### 118. Known after these changes

- **Ticking the only level below a level ticks the level above it**: the library that keeps the
  selection of a tree stores the level whose levels are all ticked. "Ship types" has one level
  below it, "watercraft"; ticking that selects "Ship types", which also has the few concepts that
  are in the scheme and not under watercraft.
- **The tree of the Concepts tab is large**: 700 kB for all concepts. It is asked once per search
  and kept for five minutes.
- **The label lookup asks the index in batches of 2,000**: its server refuses larger requests.

### 119. The globe is a place filter, on every tab with places (replaces decision 115)

Lodewijk on 3 December: smaller dots; no text under the globe; the globe on the other tabs too,
with the places of the results of that tab, only as a way to filter: a click on a dot filters on
that one place, and the filter shows among the chips.

- **Which tabs.** Persons, places, ships, organisations, polities and conversions: the tabs whose
  records have places. The globe is under their Place facet, and shows the places that the
  results of the tab have, with the query and all filters.
- **A click sets the Place facet** to that one place, in place of what was ticked there. So the
  chip, the ticked value in the list and the url (`persons.place`) are those of the facet; the
  chip takes the filter away. On the other tabs it keeps the records with that place.
- **On the Places tab the place is the result itself.** Its 7,206 places are too many for a list,
  so the tab has a place facet that is not listed (`hidden`), on the id of the record; the globe
  sets it, and the chip shows it.
- **The birthplaces are on the globe too.** The file of GeoNames names now also has the
  coordinates, so the globe of the persons has 8,591 places instead of the few hundred of the
  gazetteer.
- **Smaller dots**: 2 px when there are more than 500 places, 3 px for more than 50, and 4 px
  for a few, which are otherwise hard to find and to click. The globe of `packages/map` got an
  option for the size of a dot; the size that the other pages use is the same as before (5 px).
- A place that the index names in two ways (decision 111) is two dots on the same spot; a click
  takes one of them.

**Filtering by a region, by drawing a rectangle: possible, not built.** The places have
coordinates in the index, so "the places within these bounds" is a filter Elasticsearch has; for
the other tabs it would be "the records with a place within these bounds", through the places. What
it needs is the drawing: the globe turns when it is dragged, so a rectangle needs its own way to
be drawn (a key held down, or a button), which is new work in `packages/map`, where upstream pull
request #192 is open. And a rectangle on a globe is one of longitudes and latitudes, which looks
bent. About half a day with tests. A question for Lodewijk whether it is worth that now.

### 120. The histogram ends in 1824

Lodewijk asked why it ended in 1799 when there are documents from 1800, and one that runs to 1806
(a data error, he says). The years were those of #66: 1600 to 1799, in bars of 25 years
(decision 101). Eight documents start after 1799, and more persons and polities. The date facet
now has one more bar, 1800–1824. What is outside 1600–1824 is still not on the slider (some
organisations and polities run into the twentieth century); `year:` finds it.

### 121. Should every facet value be ticked at first?

Lodewijk on 3 December: it is odd that the facets are unticked by default; should they not reflect
what you are seeing, expanded and ticked for what applies? Not done as asked, and this is why.

- **A tick is a filter.** With every value ticked at first, the ticks no longer say what was
  narrowed down, and the chips and the url would have to hold everything or what was taken out.
- **Unticking would have two meanings** for records with more than one value: a person who is a
  soldier and a sailor, with *soldier* unticked, is in the results or not.
- **The facets already show what applies**: only the values that the results have are listed,
  each with its number. #122 (section 3.1 and 3.2) has it this way too: a tick narrows down, and
  the numbers show the effect of the query.

What was done for the same wish, that the facets show what there is without clicking:

- **A small tree is open.** A tree with at most fifteen items is open altogether, which it is
  after a narrow search; and a level that is the only one of its level is always open (all ship
  types are under "watercraft"). A large tree stays closed, and keeps how it was opened by hand.

If the ticks should still follow the results, that is a change to #122; a question for Lodewijk.

### 122. Small things of the third round

- **"+" and the arrow of a level are on one line with the text**: everything in a row of a facet
  is in the middle of its height.
- **Black under the last facet**, as everywhere; it was grey.
- **Facets for the entities and events in the documents** wait until the index has those tags
  (Lodewijk, 3 December), though the annotated text could give them now (decision 112).

## Task 7, code review of the second and third round (3 December 2026)

### 123. Code review of the trees of concepts, the stored fields, GeoNames and the layout

A fresh session reviewed the two commits after decision 111 (`a1f797c4..0be8e547`), in the browser
and on the live indexes. The globe was reviewed too, and is left as it is until upstream PR #192,
which changes `packages/map`, is merged (Lodewijk, 3 December): decision 126 lists what was found.
Fixed, each with a test, unless it says otherwise:

1. **A broad level made requests larger than the search server takes** (1 MB; nginx answers
   413). Every concept below a level went into the request, under both its addresses, once per
   field: 2,314 concepts below "occupations by activity group", 4,099 below "commodities". A tick
   or "+" on such a level broke another facet, the counts of the tabs or the whole search. Now a
   search asks for the concepts that the field holds (`heldConcepts.ts`, kept ten minutes): the
   filters of the trees, the concept pills of the tabs with records, and the level counts, which
   are also split over more requests above 4,000 values. The client zips its requests as a
   second guard; the server takes those (tried: 1.85 MB refused plain, taken zipped). A concept
   that is new in a field is found by a filter or pill after at most ten minutes.
2. **A concept scheme counted fewer concepts than its filter found**: "Not otherwise classified
   in this thesaurus" said 418 and found 485. 67 concepts are in that scheme and hang below the
   top of another. A scheme is now, for its count too, every concept in it and below those. Its
   number can be more than what the tree shows below it: those concepts are shown under their
   own top.
3. **A tick of the only level below a level became the level** (decision 118, first point, which
   said this of "Ship types" only). It was common: 84 levels of Occupation are a value themselves
   with one level below them. *steward's mate* (2,866) ticked became *steward* (5,555). See
   decision 124.
4. **A selected value that the tree does not have was dropped at the next tick**: a concept
   without its way in the url, a level without results. `FacetTree` now keeps such values.
5. **The tabs cut their names and counts** at screens of 920–1030 and 520–620 px: "Documents
   (337,…". Four tabs next to each other now need a column of 40rem, where the longest fits, and
   on the narrowest phones (under 340 px) the icons go. Between 780 and 1060 px, next to the
   filters, the tabs are two next to each other: decision 116 and the manual said four.
6. **Texts of a request were kept without a bound**: `withNarrower` kept a set for every id it
   was asked, and the chips asked the labels of selected concepts as if they were values of the
   index, so that "has no record" was kept for any text. Only concepts of the thesaurus are kept
   now, and the chips ask as the lists do (`asked`).
7. **`hierarchy:build` stopped at 10,000 concepts without saying so** (there are 9,336). It now
   fails when the index has more than it read. Not tested: it is a script against the live index.
8. **The Concepts tab looked up the labels of all 9,336 concepts** to label some 1,260 levels. It
   asks for the levels only.
9. **A concept under both its addresses in one field** would have been counted by one of them.
   The counts are added. No field has both today.
10. **A data file that could not be read** stayed failed until a restart. The next call reads it again.
11. Texts: the test that said "counts each level" says what it checks; `searchLayout.e2e.ts`
    names decision 116; comments on the Concepts tab and the build script.

Answered, not changed:

- **The hierarchy file is in the client build** as a file of its own (1.5 MB), because
  `resolveQuery.server.ts` is reachable from code that the browser loads. No code of the page
  asks for it, so a browser never downloads it, and its content is the public thesaurus.
  ARCHITECTURE.md said "on the server only"; it now says this.
- **The tree of a facet is asked again at every tick in it**, because the ticked values are part
  of the request (a ticked concept stays in the tree without results). It takes 0.05–0.2 s.
- **Unticking one level below a ticked level** now leaves the other rows ticked, among them
  "… itself", so it no longer drops the records of the level itself.

### 124. A level that is a value has a row for itself (replaces the first point of decision 118)

The library that keeps the ticks of a tree (`Hierarchy` of `@knaw-huc/faceted-search-react`) takes
a level for the sum of the rows below it: all of them ticked is the level ticked. For concepts
that is not so: a level can be a value itself. So such a level gets a first row for itself,
"steward itself", with the records that have just that concept. Its value in the url is the way to
the level with nothing after it (`a|b|`), and its filter is the concept without what is below it.

- **Why not keep the selection ourselves**, without the library: the code would have to say what
  unticking one level below a ticked level means, and the answer needs this row anyway.
- **No "+"**: a pill of a concept is the concept with everything below it; the query language has
  no way to say "without".
- **Not on the Concepts tab**: its tree has the levels above the results, not the results. There
  a tick of every level below a level still adds the level itself and the concepts directly below
  it that have nothing below them. Known, and small: a few concepts.
- **The wording "itself"** is mine; it is one function (`toOwnLabel`).

### 125. Question: fields for Unit, Commodity and Relation in the query language?

"+" on a level of Unit, Commodity (conversions) or Relation (persons) writes a `concept:` pill,
and `concept:` looks in every field of concepts of a tab. A level that is above values of both
Unit and Commodity then finds more than its number: *commodities* 699 as a commodity, 1,210 with
the pill; 16 levels of each differ. Relation differs by a few persons on 4 levels. The types of
polities and dynasties share `concept:` too, and do not differ today.

Exact would be a field of its own for each (`unit:`, `commodity:`, `relation:`), as `profession:`,
`status:` and `identity:` are. That is three new fields of the query language of #122, which the
Documents tab can't search, and the registry asks every field to say how the documents are
searched. **Question for Lodewijk and the dev team: add these fields, or keep `concept:`?** Until
then the manual says that a `concept:` pill can find more than the level.

### 126. The globe: found in the review, to look at after upstream PR #192

Not changed now. For each: where it is solved.

1. **Places on the far side of the globe are named and clicked**: the pointer on open ocean can
   name a place behind the horizon, and a click filters on it. `packages/map` (`drawMap.ts`).
2. **The first place within 5 px wins, not the nearest**, so in a dense region most places can't
   be picked. `packages/map`.
3. **1.2 MB per search on the Persons tab** (8,591 places with address, label and coordinates),
   also when the Map facet is closed. `packages/search`: shorter values, and ask when it is open.
4. **Every new set of places redraws from 110°E and then turns.** `packages/map`; in
   `packages/search` only the turning can be skipped.
5. **Mouse only**: no keyboard way to a dot, and on the Places tab the place facet has no list
   next to the globe. Partly `packages/search` (a list or search for that facet), partly `packages/map`.
6. **The tests click the middle of the canvas after a fixed wait.** `packages/e2e`, with a way
   to ask the globe where a place is.
7. **`placeRadius` changes the files that #192 changes**: expect a conflict. `packages/map`.
8. Small, in `packages/search`: `ResultsGlobe.tsx` redefines a type of the map package and has
   its own `geoCentroid`; `geojson` types without `@types/geojson`; ARCHITECTURE.md says "the
   Places tab" in two places where it is every tab with places.

### 127. `concept:` stays for Unit, Commodity and Relation (answers decision 125)

Lodewijk, 3 December: keep `concept:` for now. Nothing is counted twice: a conversion is one
result. The row of Commodity counts the conversions with the concept as their commodity (699 for
*commodities*); the pill finds those with it as their commodity or their unit (1,210). The 569
with it as a unit are coins, which the thesaurus has below "commodities": stuiver, pagoda,
rixdollar, rupee, reales. 91 of the 380 unit concepts in the index are below it. The manual says
that a `concept:` pill can find more than its level.

### 128. What the indexes need for the hierarchy (checked against reference-data-pipeline)

Lodewijk, 3 December: the hierarchy will come to the Elastic indexes, and the facets are looked
at again then. Checked: `data/paths/*.yaml` of reference-data-pipeline at origin/main (`ba22c17`;
the files last changed in `6d563a6`, which marks most facets `# hierarchy`), and the live mappings.

**The yaml files do not give a hierarchy yet.** Two things are missing:

- **The paths of a facet select the value itself**: `…ascribes_social_status[*].id` is the
  concept, and nothing follows it to its broader concepts. `# hierarchy` is a comment on the
  type of the field. The live index shows what that gives: `personOccupation` and `placeHierarchy`
  already have the hierarchy mapping, and `personOccupation.tree` holds single concepts, no paths.
  That is why decision 112 reads the hierarchy from the thesaurus.
- **The hierarchy mapping of today finds "a concept and below", not "the concept itself"**: the
  field is `text` with a subfield `.tree` (tokenizer `path_hierarchy`, delimiter `|`). The `text`
  field can't be filtered by a whole value or counted (Elasticsearch answers 400).

What the index needs, for the facets to work from it:

1. **The value is the way from the top down to the value**, ids joined with `|`:
   `top|…|broader|concept`. As `occupationIdPaths` of the index `persons` and
   `documentTypeIdPaths` of `documents` have it. The pipeline has to follow the id to its record
   and walk up its `broader` (for a place: what it falls within).
2. **One value per way**: a concept with two broader concepts has two.
3. **The main field as `keyword`, next to `.tree`.** A filter on the whole path in the keyword
   field is the concept itself ("steward itself", decision 124); on `.tree` it is the concept and
   everything below it. Or a second keyword field with the concept alone. Without one of the two
   the row "… itself" has no count and no filter, and a tick of the one level below a level is
   again a tick of the level.
4. **The same form of id at every level**, the one that `id` of `thesaurus-objects` (or
   `place-objects`) has, so that the labels of the levels can be looked up.
5. **The concept scheme as the first level** where the values are of more than one scheme
   (`person_status`).
6. **For the Concepts tab, the way of the concept itself** in `thesaurus-objects`.
   `concept_scheme` selects the ids of schemes only (`topConceptOf` of the concept or of a broader
   one): a list of schemes, without the levels between a scheme and a concept that the tree shows now.
7. **Places**: `6d563a6` takes `place_hierarchy` and `place_country` out of `place.yaml`. The
   facets "Part of" and "Country" are on those two fields. Either they stay, or `place` becomes
   the way along "falls within" and the two facets move to it; a country is then a level of the
   way, or has no source.

What goes from the app when the index has this: the hierarchy file and its script (but for the
Concepts tab without point 6), the lookup of what a field holds and its ten minutes, the second
request for the numbers of the levels, and the size of the requests: a level is one value. What
stays: the row "… itself", for the reasons of decision 124, which are the data and the tree
library, not where the hierarchy is kept.

### 129. Ticked and partly ticked, and the buttons that open a level (checked, not changed)

Lodewijk asked on 3 December whether a ticked level can look different from a level with only
some of what is below it ticked, and whether the buttons that open and close a level are those
of the viewer. Both checked in the browser:

- **A level is ticked (a check mark) or partly ticked (a dash).** Every level above a ticked row
  shows the dash. This is the checkbox of the dev team's tree, which the viewer's menu of entity
  tags uses in the same way.
- **The buttons are the viewer's**: `ExpandCollapseIcon` of the design package, at the end of
  the row, pointing right when closed and down when open. 20 px in the head of a facet, as in the
  sidebar and the table of contents of the viewer; 16 px in a row of a tree, as in the viewer's
  menu of entity tags. The task only put it in the middle of the height of a row (decision 122).
- **Known: a concept with two broader concepts is ticked where it was ticked only.** *steward's
  mate* is below *steward* and below *mate*. Ticked below *steward*, its row below *mate* stays
  empty, and *mate* shows no dash, though the filter is the same concept. A value of a tree is
  the way to a row (decision 112), and the tree library keeps the ticks by that. Showing both
  rows ticked needs our own rule for what a click on the other row then does.

### 130. The ticks of a tree are kept by the concept, as in the viewer (replaces parts of 124 and 129)

Lodewijk, 3 December: a concept with two broader concepts should be ticked in both places, as he
remembered from the viewer. Checked: the viewer's menu of entity tags (`EntityHighlightMenu`)
has every tag in one group, so it never shows one tag twice. But its rule gives exactly this: it
keeps the ticks by the tags, and a group is ticked when all its tags are and partly ticked when
some are. The rule is inside that component, so it could not be imported; `utils/treeSelection.ts`
does the same for the facets:

- **The ticks are kept by the rows at the ends of the tree**, and by what a row is, not where it
  is: for a tree of concepts its concept (`toRowKey`). *steward's mate* ticked below *steward* is
  ticked below *mate*, *mate* shows a dash, and a click on either place unticks both.
- **The url holds as few rows as say the same**, as before: a level for all below it, and one
  place of a concept, the one in the largest ticked level.
- **A concept that the url names without the way to it** is now ticked where it is, and written
  with its way at the next tick. Decision 123, point 4, only kept it.
- **`Hierarchy` of the facet library is no longer used** by the tree. Decision 124 said we would
  not keep the selection ourselves; the row "… itself" of that decision stays, and makes the rule
  true: a level is the sum of its rows.
- The archive tree and the lists use the same code, with every row only itself: they behave as
  they did.

### 131. The index plan in reference-data-pipeline#5, and what the portal adds (corrects decision 128)

Lodewijk pointed to the issue he made on 3 December,
[reference-data-pipeline#5](https://github.com/globalise-huygens/reference-data-pipeline/issues/5)
(no comments yet). It says what decision 128 missed: the indexer fills the hierarchy fields
itself. It picks up the `# hierarchy` markers of the yaml files and writes paths from a file with
the hierarchy per concept (`concept-index.json`), and for places from a file that Leon will
provide (`place id → paths`, steps joined with `|`). So point 1 and 2 of decision 128, the value
as a way and one value per way, are planned. The model is there already: `occupationIdPaths`,
`statusIdPaths` and `identityIdPaths` of the index `persons`, and `professionIdPaths`,
`documentTypeIdPaths` and `eadIdPaths` of `documents`.

Not in the plan, and written as a comment for the issue (to be posted by Lodewijk, or on his word):

1. A `keyword` next to `.tree`, for the concept itself (decision 128, point 3).
2. The way of the concept itself in `thesaurus-objects`, for the tree of the Concepts tab
   (decision 128, point 6).
3. `place_hierarchy` and `place_country`, which the facets "Part of" and "Country" read and
   which are no longer in `place.yaml` (decision 128, point 7).

And one check: the form of the ids in a way; any form works when it is the id of a record.

### 132. Country and "Part of" will come from the place hierarchy (corrects decisions 128 and 131)

Lodewijk, 3 December: `place_hierarchy` and `place_country` were taken out of `place.yaml` on
purpose. They become part of the place hierarchy that Leon provides (reference-data-pipeline#5).
So point 7 of decision 128 and point 3 of decision 131 are no gap. What follows for the portal:

- The facets "Part of" and "Country" of the Places tab move from `placeHierarchy` and
  `placeCountry` to the place paths when the index has them. Until then they read the two
  fields, which have to stay in the index that long.
- A filter on country needs to know which step of a path is the country. Asked in the issue.

## Upstream updates (3 December 2026)

### 133. Upstream main into main, and main into search-vibe

`main` of this fork was 11 commits behind `globalise-huygens/globalise-research-portal`. Upstream
`main` was merged into `main` through PR #13, and `main` into `search-vibe` through a pull request
of its own, as decision 55 describes. Neither merge had a conflict.

What came in: the translation view, for which the transcription is split into diplomatic and
normalized and the `line-by-line` package is renamed to `plain` (upstream #324); polity cards
with their dynasties and reigns (#293, #294); and the collection and theme pages, the research
guide pages and shared content cards (#330). None of it touches `packages/search`,
`packages/searchfield` or `packages/e2e`, and nothing in the search imports `line-by-line`.

After the merge, `pnpm build` passed (the 16 lint warnings were there before), and so did all
177 end-to-end tests.

## Task 7, the index plan continued (3 December 2026)

### 134. Posted to reference-data-pipeline#5, and two place questions to check later

The comment for the issue (decision 131) was posted on 3 December, with the indexes that already
work as the model and two requests: a `keyword` next to `.tree`, and the way of the concept
itself for the Concepts tab
([comment](https://github.com/globalise-huygens/reference-data-pipeline/issues/5#issuecomment-7388672154)).

Lodewijk left the two questions about places out of it; we check them at a later stage, when Leon
provides the place hierarchy:

- **Do `placeHierarchy` and `placeCountry` stay in the index until the place paths are there?**
  The facets "Part of" and "Country" of the Places tab read them. An index without them and
  without the paths leaves both facets empty.
- **Which step of a place path is the country?** A filter on country needs to know.

To do at that time: move the two facets to the place paths (`fields/facets.ts`), and take
`stored` from Country when its field is in the mapping.

## The image of search-vibe (3 December 2026)

### 135. A merge into search-vibe publishes the image; it failed for want of a tag

After PRs #14 and #15 were merged, the run "Build image" of `search-vibe` failed twice at its
last step, "Push image": `tag is needed when pushing to registry`. The build itself passed.

- **Cause.** Since `6e2f5d6b` (3 December, on `main`, here with PR #14) the workflow pushes the
  image for a push to the branch `search-vibe` too. But its list of image tags had `latest` for
  `main` and the name of a git tag for a pushed tag, and nothing for this branch: an image
  without a tag can't be pushed.
- **Fix.** A push to the branch `search-vibe` gives the image the tag `search-vibe`: the same
  image that the git tag `search-vibe` gave (`ghcr.io/…-experimental:search-vibe`), which
  Lodewijk's website shows. A merge into `search-vibe` now publishes it; moving the git tag by
  hand is no longer needed for that.
- **Now.** The git tag `search-vibe` was moved to `63e97dc9`, the merge of PR #15, which
  publishes the image the way it did before.
- Not tried: the workflow only pushes from `search-vibe`, so the first run after this is merged
  is the test.

## Task 7, cards of values and scrolling (3 December 2026)

### 136. A value of a facet shows its card, as the tags of the viewer do

Lodewijk, 3 December: the tags of the viewer show a small card under the pointer; the facets
should too, with what the data says about a value.

- **Upstream checked first** (3 December): #335 "Share NER classification previews" (open)
  changes the preview of the viewer's tags and adds two exports to `object-card/src/index.ts`,
  where this adds one: a conflict of one line at most. #192 "Show person places on a globe"
  (open, conflicts with upstream main) is decision 137. #340 makes the address of Elasticsearch
  configurable and touches `elasticsearch/client.server.ts`, which this does not. No other open
  pull request touches the facets.
- **Reused, not rebuilt.** The card is `EntityPreviewCard` in a `WrappingPopoverCard` of the
  design package, filled by `getResourcePreview` of the object-card package from the record at
  the address of the value: what a link in an object card shows. `getResourcePreview` was not
  exported; it is now. The search package depends on the object-card package for it.
- **Which values**: a concept or scheme of a tree, a document type, and a value of a list that is
  an address of ours (a place, a person, an organisation, a collection). A name (a polity of a
  person, a country), a place that only GeoNames has, and a part of the archive have no record.
- **The pointer on the name or the number opens the card after a moment, next to the row**, so it
  covers the results and not the list. A click is still a tick. The record is read when the card
  first opens.
- **For the pointer only.** The keyboard focus of the tree is on a row, which the card does not
  follow, and a touch on a name is a tick. The object card of a value is reached from a result.
  To do when the dev team's tree gets it, or as a task of its own.
- **`defaultSearchTab` of the router** got its own type (`'documents' satisfies SearchTab`): with
  the object-card package between them, the search reads the built types of the router, in which
  `PrefixedSearchTab` was no tab at all.

### 137. The card of a place on the globe (the design of upstream PR #192, without its map)

The pointer on a dot showed the name of the place. It now shows the card of the place: its name
at once, and its other names once its record is read (150 ms on the dot, so that passing dots
ask nothing). A place that only GeoNames has is its name.

- **With the map as it is.** Upstream PR #192 gives the map a popover that the pointer can enter,
  and it is not merged (decision 126). The map of today already takes what to show for a place
  (`renderPopoverPlace`), and #192 gives it the same preview card, so this needs no change of
  `packages/map` and comes through the merge of #192 as it is.
- **No link in the card**: the pointer can't reach it until #192. A click on the dot stays the
  filter.

### 138. The shorter of the facets and the results stays in view

Lodewijk, 3 December: the list of facets is often much longer than the results, which then
scrolled away. The two columns still scroll with the page, and each now stays once its end is
reached: a column that fits on the screen stays at the top, a longer one scrolls to its end and
stays there, while the other scrolls on.

- **`position: sticky` with a `top` from a small hook** (`useStaysInView`). CSS alone can keep
  the top of a column in view or its end, not "its end, unless it fits"; that needs the height of
  the column.
- **Black under the last facet** (decision 122) is now a background of that part of the page: the
  column of the facets is no longer as high as the page.
- Not on a phone: there the results scroll in their own part of the screen, and the facets in
  their drawer.

### 139. The globe is the last of the facets (changes decision 119)

Lodewijk, 3 December: the globe is always at the bottom of the facets. Decision 119 put it
after the place facet of a tab, which it sets. It still sets that facet; it is only shown last.

### 140. Code review of the cards and the scrolling (PR #19)

`/code-review` on PR #19, asked by Lodewijk on 3 December: nine findings. Fixed, each with a test
unless it says otherwise:

1. **The links in the card of a facet value did nothing.** The card is drawn elsewhere on the
   page, but for React it is inside the label of the checkbox of its row, and that label takes
   every click for itself. A click in the card now stays in the card. The test only looked at the
   address of the link; it now clicks it (and fails without the fix).
2. **A column that stayed at the top jumped up when it grew past the screen**: open a level of a
   tree with the short list of facets in view next to long results, and the row that was clicked
   went off the screen. And a column longer than the screen kept its end in view all the way, so
   its top was only reached at the top of the page. The place of a column now follows the
   scrolling (this replaces the rule of decision 138): scrolling down shows the rest of a long
   column and keeps its end in view, scrolling up brings its top back, and a column that grows
   stays where it is. The place is set at every scroll event of a long column; on a slow device
   that can lag a frame behind the page. Not seen; to watch.
3. **The globe read the record of every dot that the pointer passed**: the wait of 150 ms
   (decision 137) did not happen, because the card of a place is made anew for every dot and
   started as if it had waited. Each card now waits itself. Not tested: it is about requests
   that are stopped at once.
4. **Whether a path tree has cards followed from how its pill is written.** The facet now says
   so itself (`ofConcepts` on the document types).
5. The test of the card on the globe asked for other names, which not every place has. It asks
   for a name. It still finds a dot by moving the pointer over the middle of the globe after a
   wait, as the other globe tests do (decision 126, point 6).
6. A comment in `Layout.tsx` had come loose from its line; the scrolling tests named decision 136.

Answered, not changed:

- **`renderRelations` in `recordCard.tsx` is a copy of a function in the object-card package**
  (and the manifest package has a third, `renderRelationLinks`). It is four lines that are not
  exported: exporting them from `RelationLink.tsx` adds a function to a file of components
  (a lint warning there) and touches a file that upstream #335 changes. Left for the dev team's
  own tidying of the three.
## Upstream updates, again (3 December 2026)

### 141. Upstream main into main, and main into search-vibe, with conflicts

Upstream `main` had about 40 new commits: the untangled document index as upstream merged it
(#265), the server performance work (#339), the event prefix fix (#338), content search (#334),
the landing page built from the home content (#331), fallback pages with a consolidated router
setup (#279) and the preview card links (#303). They reached `main` through PR #17, and `main`
reached `search-vibe` through a pull request of its own, as decision 55 describes.

Both merges had conflicts this time.

- **Into `main`.** `main` already had an earlier copy of the #265 commits, imported from upstream
  PR #296 with other commit ids. Upstream's versions of the three conflicting files are that
  copy plus the performance work, so they were taken. Git also left `validateFacets` twice in
  `elastic.server.ts`, because upstream moved it in the file; upstream's file was kept.
- **Into `search-vibe`.** In four files:
  - `router/index.ts`: upstream only sorted and wrapped the exports, so `search-vibe`'s exports
    were kept, in upstream's style.
  - `elastic.server.ts`: `search-vibe`'s `SearchQueryOptions` and its async `getSearchQuery`
    were kept.
  - `hierarchyFacetItems.server.ts`: upstream sends the tree as a JSON string (faster than
    seroval, Tanstack's default). `cachePromise` (which forgets a failed request) now caches
    that string, and `treeFacetItemsQueryOptions` reads it with `json()`.
  - `hierarchyFacetItemsQueryOptions.ts`: stays deleted, because `treeFacetItemsQueryOptions`
    replaced it in task 7.
- **Upstream's `calculateHtrOffsets`** now takes the hits of a document all at once.
  `highlightDocument` already called it that way; nothing else in the search calls it.
- **The end-to-end tests:** 246 of 250 passed. The 4 that failed (the scan of a snippet, and
  the two tests from search to viewer) need the offset database, and the drive with
  `globalise.db` had come loose during the run. They failed the same way on `search-vibe` without
  the merge. They should be run again with the drive mounted before this is merged.
- **For later syncs:** the home page now loads the built content, so the end-to-end tests need
  `pnpm content:build` after `pnpm build`. Otherwise the app doesn't start in time. That
  requirement is now in ARCHITECTURE.md.

### 142. The four end-to-end tests pass with the offset database

The 4 tests of decision 136 that need the offset database were run again, now that
`globalise.db` is in `data/` of the repo (the default `GLOBALISE_DB` of the Playwright config).
All 49 tests of `resultList` and `searchToViewer` passed, these 4 included. With the 246 of the
earlier run, all 250 end-to-end tests pass after the merge.

## Task 8: snippets, highlights and the viewer (3 December 2026)

### 143. Live indexes and index definitions: unchanged; no translation field

`/_cat/indices`, `/_cat/aliases` and the mapping of `documents` are as in the snapshot of
2 December: the index has no field for the English translation. The index `3598` has the same
mapping as `documents`, also without one. `reference-data-pipeline/data/paths` on origin/main is
unchanged since decision 128 (`ba22c17`), and the object indexes have no new broader or path
field (the standing check of decision 88).

What did change is outside the index: the records of the documents on the data server now have
the English translation per page for more inventory numbers than the two of 1 December (3025,
for one). See decision 148.

### 144. Upstream pull requests

- **#324 (translation view) and #327 (scrolling to a search hit)** are merged upstream and are in
  `search-vibe` since decision 141. This task builds on both: a snippet of the translation opens
  the translation view of #324, and the tests rely on the scrolling of #327.
- **The viewer already used the parser and the compiler of tasks 2 and 3**: since task 3,
  `getManifestSearchState` reads the query with the field registry and `highlightDocument`
  compiles it with the documents index. Nothing had to change for that.
- **Open, and touching the same files:** #328 (fewer rerenders of the viewer) changes
  `ManifestPage.tsx` and `searchToViewer.e2e.ts`; #340 (a config file for the addresses) changes
  `client.server.ts` and `selectTextRangeMappings.server.ts`; #335, #264, #253 and #161 change
  the viewer. None does what this task does. This task changes two upstream files outside the
  search, each by a few lines: `router/src/params/manifestUrlParams.ts` and
  `app/src/share/useResolveManifestRoute.ts` (decision 148).
- The new code fetches from the data server with the address in `@globalise/common` (`idBase`).
  When #340 is merged, that address should come from its config file.

### 145. 981 documents are in the index in the form of an earlier run

Of the 337,817 documents, 981 have their annotations written as `[Batavia](Place&GLOB2_894)`
instead of `[Batavia](type%3APlace&placeId%3AGLOB2_894)`. Their `identifier` is a uuid, they have
no title and no archive description, and the offset database has no lines for them. They are of
inventory numbers such as 1430A, 1604B, 9014B and 3828.

- **What it does.** The search looks for `type:Place`, which these documents don't have. So
  `place:*` and every other pill does not find them, and `batavia NOT IN place:*` finds all of
  them: their *Batavia* is a place, but not one that the index can tell. Their snippets have no
  scan, and the viewer can't highlight in them.
- **What the app does.** A snippet reads both forms, so the annotations of these documents have
  their colours too. Nothing else: searching both forms would double every query for 0.3% of the
  documents.
- **For the index:** these documents should be indexed again in the current form, or removed.

### 146. The offset database is wrong for a tenth of the documents

The offset database (`globalise.db`) says which part of the text of a document is on which scan,
line by line. Two problems in it can't be solved in the app:

- **Per scan instead of per document.** For the documents of inventory numbers 1597 to 2038 (the
  years 1697 to 1726, roughly) the offsets start at 0 on every scan, where they should count on
  through the document. In a sample of 2,983 documents of more than one scan, 289 had this
  (9.7%): all 203 of inventory numbers 1700 to 1999, 47 of the 59 of 1600 to 1699, and 35 of the
  75 of 2000 to 2099. For these documents the scan of a snippet is wrong after the first scan,
  and the viewer highlights other words, or none. Adding up the scans to make document offsets
  gives the right places for some of these documents and not for others, so the app leaves them
  as they are.
- **A character off.** On some scans the highlight is the word but for its first or last
  letter (inventory 2419, scan 1210: *timmerma* of *timmerman*). The text of the index is the
  text of the document there, so the place of the line in the scan is off.

Both are for the pipeline. Upstream said on 3 December that a better offset database is being
made (glob-portal-infomodel#93 and #117). The end-to-end tests of this task take a document
outside those inventory numbers, and accept a highlight that is the word but for a letter.

### 147. The viewer highlights the right words: the repeats of the index are skipped

Clicking a snippet often opened the viewer with other words highlighted: a few characters further
on, or a few hundred in a long document (decision 39 noted "a letter short").

- **The cause.** Where two annotations of a text overlap, the index has the text that they share
  twice: `'s CompComp„ss` where the document has `'s Comp„s`. A table can also have cells in the
  index that the document lacks. The search counts the place of a hit in the text of the index;
  the offset database counts in the text of the document. After every repeat the two are further
  apart. Upstream names this cause in glob-portal-infomodel#117 (3 December), to be solved in the
  index (#89, #157).
- **Solved in the app until then**, as Lodewijk prefers. The data server has the text of every
  inventory number without repeats (`inventory:<number>.txt`). `repeatedText.ts` reads the text
  of the index next to it and skips what the index has too much; `skipRepeats` then gives the
  place in the document of a place in the index. `highlightDocument` (the viewer) and
  `documentSnippets` (the scan of a snippet) both use it.
- **It checks itself with the offset database.** The lines of the database end between the words
  of the text that it counts in (`fitLines`). A text of the index that fits needs no correction,
  and the inventory number is not fetched. A correction is used only when it makes the lines fit:
  better than before, and for 90% of them or more. Otherwise the places stay as the index has
  them.
- **Measured** on 150 random documents of three scans or more: 76 fitted as they were, 59 were
  corrected (58 to a fit of all lines, one to 99.5%), and 15 could not be: all 15 are of the
  inventory numbers of decision 146. So outside those, every document of the sample is right now,
  where 44% was not. It takes 170 ms per document at most, with the fetch of the text of its
  inventory number (1.4 MB for a large one, kept for an hour, twelve at a time); reading a text
  of a megabyte takes 60 ms.
- **Limits.** A document that starts with a repeat in its first 30 characters is not found in
  the text of its inventory number, and is not corrected. A hit that is itself in a repeat is
  highlighted from where the text goes on. When the data server does not answer within five
  seconds, the places are those of the index, and the server logs it.
- **When the index is fixed**, `fitLines` says that every text fits, and nothing is fetched. The
  code can then go: `repeatedText.ts`, `textOffsets.server.ts` and their two calls.

### 148. Translations: what is built, and what waits for the index

The index has no translation field (decision 143), so `translation:( … )` still says
"Translations are not searchable yet" (decision 38). Searching 337,817 translations needs an
index: this is not something the app can stand in for. What the task asks is built so that it
works when the field is there:

- **The viewer opens with the translation from a link.** A new url parameter of the viewer,
  `view=translation`, opens the translation view of upstream #324 next to the scan. The viewer
  takes it from the url as it does a search hit, and the address stays that of the scan. This
  works now, and is tested on a scan with a translation (inventory 3025, scan 269).
- **Snippets of the translation.** When the registry says that the field is there
  (`available: true`), the index is asked to mark the translation field too. It marks each text
  with the part of the query that searches it, as #122 says (section 1.6). The snippets of the
  translation come first; then every snippet of that document says which text it is from:
  "English translation · scan 12", "Original · scan 3". A snippet of the translation opens the
  viewer on its scan with `view=translation`.
- **The scan of a translation snippet comes from the record of the document** on the data
  server, which has the translation per page: the page whose translation has the text of the
  snippet. That is the record the viewer shows the translation from (`findTranslation` of
  `@globalise/metadata`). The search reads it with the helpers of `@globalise/common` instead of
  importing that package: its entry loads the components of the viewer, which a server function
  should not.
- **Tried against the live index** with the title of a document standing in for its translation
  (not committed): the snippets of both texts were listed, labelled and marked as described.
- **Assumptions**, to check when the field appears: it is one text field of a document, with the
  translations of its pages after each other (decision 38). A snippet that runs from one page
  into the next then has no scan, and opens the document with the translation. If the
  translations come per scan as nested documents, the index can give the scan itself, and
  `locateTranslationSnippets` can go.
- **Differences with #122.** Its example shows one snippet of each text. The list shows the first
  three snippets, those of the translation first, so a document with three or more translation
  snippets shows its original ones after "Show more". And the viewer does not highlight in the
  translation: the translation view of #324 shows a text without marks.
- **To switch on:** set the name of the field and `available: true` in the registry
  (`fields/fieldRegistry.ts`), and switch on the live tests of task 3.

### 149. A snippet shows the annotations in the colours of the viewer

- **Colours.** A person, a place, an organisation, a date and a quantity have the colour of
  their family in the design, as in the viewer. On the dark page that colour is a tint behind
  the text (`--annotation-family-surface`), where the viewer fills it on its light page; an
  event is underlined, as in the viewer. The pointer on an annotation says what it is ("Place").
- **Ships, documents and goods have one neutral colour.** The index has one annotation type for
  all three (`HumanMadeObject`), where the viewer tells them apart by the NER class of its own
  annotations. A snippet gives them the colour that the viewer gives an entity without a family.
  The types and their colours are one list in `fields/annotationTypes.ts`.
- **A hit that is one word of a longer annotation has no colour.** The index writes a hit in
  place of the annotation it is in: of *Hendrick Swaardecroon*, a person, a search for
  `person:hendrick` marks *Hendrick* without saying that it is a person.
- **The browser gets a snippet as a text and its marks** (`toSnippet`), not as the index writes
  it. The index writes what it searched for in every hit, and for a concept with many concepts
  below it that is thousands of characters per hit.

### 150. The scan of a snippet is found as the viewer finds it (changes decision 93)

Decision 93 took the scan of the line that the first hit of a snippet starts in. The viewer takes
the first line that the hit overlaps. Where the offset database is a character off (decision
146), the two could differ by a scan: the snippet said 2383 and the viewer opened 2384. The scan
of a snippet is now found with the function of the viewer (`calculateHtrOffsets`), with the same
correction (decision 147), so the two agree. A snippet whose hit the viewer can't place has no
scan.

### 151. The viewer with a search that it can't show

The viewer was safe already: a search that fails on the server, an error in the query, a
`translation:` part and a snippet that is not in the document all open the document, with the
message "Search result could not be located" and no error page. The url of the search can also
carry the tab, the page, the order and the facets of other tabs to the viewer; it reads the
query and the facets of the documents from them. This is now tested, and nothing was changed.

### 152. Known, and left

- **A snippet whose text is in a document twice** opens the first of the two in the viewer: the
  link has the text of the snippet, not its place. A place in the link would need a change in
  the route of the viewer and its share links, in code that upstream is changing (#328).
- **The viewer searches every spelling variant** (decision 36), so it can highlight more hits
  than the search page marked.
- **`searchToViewer` still knows the hit by its first three letters.** The new tests in
  `snippets.e2e.ts` check the whole word.

### 153. No colours for the annotations in a snippet; the hits in yellow (replaces decision 149)

Lodewijk on 3 December, when he saw the snippets of decision 149: he was not sure about the
colours and asked whether they have a special value for some queries; if not, they should go.
And bold alone is not enough for the search terms.

- **The value was small and uneven.** Only with `place:*`, `event:Payment` or `NOT IN` did a
  colour say something about a hit: that the marked word is, or is not, a place or an event. A
  marked word inside a longer name had no colour, and ships, documents and goods had one
  neutral colour (decision 149). Against that, every snippet was full of tints that have nothing
  to do with the search.
- **So the colours are gone.** A snippet is its text with the hits marked, and the browser gets
  only the places of the hits. This is not what the task says ("annotations in snippets keep
  their colours"); Lodewijk decides.
- **The hits are marked in the yellow of a search hit in the viewer** (`--search-hit`, with
  dark text), so a hit looks the same in the list and in the viewer.
- **How the colours were built**, to bring them back: commit `6863f787` of this branch has it
  whole. `toSnippet` gave every mark its annotation types; `describeAnnotations` in
  `fields/annotationTypes.ts` gave a type the presentation family of the design that the viewer
  uses for it; `SnippetText.tsx` set that as `data-presentation-family`, on which the design
  package defines the tint and the underline.

### 154. A character off was the index, not the offset database (corrects decision 146)

Decision 146 said that the offset database places some lines a character off (*timmerma* of
*timmerman*). It does not. The index gives the text of a document with its hits marked without
the white space that the text starts with, and a document that starts with a header starts with
the end of a line. The viewer counted its hits in that shorter text, so in such a document
every highlight was a character early. The scan of a snippet was counted in the text itself,
which is how the two came to differ (decision 150).

`findHitsInText` now counts the hits of the viewer from the start of the text as the index has
it; the request of the viewer asks for that text too. The 25 end-to-end tests from a snippet to
the viewer now expect the whole marked word, without the allowance for a letter. The first point
of decision 146, the offsets per scan of inventory numbers 1597 to 2038, stands.

### 155. Code review of task 8

`/code-review` on the branch found nine things. Fixed:

1. **A hit on the second of two annotations that overlap was cut short, or empty**: its text
   starts in the repeat. Such a hit now starts in the text that the repeat is a copy of, so
   *Comp„s* of `'s CompComp„s` is highlighted whole. A hit in text that the document does not
   have at all (a cell of a table) is left out, where it was counted without being shown. This
   replaces the limit of decision 147 about a hit in a repeat.
2. **After one link with `view=translation` the viewer stayed in the translation**, also for a
   snippet of the text, whose hit was then not shown: the viewer remembers the text it showed
   last. A link to a search hit now leaves the translation view.
3. **With a data server that does not answer, every snippet waited five seconds**, again and
   again. After a failure the data server is not asked for a minute. An inventory number
   without a text on the data server is no failure.
4. **Two translation snippets with the same text on two pages both got the first page.** Each
   is now looked for after the one before, on the page and then on the next pages.
5. **On a phone, a link with `view=translation` could open the scan**: the link now opens the
   text there too, as the menu of the viewer does.
6. **A document without snippets of its text still fetched the text of its inventory number**,
   and the record of a document was fetched for every request. The first is skipped; the
   translations of the pages of a document are kept for ten minutes.
7. **The page of a scan was rebuilt from its number** ("647" to "0647"), which only holds for
   pages of four digits. A snippet now has the page as the data has it, and the number is made
   from it for the label.
8. **The test helper opened the last snippet when none was usable.** It now says so.
9. **The record of a document was fetched with code of its own** where `fetchJson` of
   `@globalise/common` does that. It uses `fetchJson` now.

### 156. An older test of the facets failed on `search-vibe` itself

The complete end-to-end run had one failure outside this task: `searchUrl`, "writes a selected
facet value to the url". It fails on `search-vibe` without this branch too, since the columns of
the page stay in view (decision 138): the test ticked the hidden checkbox of a value, which the
page no longer scrolls to. It now ticks as a user does, with the helper that the tests of the
facets use (`tick`). Nothing in the search was wrong.

### 157. The inventory numbers with offsets per scan, counted per inventory number (refines decision 146)

Decision 146 gave 1597 to 2038 from a sample. For the issue to the dev team the offset database
was read per inventory number (up to 40 documents of more than one scan each):

- **1655 to 2028:** every document checked has its offsets per scan.
- **1584 to 1654 and 2029 to 2041:** some documents have, others not, within one inventory number.
- **Before 1584 and from 2042:** none. Nor in any of the 6,341 other inventory numbers that have
  such documents (up to 12 checked each). Inventory numbers with a letter (1430A) were not checked.

The manual and the end-to-end tests now name 1584 to 2041.

## After task 8: the index findings counted again, and tried on globalise.nl (3 December 2026)

### 158. The documents of an earlier run are 1,073, not 981 (corrects decision 145)

Decision 145 counted the documents that have a place written in the earlier form. Counted by
what they all share, an `identifier` that is a uuid instead of the name of the document, there
are 1,073:

- 1,056 have annotations in the earlier form (`[Batavia](Place&GLOB2_894)`); 981 of those have a
  place, which is what decision 145 counted. 17 have no annotations at all.
- All 1,073 have an empty `archiveDescription` and an empty title; 1,049 have no settlement.
- They are of 35 inventory numbers: 31 with a letter (1457C, 11008B, 4084B, …) and 3827, 3828,
  3829 and 9606. The inventory numbers with a letter are mixed: of their 1,794 documents, 828 are
  in the current form. In 3828 all 31 documents are of the earlier run.
- About one in five has lines in the offset database (82 of a sample of 400). Some have a
  record on the data server (`document:NL-HaNA_1.04.02_3828_0019-0020`), others not
  (`…_1604B_0009-0067`).

### 159. The same problems are on globalise.nl

The same viewer links were opened on https://globalise.nl and on `search-vibe` after task 8,
one document per problem:

| Problem | Document | globalise.nl | search-vibe |
| --- | --- | --- | --- |
| The index repeats text (decision 147) | 3025, scan 289, *aangereekent* | highlights "t werden. En" | highlights *aangereekent* |
| The marked text loses its first white space (decision 154) | 2419, scan 1210, *timmerman* | highlights " timmerma" | highlights *timmerman* |
| Offsets per scan (decisions 146, 157) | 1968 and 1826 | hit not located, or other words highlighted | the same |
| Documents of an earlier run (decision 158) | 3828 and 1604B | no title in the results, hit not located | the same |
| None | 7534, scan 875, *Batavia* | highlights *Batavia* | highlights *Batavia* |

So the two that the app corrects are wrong on the live site and right here; the two that need
new data are the same in both, as both use the same index and offset database.

Two issues for the dev team are drafted, one for the offsets per scan and one for the documents
of an earlier run. Lodewijk posts them.

## Task 9: the + menu, query builder and search help (3 December 2026)

### 160. Live indexes and index definitions: unchanged

`/_cat/indices`, `/_cat/aliases` and the mapping of `documents` are as in the snapshot of
2 December: no new index, no translation field. `reference-data-pipeline/data/paths` on
origin/main is unchanged since decision 128 (last commit to it `6d563a6`), and the object
indexes have no new broader or path field (the standing check of decision 88). The main branch
of upstream is the main branch of this fork (decision 141): nothing to merge first.

### 161. Upstream pull requests: the menu builds on #281 and #282

Two open pull requests of Jona are about the same thing, glob-portal-infomodel#143:

- **#281** adds a button with an info icon to the bar, which opens a panel "Search query help"
  above the results: three topics (where, what and how to search) with example queries.
- **#282**, on top of it, makes an example a button that writes it in the bar (`insertQuery` of
  the editor), and adds "blank" fields such as `title:`.

Both are written for the query language before task 2 (`near(schip, batavia, 5)`,
`type:person`, `humanmadeobject:`), and their examples are a list in the component. #122 says
of the + menu that it "could replace or absorb the ⓘ query help from #143". So the menu takes
their place, and takes from them what fits:

- `IconInfo` of #281, added to `@globalise/design` as the same file, so that a later merge of
  #281 has nothing to solve there.
- From #282: the editor of the bar is a ref that `Layout.tsx` holds and gives to the bar and to
  what writes in it; a text that is written is one step of undo (`isolateHistory`); and a text
  goes after the word that the cursor is in, not in the middle of it.
- The button in the bar with `aria-expanded` and `aria-controls`, as #281 has it for its panel.

What is different: `insertQuery(text, cursorOffset)` of #282 writes a text at the cursor. The
menu also has to work on a selection (decision 164), so the editor has `edit(edit)` instead,
which covers what `insertQuery` does. When #281 and #282 are merged upstream, their panel and
`insertQuery` can go: this menu has their examples, in today's syntax.

Of the other open pull requests, #289 (query expansion) changes `Layout.tsx`, and #340 (a
config file for the addresses) the client of the search server. Neither is about the bar.

### 162. The menu is that of the third prototype, under the bar

The task names the rows of the third version of the prototype (`proposal3`): Match, Combine,
Documents, Mentions, and `translation:( … )`. So the menu is that version, which Lodewijk made
after the sketch of #122, section 2.2:

- **A panel under the bar**, as wide as the bar, that pushes the results down. It is no popover:
  it stays open while a query is put together, and it never covers the bar or the filters.
- **Rows of items.** An item shows how it is written: `person:`, `"exact phrase"`. The
  operators have the names of the task: "within N words", "not as a …".
- **One line under the items** says what the item under the pointer, or with the focus, does,
  with an example. The pointer has to be on an item for 120 ms, so that the line does not change
  while the pointer crosses other items on its way to the example.
- **A line at the top** says in three sentences how the search works (words, fields, picked
  suggestions), that an operator works on a selection, and has the link to the search guide.

Different from the prototype:

- **The example is searched with a click** (the task: "an example that can be run with one
  click"). In the prototype it is added to the query. It takes the place of the query in the
  bar; the back button returns to the query before, and so does undo in the bar.
- **A field has its name of the registry**: `profession:` and `identity:`, where the prototype
  shows `occupation:` and `ethnicity:`. Those are other names of the same fields and still work
  when typed. The suggestions and the messages write the name of the registry too, and one name
  per field is less to explain; the line under the items says what the field is.
- **`polity:` and `voyage:` are in the menu**, because they are fields of the registry
  (decision 163). The prototype has no polities; "polities & rulers" is in the task.
- **A tap on a touch screen writes the item at once**, and the line under the items is about it.
  The prototype explains at the first tap and writes at the second. One rule for every pointer
  is simpler, and undo takes an item back.
- **No "more" link per item**: there is no guide with a section per item yet (decision 168).

**Where it is on the page.** The problems of the query are under the menu, not between the bar
and the menu: a problem comes and goes while a query is built (`place:` without a value is one),
and the items would move up and down with it. The bar still underlines the problem. The list of
suggestions opens over the top of the menu, as in the prototype; it closes with a pick or
Escape. On a phone the menu is at most half the screen high and scrolls inside.

### 163. The menu is made from the field registry

`queryBuilder/menu.ts` makes the rows. Match and Combine are a list in that file: they are the
syntax of the parser, not fields. The other rows are the fields of the registry by their kind:
`metadata` and `year` under Documents; `object`, `property`, `category` and `concept` under
Mentions; `translation` in a row of its own. Every kind is in a row, and a test checks that
every field of the registry is in the menu.

- **Every field has an `explanation` and may have an `example`** in the registry. The
  explanation is required by the type, so a new field can't be added without one, and is in the
  menu with it.
- **`earlier: true`** marks the three fields of the earlier query language (`type:`,
  `placeId:`, `personId:`). They are not in the menu: they are there for old links.
- **The order of the menu is the order of the registry.** The task asks for "persons and their
  properties", so the four properties of persons moved to right after `person` in the
  registry. Nothing that was there before depends on that order.
- **Every example is a query that can be searched**, checked without the index
  (`menu.spec.ts`) and on the live index: each finds documents (`documentsQuery.live.spec.ts`,
  3 December).

### 164. What an item writes in the bar

`packages/searchfield/src/queryEdits.ts` turns an item into a change of the text: a pure
function of the edit, the text and the selection, so that every rule below has a unit test.
The editor applies it as one step of undo, puts the cursor where the value goes, and asks for
the suggestions of what is at the cursor then.

| Item | Nothing selected | With a selection |
| --- | --- | --- |
| A field, `place:` | `place:` at the cursor | `place:` before it: the selection is the value |
| `"exact phrase"`, `( )` | Both sides, the cursor between them | Around the selection |
| within N words | `( )~5`, the cursor between the brackets | `( … )~5` around it, the 5 selected |
| `NOT` | `NOT ` | `NOT ` before it; brackets around more than one term |
| `AND`, `OR` | The operator, for the term that follows | Between the terms of the selection; after a single term |
| not as a … | `NOT IN `, then the suggestions of decision 165 | The same, after the selection |
| `*`, `?`, `~1` | Right at the cursor, no space | Right after the selection |
| `translation:( … )` | The cursor between the brackets | Around the selection |

Choices that the task leaves open:

- **At the cursor is after the word that the cursor is in** (as #282 does): a field in the
  middle of *pe|per* would split the word. Between brackets the cursor decides, also in
  brackets within brackets.
- **A space is added where the new text would run into the text next to it**, not after an
  opening bracket or the colon of a field.
- **A field that is about the whole document is written after the `( … )~N` that the cursor is
  in.** After the menu has built `(place:Batavia event:Payment )~5`, the cursor is still
  between the brackets, and `year:` there is an error ("is not marked in the text"). The task
  asks that a query built by clicking is valid, so `year:`, `title:` and the other fields of the
  documents, and the translation, go after the outermost such bracket. Fields of the text stay
  where the cursor is.
- **OR and AND join the terms that follow each other in the selection**: *paard ezel* becomes
  `paard OR ezel`. Terms that already have an operator between them stay together. No brackets
  are added: OR binds tighter than the space between terms, so `paard OR ezel zadel` already
  reads as `(paard OR ezel) zadel`.
- **A selected text becomes the value of a field**, so the suggestions open for it: select
  *batavia*, choose `place:`, pick the place.
- **A selection of spaces only is a cursor**, and spaces at the ends of a selection stay
  outside what is wrapped.

A pick from the suggestions that ends in a space now takes the place of a space that follows
it, so that a pick in the middle of a query leaves one space instead of two.

### 165. After `NOT IN`, the bar suggests what the text can be tagged as

"not as a …" writes `NOT IN `, and a field has to follow. Instead of a second menu, the
suggestions list the fields: Person, Place, Ship, Organisation, Voyage, Event. A pick writes
the name (`batavia NOT IN place`). This also works when `NOT IN` is typed.

- **Which fields**: one per kind of annotation of the text (`getAnnotationFields`): the fields
  that the documents search by an annotation type, the first of each type, and the events.
  `role:` is found in the annotations of persons, as `person:` is, so it is not listed apart;
  `polity:` and the concepts have no annotation of their own.
- **The first line is the query as typed** ("Pick what the text is not tagged as"), as for the
  value of a field (decision 66): Enter never writes something that was not chosen.
- `packages/searchfield/src/typing.ts` reads this as a third kind of typing, `container`,
  which the parser's name for the field after `NOT IN` is.

### 166. A search closes the menu

Enter, the search button and an example close the menu, as in the prototype: the results are
what the user asked for, and the menu is one click away. While a query is built the menu stays
open: after an item, after a pick, after Escape in the list of suggestions.

### 167. The keyboard

- **The + is the first thing in the bar.** Enter or Space on it opens the menu; opened with
  the keyboard, the first item has the focus. Opened with the pointer, the focus stays where a
  click puts it, and the next click on an item goes to the bar.
- **The items are one toolbar** (`Toolbar` of `react-aria-components`): one stop for Tab, ← and
  → through all items, and the item that had the focus gets it back. ↑ and ↓ go to the line
  above and below, to the item that starts nearest (`queryBuilder/lines.ts`): the toolbar has
  no keys for that, and the rows wrap, so the line of an item is read from the page.
- **Enter writes the item**, and the focus goes to the bar, where the value is typed and the
  suggestions open. Tab from the bar comes back to the menu, past the buttons of the bar.
- **Escape closes the menu before it clears the bar.** In the bar Escape clears the query
  (decision 53). With the menu open that would throw away a query that was just built, so the
  order is: the list of suggestions, the menu, and then the query. The editor asks the page
  with `onEscape`. Escape in the menu closes it and gives the focus to the bar.
- The example and the link to the guide are after the toolbar, for Tab.

### 168. The search guide is the content page "Searching"; it has no syntax yet

The task gives two options for the ⓘ link: `MANUAL.md` as a page, or the content page of
glob-portal-infomodel#124. That page exists: `pages/learn-get-started/searching-browsing/searching.md`
of the content repository, at `/content/searching`. The link goes there, in a new tab, so that
the query in the bar is not lost. It is in the first line of the menu.

**Gap:** that page has a section on spelling variants, and a TODO where the search syntax
should be. Until it is written, the guide does not explain the syntax; the menu does, per item.
`MANUAL.md` has the text for it ("Query language", "The + menu"), and task 12 makes it complete
as input for #124. Rendering `MANUAL.md` in the app was the other option: it needs a route and a
page in shared code, for a text that also describes urls and tests, and that the content page
will replace.

**Question for Lodewijk:** shall I draft the syntax section for the content page, as a pull
request to `globalise-portal-content`, from `MANUAL.md`?

### 169. The translation is in the menu, and can't be chosen yet

The task lists `translation:( … )` in the menu, and the index has no translations (decision
160). An item that writes a query with an error is no help, and leaving it out hides what is
coming. So the item is shown greyed, the line under the items says "Translations are not
searchable yet.", and choosing it does nothing. It has the focus like the other items, so that
the keyboard can read why. It works as soon as the registry says that the field is there
(`available`, decision 38).

### 170. Known, and left

- **A year is typed.** `year:` has no suggestions, so the test that builds
  `(place:Batavia event:Payment)~5 year:1680-1690` clicks the items, picks Batavia and Payment
  from the suggestions, and types `1680-1690`.
- **The place in that query is a pill**, with the label *Jakarta*: Batavia is a name of that
  record (decision 61). It is what #122 writes as `place:Batavia`, "a specific object".
- **The first line of the suggestions searches** (decision 66). Inside brackets that are not
  finished, a click on it shows the problem of the query instead of results. Typing on, or a
  pick, is the way to go on.
- **`ship:` in the menu is every object that people made**, as everywhere (decision 30).
- **On a touch screen the line under the items is about the last item that was tapped**, and
  that item is written at the same time (decision 162).

### 171. Code review of task 9

`/code-review` on the branch found eight things. Fixed:

1. **The example could not be reached with Tab.** The toolbar of `react-aria-components` moves
   the focus to its last item before Tab leaves it, and the line under the items followed that
   focus to `translation:( … )`, which has no example. The items are now a toolbar of their
   own: one stop for Tab (the item that had the focus last), and ← → ↑ ↓ in
   `QueryBuilder.tsx`. This replaces the toolbar of decision 167; the keys are the same.
2. **An item after a field without a value was glued to it**: `place:` and then `person:` gave
   `place:person:`. An item that is chosen while a field waits for its value now takes the
   place of that field: another field instead of it, or an operator after all. Quotes, brackets
   and `*` are still written after the colon: they are a value.
3. **"not as a …" with no term before it wrote a `NOT IN` that the parser reads as `NOT` and the
   word *IN*.** There the cursor now stays before `NOT IN`, for the term. The list of kinds
   (decision 165) is only shown where the parser reads `NOT IN` as the operator: after a term.
   It also takes more than one space between `NOT` and `IN`, as the parser does.
4. **A field made only the first word of a selection its value**: `archive:kamer zeeland`.
   Words now get quotes (`archive:"kamer zeeland"`, with the cursor before the closing quote,
   so the suggestions are for all of it), and anything else brackets (`place:(ternate OR
   ambon)`). This adds to decision 164.
5. **Every item opened the list of suggestions**, also after `OR` between two words, where the
   list was for the last word and took Escape and Tab. The list now opens where something is
   to be picked: after a field, and after `NOT IN`.
6. **An example that was the query searched last did not come back in the bar** when the bar
   had other text. The example is now written in the bar and searched by the bar
   (`searchFor`), as a typed query is; `Layout.tsx` no longer searches itself.

Answered, not changed:

7. **A field written before a word takes that word as its value when no value is typed**:
   with the cursor before *zadel*, `title:` gives `peper title: zadel`, which the parser reads
   as `title:zadel`, because a space after the colon is skipped. Typing the value makes it
   right (`title:missive zadel`). A message for a space after a colon would also show for
   everyone who types `title: missive` and means it, so the parser is left as it is.
8. **`*`, `?` and `~1` are written after the last word of a selection of more words.** They are
   part of a word, and are written where the cursor or the selection ends; the manual says so.

The complete end-to-end run before the review had one failure and one retry outside this task,
both passing on their own (twice each): the card of a facet value that is clicked while it
loads, and the viewer that does not always scroll to its hit (decision 10). The complete run
after the fixes passed: 334 tests, 26 of them of the menu.

## After Lodewijk's review of task 9 (4 December 2026)

Lodewijk tried the branch of task 9 and asked for: no spelling variants for a phrase in quotes,
a look at the snippets without a scan, a menu that looks like the portal and is compact, the
search guide as a pull request to the content repository, and, with the feedback of a colleague
on the menu of the prototype, a menu per thing with a second level. All of it is on the branch
of task 9 (pull request 22), in commits of their own: the pull request was still open, and the
decisions of this round follow those of task 9 in this file.

Upstream, checked on 4 December: main is the main of this fork. Open pull requests that touch
the search are #340 (a config file for the addresses; it changes `selectTextRangeMappings.server.ts`
and the files of the query expansion, which this round does not change but for a comment) and the
dependency update #333. #281 and #282 are as in decision 161.

### 172. A phrase in quotes is searched as written (replaces a part of decision 29)

Decision 29 gave "plain words and phrases" their spelling variants. For a phrase the word
embeddings of kweepeer have nothing to go by: `"wilde paarden"` came back with *spanpaarden*,
*rypaarden* and *koets-paarden*, words that share letters with the phrase. And who puts quotes
around words asks for those words.

- A phrase in quotes is not sent to kweepeer, not in the line above the results, and not
  compiled with variants, in the documents and on the tabs with records.
- That holds for one word in quotes too: `"paard"` is *paard* without its variants, also when
  `paard` is elsewhere in the query with them. It is the way to switch the variants off for one
  word in the query itself.
- A query of phrases only has no line about variants, as a query of pills only.
- The viewer follows: it compiles the query in the same way.

### 173. Snippets without a scan: two causes, both handled in the app (refines decisions 146, 147 and 157)

Lodewijk saw a document with two snippets of the same text and no scan before either
(NL-HaNA_1.04.02_2035_0275-0276). Two things in the data, neither of them rare:

- **The offset database counts per scan** for inventory numbers 1584 to 2041 (decision 157).
  Decision 146 left these documents as they were, because adding up the scans was right for some
  and not for others. The others turned out to be the documents with repeats in their text
  (below, and decision 147), not a different way of counting. `countThroughDocument`
  (`scanOffsets.ts`) now places each scan after the one before, with one character in between,
  as the database has it where it does count on. It also handles the documents where the database
  counts on for a few scans and then stops (inventory 1650). In a sample of 152 such documents
  the lines fit the text of 145 afterwards, against 4 before; 232 documents of other inventory
  numbers were given back as they are.
- **The index has the last part of a document twice.** In a sample of 600 documents, more than
  3 in 10 end with a copy of their last part (a median of 290 characters), some with the last
  words of the document after the copy. The offset database has no lines for the copy, so a hit
  in it had no scan. `findCopyAtEnd` (`repeatedText.ts`) finds the copy in the text itself: the
  longest text at the end, or up to 100 characters before it, that is also right before it, and
  that the database has no lines for. It is taken off before the text of the inventory number is
  read for other repeats, which failed on such an end. That text is now also read when the lines
  fit but the text goes on after the last of them. In two samples of 300 documents, 597 now end
  where their lines end, against 136 before.
- **The same place is shown once.** A hit in a copy is the place of the text that it repeats.
  A snippet whose first hit is the same place in the document as that of a snippet before it is
  left out and not counted, and the viewer counts such a hit once. To count, the snippets of a
  document are now all placed, not only the ones that are shown.

What is left: about 1 in 20 documents of those inventory numbers (their text has repeats that
are not found), the letter that a highlight can be off (decision 146), and the documents of an
earlier run (decision 158). The end-to-end tests still take a document outside those inventory
numbers for the viewer, and have one test with the document of the screenshot.

**For the index** (adds to decision 159): the last part of a document is indexed twice in about
a third of the documents. This is not the overlap of annotations of #89 and #157: the copy is a
whole paragraph.

### 174. The menu looks like the search page, and is compact (replaces the look of decision 162)

Decision 162 took the look of the prototype: rows with labels in small capitals, items with a
coloured edge. Lodewijk asked for the look of the rest of the search page and, selectively, of
the query guide of upstream #281, and then for a lower menu: it is above the results.

- **From the search page:** the serif headings of the filters, the grey of its panels and
  snippets, the icon and colour of a thing as its tab and its pills have them, white for what
  is open (a selected tab, the + while the menu is open), the focus ring of the other controls.
- **From #281:** a panel with a heading and a link to the guide, a heading per group, and the
  items as code in a grey box. Not taken: the groups that fold, a row per example, and its
  texts; the menu is a builder, and shows everything at once.
- **Compact:** a group is one line with its heading before it; what the group is for is the
  tooltip of the heading; the line about an item is two lines high. The menu is about 310 px
  high next to the filters on a laptop (the first version of today was 510).
- What it does is unchanged from decisions 162 to 167 and 171, but for what follows.

### 175. The mentions are listed per thing, with a second level (replaces the rows of decisions 162 and 163)

A colleague of Lodewijk commented on the menu of the prototype, which the menu of task 9
followed: the clustering per thing was gone, the ways of searching a mention were implicit, the
values to choose from should be in the menu itself, annotation categories were missing, and
Documents should say that it is metadata. Lodewijk: do what can be done now, per thing, in two
levels. This is also how #122 draws the menu in section 2.2.

- **Groups:** Keywords (was Match), Combine, Mentions, Document metadata (was Documents),
  Translation. The task names the rows Match, Combine, Documents and Mentions; the names
  changed with this feedback. "Keywords", and Combine in second place, are Lodewijk's.
- **Mentions are things:** Person, Place, Ship, Organisation, Event, Concept. A click writes the
  field of the thing, as before, and opens its second level under the groups.
- **The second level** has the fields that belong to the thing (`partOf` in the registry):
  `profession:`, `status:`, `identity:` and `role:` with Person, `origin:` and `polity:` with
  Place, `voyage:` with Ship. A polity is listed with the places because in the documents it is
  searched by the places that are named after it (decision 30); it is still a thing of its own
  on its tab. A field of the second level takes the place of the field that the thing wrote.
- **It opens on a click, not under the pointer**, and it is under the groups: the groups do not
  move, and the results under the menu only move when something is clicked.
- **A field that is added to the registry** is a thing, or with `partOf` a field of a thing
  (the criterion of the task; `menu.spec.ts`).

### 176. The ways of searching are named

The four ways were there, and only the manual said so. Now the menu does:

- The second level of a mention has a line "Search for", with each way in words and as it is
  written: **A known person** `person:` (a suggestion that is picked: the record), **Any
  person** `person:*` (the category), **A word in person mentions** `person:*…*` (a word in the
  tags, with the cursor between the stars). The fourth way, a word in all of the text, is the
  group Keywords, and the line under the groups says so when the menu opens.
- For that, two edits were added to `queryEdits.ts`: a whole term (`person:*`), and a field with
  wildcards for its value.
- A field has the ways that it can be searched in: `polity:` has none (polities are not tagged),
  an occupation has no "any" (that is any person), an event has "Any event" and its tree.

### 177. The values of a field are a tree in the menu (to try out)

The colleague asked for the values in the menu itself, as a tree that unfolds, above all for the
events. Lodewijk: build it, to try; it may be taken out again.

- **Which fields:** those whose suggestions are a hierarchy: `event:`, `profession:`,
  `status:`, `identity:`, `concept:`, `doctype:`.
- **How:** a line per level under the groups. A value with a › opens the values below it in
  the next line, "All of …" picks the group. The lines are the suggestions of the field, fetched
  per level (`ValueTree.tsx`): no second source for the hierarchy.
- **The bar does not list suggestions for such a field when the menu writes it**
  (`picksElsewhere`): the list would be on top of the tree, with the same values. Typing after
  the field opens it as before. This changes "opens the autocomplete" of the task for these
  fields: the tree is where the hierarchy is.
- **Known:** the four event types without a category are not in the tree, as they are not at
  the top of the suggestions. The top of the concepts is at most ten values, as in the
  suggestions.
- **To take it out:** remove `hasTree` and `picksElsewhere` from `toFieldItem` in `menu.ts`, and
  `ValueTree.tsx`.

### 178. `origin:` for what is named after a place; what else was asked for

The colleague missed annotation categories: units, documents, dates, location derivatives,
ship types and commodities. What the index has (4 December):

- **Location derivatives are there:** the annotation type `PersistentItem`, in 263,570
  documents, each with the id of a place: *Javaan*, *Chineesen*, *boeginees*, *bengaals* (cloth),
  *Java's*. Added as the field `origin:` (Lodewijk: the name is fine for now, and may change):
  a word in such a mention, any of them, or all of those of a place that is picked. A picked
  place is looked for inside this type (`idInType`), because the mention of the place itself has
  the same id. `place:` finds both, as before.
- **Is it a person?** The index does not say what the word is about: a people, cloth, a ship.
  So `origin:` is with Place, the thing that it is linked to, and not a property of persons.
- **Left out by Lodewijk:** quantities (`Dimension`, in 293,683 documents, which also holds the
  goods in lists) and the dates mentioned in the text (`TimeSpan`). The date of a document is
  `year:`.
- **For the new index:** documents, ship types and commodities as mentions. The index has one
  type for everything that people made (decision 30), and a commodity is only a concept of the
  conversions (decision 127).
- **`year:` as a range** was asked for and is there: `year:1680-1690`, which is its example.

### 179. `"loose phrase"~1` is in the menu

Lodewijk found `"wilde paarden"~1` by trying: the words of a phrase with something between
them. It is the slop of a phrase in Lucene, and was in the query language since task 2. It is
now an item of Keywords, with the number selected around a selection, and in the guide.
`"wilde paarden"` finds 31 documents, with `~1` 37, with `~2` (also the other order) 56.

### 180. The search guide is a pull request to the content repository (answers decision 168)

Lodewijk: yes, comprehensive and concise, and note that it needs an update when the new
documents index and the translations are in. It is globalise-portal-content#68, a draft: the page
describes the search of this branch, and should go live with it. The page has TODOs for both
updates. The image shows the page once that pull request is merged and the content submodule
points at it; a local server can build the content from the branch.

### 181. A period without results has no bar in the date filter

The lowest bar of the histogram is as high as the lowest count that is there, so a period with
0 results had a bar like one with a few. Lodewijk: it should be clear that the count is 0. Such
a period now has no bar; the pointer still finds it, for "0 results".

### 182. Tests of this round

`pnpm build` passes with 1,174 unit tests (the 16 lint warnings were there before). The complete
end-to-end run of 4 December, after the menu per thing: 342 passed, 1 failed. The failure was
"opens the scan of a snippet with its hit highlighted: "prins eugenius"": the viewer
highlighted words 14 characters further on. The data server had not answered one request for
the text of an inventory number within its five seconds, after which the correction for
repeated text is off for a minute (decision 147), and the test and its two retries ran in that
minute. On its own it passes. After that run only the name and the place of two groups of the
menu changed (Keywords, and Combine second), and the scroll to the second level on a phone; the
32 tests of the menu pass with them.

More documents now ask the data server for the text of their inventory number: those whose
text goes on after the last line of the offset database (decision 173). When that server is
slow, more snippets and highlights fall back on the places as the index has them.

### 183. Events in the menu are dynamic or static

Lodewijk: the event ontology has dynamic events, which change a situation, and static events,
the situations that they lead to (the content pages `event-ontology` and
`data-model-and-ontologies`); show that when an event is picked, as "the dynamic ones x, y, z |
the static event".

- **What the index has.** Not the classes of that page (about 70, in seven categories), but the
  28 event types of an earlier version (decision 31). Six of them are static, by their name and
  what they stand for: *Presence at a place* (`PhysicalLocativeStatus`), *Possession*
  (`OwnershipStatus`), *Obligation* (`ObligationStatus`), *Relationship*
  (`SocialRelationStatus`), *Promise* (`PromissoryStatus`) and *Internal state*
  (`InternalState`). `annotationTypes.ts` marks them (`isState`).
- **In the tree of the menu** a category lists its dynamic events after the word "dynamic", and
  after a line its static events after "static"; each word has what it means as its tooltip.
  Four categories have no static event in the index: Communication & meetings, Office &
  employment, Conflict & violence, Damage & repair.
- **In the suggestions of the bar** a static event has "static event" in its note.
- **Not done, and a question for Lodewijk:** the menu has the ten categories of the earlier
  draft of #149 (decision 31), of which eight have event types; the content page now has seven.
  Regrouping the 28 types into those seven changes the names that a query is written with
  (`event:"Trade & finance"`), and the new index will bring the classes of the page with it.
  Do it now, or with the new index?

### 184. Small points of Lodewijk on the result list and the search bars (4 December)

- **"Show fewer" has an arrow that points up**: the arrow of an open section pointed down, as if
  there was more to open.
- **The title of a result is in Noto Sans**, on every tab (was the serif; this replaces the
  font of the title in decision 91).
- **An empty search bar says "Search the archives. Press + to see search options"**, in the
  size and the grey of the placeholder of the search field of the filters. On a phone, where
  the bar is too narrow for it: "Search the archives".
- **Both search fields look like the search bar of the home page**: a grey box with a thin grey
  border (`Home.css`), lighter under the pointer and with the focus. The search bar had a line
  under it only, the search field of the filters no border.

### 185. Tests after decisions 183 and 184

`pnpm build` passes with 1,176 unit tests. The complete end-to-end run of 4 December, after
these changes: 343 passed, none failed, none retried.

### 186. The events are in the seven categories of the event ontology (answers decision 183; replaces the grouping of decision 31)

Lodewijk: regroup now. The 28 event types of the index were in the ten categories of an earlier
draft of #149 (decision 31). They are now in the seven categories of the content page
`event-ontology` (as it is on 4 December), with its labels, Dutch labels and order:

| Category | Event types of the index |
| --- | --- |
| Movement & transport | Voyage, Movement; static: Presence at a place |
| Possession, trade, finances | Acquisition, Declared acquisition, Payment, Purchase, Production; static: Possession, Obligation |
| Communication & meetings | Correspondence, Speech act |
| Relations, employment, leadership | Agreement, Entering service, Leaving service, Exercise of authority, Act of authority; static: Relationship, Promise |
| Coercion, control, punishment | none in the index |
| Conflict & violence | Attack |
| Improvement & deterioration | Destruction, Intentional destruction, Damage, Transformation, Internal change; static: Internal state |

- **Without a category:** *Symbolic act* and *Other event* (were four: *Internal change* and
  *Internal state* are a change of condition and a condition, which that page has in
  Improvement & deterioration).
- **The names that a query is written with changed**: `event:"Possession, trade, finances"`,
  where it was `event:"Trade & finance"` or `event:"Possession & transfer"`. The old names are
  not kept: the search of this branch is not live, and a query with one says "“Trade &
  finance” is not an event type or an event category." *Movement & transport*, *Communication
  & meetings* and *Conflict & violence* are as they were. An event type is written as before
  (`event:Payment`).
- **The event types keep their labels.** The index has the types of an earlier version of the
  ontology; most have no class of the same name on the page, so the labels are not taken from it.
- `event:"Possession, trade, finances"` finds 290,404 documents, `event:"Relations, employment,
  leadership"` 240,584, `event:"Improvement & deterioration"` 182,771.
- **With the new index** the classes of the page come with their own categories and their
  "related state"; `annotationTypes.ts` is still the one place to change.

`pnpm build` passes with 1,176 unit tests. The complete end-to-end run after the regrouping:
342 passed and 1 passed on its second try (a viewer test for `person:"Hendrick Swaardecroon"`,
whose snippets had no scan yet when it looked; decision 10).

## Task 10: plain-language reading of the query (4 December 2026)

### 187. Live indexes and index definitions: unchanged

`/_cat/indices`, `/_cat/aliases` and the mapping of `documents` are as in the snapshot of
2 December (decisions 143 and 160): no new index, no translation field.
`reference-data-pipeline/data/paths` on origin/main is unchanged since decision 128 (last commit
to it `6d563a6`; origin/main is `ba22c17`), so the standing check of decision 88 has nothing
new. The task uses no index: the reading is made from the query and the field registry.

### 188. Upstream pull requests: none reads a query back

The main branch of upstream is the main branch of this fork: nothing to merge first. No open or
merged pull request of `globalise-huygens/globalise-research-portal` reads a query back in
words. Open pull requests that change the files of this task:

- **#281 and #282** (the query help panel, decision 161) change `Layout.tsx`, `SearchField.tsx`
  and, #282, the editor (`SearchField.ts`, `react.tsx`).
- **#289** (query expansion) changes `Layout.tsx`.

So the changes there are kept small: one property more in what the editor reports, one prop
more on the bar, one element more under it. New since task 9: #342 (the catalog) and #343 (an
overview of the thesaurus); neither touches the search.

### 189. The line reads how the documents are searched, and is on the Documents tab only

The task and #122 (section 2.3) give a sentence that starts with "Documents with …". One query
runs on every tab, though, and a tab with records searches it in another way: `person:adriaan`
is words inside a tagged person in the documents, and a name of a record on the Persons tab.

- **The line reads the query as the documents are searched**, and is shown on the Documents
  tab. On another tab there is no line: "Documents with …" above a list of persons would say
  something else than the list shows. The notices about a query ("Polities aren’t tagged in
  the text …") are on the Documents tab only for the same reason (`ResultsHeader.tsx`).
- **A reading per tab is not built.** It would need a second set of sentences, one for every
  way a tab with records searches a field (`RecordsSearch` in the registry: a name, a linked
  record, a concept, the concept itself), with their own tests. Task 10 is a "should have";
  the launch-critical task 12 is still to do. A tab that can't search a query already says
  why (decision 76). If it is wanted: `readQuery` gets the tab, and the leaves of the
  sentence read `search.<tab>` of the registry instead of `search.documents`.

### 190. How a query reads

`readQuery` (`indices/documents/readQuery.ts`) makes the sentence from the query tree and the
field registry. The prototype (`readBack`) was the start; it said "Looking for …", put
"(NOT: ignored)" in a sentence, and knew the fields by a list of its own.

- **What the user wrote is in quotes**; the rest says how it is searched. The example of the
  task has Batavia without quotes; with quotes a phrase, a word such as *of* or a wildcard
  can't be taken for a word of the sentence, also when the line is read out.
- **A typed value and a picked suggestion read differently**, as they are searched
  differently: `place:Batavia` is “Batavia” (as a place), the words inside a tagged place; the
  pill of the place is the place “Jakarta”, the record in every spelling. A concept, a polity
  and a field of the documents read as the latter in both cases (the occupation “koopman”):
  a typed value is looked up as one.
- **An event reads by the label of its type** (a payment), in English also when it is written
  in Dutch (`event:betaling`); a category as an event of the category “Movement & transport”.
- **What a field is called is its label in the registry**, in small letters (the English
  translation keeps its capital), so a new field reads without a change. How it reads follows
  from how the documents index searches it (`search.documents.by`).
- **Lists.** Terms that all have to be found are joined with "and", alternatives with "or". What
  must not be found comes last, after "but not"; a query of only that reads "Documents
  without …". Brackets are kept where a part has parts of its own, as in the query: “(“peper”
  or “nagelen”) and “Banda””. Words such as "either" and "both" were tried on paper and
  dropped: they do not say where a part ends.
- **A comma** before the last "and" or "or" where a part reads as more than one thing: words
  near each other, and words in a title or in the translation. “Documents with “peper” within
  5 words of “nagelen”, and “Banda””.
- **The years end the sentence** (", from 1680–1690"), as in the example. Where a year is an
  alternative or is not wanted, it reads as a date: “peper” or a date in 1680.
- **`NOT IN`** reads "(not as a place)", next to "(as a place)" for `place:`. With a value
  after it: "(not as part of “batavia” (as a ship))".
- **A phrase in quotes** is the exact phrase, and one word in quotes the exact word: it is
  searched as written, without spelling variants (decision 172).
- **A value in brackets** gives its field to each part: `event:(Payment OR Purchase)` is a
  payment or a purchase. Not for a title or the translation, where the value is a search in
  that text: (“missive” or “brief”) in the title.
- **A part of only punctuation is left out**, as the search leaves it out (`hasWords`).

The sentences for the queries of the table of task 2:

| Query | Reads |
| --- | --- |
| `peper` | Documents with “peper” |
| `"prins eugenius"` | Documents with the exact phrase “prins eugenius” |
| `peper nagelen` | Documents with “peper” and “nagelen” |
| `peper OR nagelen` | Documents with “peper” or “nagelen” |
| `peper NOT nagelen` | Documents with “peper”, but not “nagelen” |
| `(peper OR nagelen) AND Banda` | Documents with (“peper” or “nagelen”) and “Banda” |
| `slav*` | Documents with words starting with “slav” |
| `*javaans*` | Documents with words containing “javaans” |
| `j?cob` | Documents with words matching “j?cob” |
| `timmerman~1` | Documents with words like “timmerman” (at most 1 letter different) |
| `"slaven Batavia"~5` | Documents with the words “slaven Batavia” within 5 words of each other |
| `person:adriaan` | Documents with “adriaan” (as a person) |
| `person:"Hendrick Swaardecroon"` | Documents with “Hendrick Swaardecroon” (as a person) |
| `title:missive` | Documents with “missive” in the title |
| `ship:*` | Documents with any ship |
| `event:Payment` | Documents with a payment |
| `event:"Movement & transport"` | Documents with an event of the category “Movement & transport” |
| the pill of Hendrick Swaardecroon | Documents with the person “Hendrick Swaardecroon” |
| `year:1680` · `year:1680-1690` | Documents from 1680 · Documents from 1680–1690 |
| `(place:Batavia event:Payment)~5` | Documents with “Batavia” (as a place) within 5 words of a payment |
| `(slaa* OR slav* place:*javaans*)~5` | Documents with (words starting with “slaa” or words starting with “slav”) within 5 words of a place containing “javaans” |
| `batavia NOT IN place:*` · `batavia NOT IN place` | Documents with “batavia” (not as a place) |
| `occupation:koopman` | Documents with the occupation “koopman” |
| `ethnicity:Chinees` | Documents with the ethno-religious appellation “Chinees” |
| `translation:((pepper cloves)~5) place:Batavia` | Documents with “pepper” within 5 words of “cloves” in the English translation, and “Batavia” (as a place) |
| `translation:*` | Documents with an English translation |

### 191. The line follows the bar, not the search

- **It reads what is in the bar**, also before Enter, as the prototype did. So it shows how
  the bar splits a query while it is typed or clicked together in the + menu, which is when
  it helps most. The reading of the query that was searched would only be there afterwards.
- **A moment after the last key** (200 ms), and an emptied bar at once. The text of the bar is
  state of the page, and with every key the facets and the results would be drawn again.
- **A query with an error has no reading.** It is not searched, and the tree of the parser
  leaves out what it could not read, so a sentence would say something else than the bar.
  The problems under the bar say what is wrong. A note (an unknown field that is searched as
  text) leaves the line.
- **The editor reports its text** with every update: `source` in `UpdateState` of
  `packages/searchfield`. That is the one change in the editor.

### 192. Where the line is, and the room for it

- **Under the bar, and under the + menu when that is open.** The menu is joined to the bar
  (decision 174) and stays where it is; the line and the problems come after it.
- **On a wide screen the row under the bar has room for one line** (28 px), and the row of the
  selected filters is that much lower (60 px, was 80 px; its chips are 28 px high). So the
  page stays where it is when the line comes and goes and when another tab is opened: the
  tabs do not move under the pointer. The page is 8 px longer than it was. A problem takes
  the room of a line that is not there; a sentence of two lines, or a line and a note,
  moves the page by a line.
- **On a phone** there is no room kept: the line is there when there is one, and wraps.
- **The colour** is the grey of what the page says about a query, lighter than the notices
  above the results; the font is the sans of the search page.

### 193. For a screen reader the line describes the bar

The bar is described by the line and by its problems (`aria-describedby`), so the sentence is
read with the bar when the focus comes to it. It is not a live region: it changes while the
user types, and would be read out again and again. The problems are one, as before.

### 194. Known, and left

- **An event reads by its label with "a" or "an"**, which is not always how one would say it:
  "a damage", "a correspondence". *Other event* reads "another event".
- **A query with `translation:` has no line yet**: it is an error until the index has the
  translations (decision 148). The sentences are there and tested.
- **A polity** reads "the polity “Siam”"; that the documents are searched for places with
  its names is what the notice above the results says.
- **The fields of the earlier query language** read by their label: `type:person` is the
  annotation type “person”, not "any person".
- **The search page is not rendered on the server** (`ssr: false` on its route), so the line
  comes with the page, not with the html.

### 195. Code review of task 10

`/code-review` on the branch found nine things, eight of them in the sentence: places where it
said something else than the search does. All are fixed.

1. **Brackets with only punctuation gave "… and undefined"** (`(- -)~5`), and quotes without a
   word read "the exact word “”". The search finds nothing for these and has no message, so
   such a query now has no sentence. `(peper -)~5` reads “peper”, as it is searched.
2. **A field around brackets was given to each part for every field** (adds to decision 190).
   The sentence now follows the compiler: `person:(jan pietersz)` is both words inside one
   tagged person, "(“jan” and “pietersz”) (as a person)"; `polity:(Siam Mataram)` is either
   name, as are the ids of the earlier query language; an event or a concept inside
   `( … )~N` or next to `NOT IN` is one place in the text, so two of them are either.
3. **The earlier `containing(field, …)` read as that field for every field**, while the search
   only has it for a title and the fields of the documents, and finds nothing for the others
   (`containing(person, adriaan)`). Those have no sentence. That the search says nothing there
   is as it was; `containing(type:person, adriaan)` is the form that works.
4. **"but not" before brackets with a NOT of their own lost the brackets**: `peper NOT (a NOT
   b)` read "but not “a”, but not “b”". What is not wanted now always keeps its brackets:
   "but not (“a”, but not “b”)", "without (“peper” or “nagelen”)", and "but not (“nagelen”
   and “foelie”)", which without them reads as neither.
5. **A wildcard in `archive:` read as a word in the description**, but it is for the whole
   description: `archive:kamer*` is "an archive starting with “kamer”". A value without a
   wildcard is “kamer zeeland” in the archive, as before.
6. **"Any" of a property of persons read as any such property**: `status:*` as "any status".
   It finds every tagged person, with or without a status, so it reads "any person", and
   after `NOT IN` "(not as a person)".
7. **A pill as the value of `title:`** is searched as its record in the text, whatever the
   title. Not a query that the bar or the menu makes; it has no sentence.
8. **Brackets inside brackets of the same kind** (found with 2) read as one list: `(peper
   nagelen) Banda` is “peper”, “nagelen” and “Banda”.
9. **The whole page was drawn again at every pause in the typing**, for one line (changes
   decision 191). The text of the bar is now state of the line: `Layout.tsx` hands it over
   through a ref, as it hands edits to the editor, and only the line is drawn again. The wait
   of 200 ms is in the line; the bar tells its text with every key.

To keep in mind: the sentence follows the compiler by hand. A change in how the documents are
searched (`compileQuery.server.ts`) is also a change in `readQuery.ts`; its tests name the
cases.

### 196. Tests of task 10, and one more thing that is known

- **Unit tests** (`indices/documents/readQuery.spec.ts`, 62): one per query of the table of
  task 2, the example of the task and the other worked examples of #122, and what is not
  wanted, years, words, near, fields, `NOT IN`, the earlier query language, what is not read,
  and every field of the registry with a value, with "any" and with a value in brackets.
- **End-to-end tests** (`queryReading.e2e.ts`, 9): the sentence of the example in one line
  between the bar and the tabs; the line follows the typing before a search, the back button
  and an emptied bar; a picked suggestion against a typed value; no line with an error, and
  the line again when it is corrected; no line on another tab, with the tabs where they were;
  the description of the bar; a phone. The test that builds the example with the + menu
  (`queryBuilder.e2e.ts`) also checks the line of what was built.
- `pnpm build` passes with 1,240 unit tests. The complete end-to-end run passed twice, before
  the code review and after its fixes: 352 tests, none retried.
- **Known, and left (adds to decision 194):** the list of suggestions opens under the bar and
  lies over the line, as it lies over the problems, while it is open. The line is there again
  when a suggestion is picked or the list is closed.

## Task 11: the card of a pill, and the look of a pill (4 December 2026)

### 197. Live indexes and index definitions: unchanged

`/_cat/indices` and `/_cat/aliases` are as in the snapshot of 2 December (decisions 143, 160
and 187). `reference-data-pipeline/data/paths` on origin/main is unchanged (last commit to it
`6d563a6`; origin/main is `ba22c17`). The task asks nothing of an index: the card reads the
record of a pill from its address, as the cards of the facet values do (decision 136).

### 198. Upstream pull requests: none edits a pill

The main branch of upstream is in the main branch of this fork, and that is in `search-vibe`:
nothing to merge first. No open or merged pull request of
`globalise-huygens/globalise-research-portal` opens a pill or changes how one looks. Open pull
requests that change the files of this task:

- **#281 and #282** (the query help panel) change `SearchField.tsx`, `SearchField.module.css`
  and, #282, the editor (`SearchField.ts`, `react.tsx`). #289 changes `Layout.tsx`, which this
  task leaves alone.
- **#335** (Jona, new since task 10: the previews of the tags in the viewer) changes
  `EntityPreviewCard` of the design package and the exports of `@globalise/object-card`. The
  card of a pill uses that card as it is, and adds one export next to the ones #335 adds
  (`RelationValue`): a conflict of one line at most.

So the changes in shared code are small: one option and one method in the editor, one export
in the object card package.

### 199. The card: the record as elsewhere in the portal, under the bar

#122 (section 2.1, last point) asks for "a mini object card". The portal has one: the small
card of a record (`EntityPreviewCard`), which the facet values (decision 136) and the tags of
the viewer show. The card of a pill is that card, from the same record, with the buttons of
the task under it. The prototype showed the id of the record and a list of two options.

- **Label, type, a line of detail, the link**: the kind of thing is the label of the field of
  the pill, in words, above the card (*Person*, *Occupation*): a concept can be picked as an
  occupation, a status or a concept, and that is what the search goes by. The small card gives
  the name, the details that the record has (other names, dates, a definition, the scheme and
  the broader concepts) and the links to the object card.
- **Which pills have a record**: those of a field whose suggestions are records or concepts.
  The address is made from the id of the pill (`person:Person_26454`, `thesaurus:<id>`, or a
  whole address). A part of the archive, picked with the "+" of the Archive filter, has none:
  its card has its name only.
- **Under the bar**, at the place of the pill, as the list of suggestions is. Not on the pill
  itself: the card stays while the pill is replaced by text (decision 200), and a card that
  hangs on an element that is gone has no place.
- **It takes the page while it is open** (a modal popover of `react-aria-components`, as the
  menu of the bar on a phone): a click next to it or Escape closes it, and the page does not
  scroll. Therefore what a record names (its scheme, its broader concepts) is a plain link
  here. With a card of their own, as in the facets, that second card opened behind the first
  and could not be used.

### 200. The switch stays open, so that it goes both ways

The task asks for "buttons to switch between *this specific record* and *any … containing this
text*". A typed `person:adriaan` is text in the bar, not a pill (decision 43), so once the pill
is text there is nothing left to click.

- **The card writes in the bar and stays open**, with the place of what it wrote. The other
  button writes the pill back. So the two can be compared, with a line under them that says
  what the chosen one finds. In the prototype the menu closed and the way back was undo.
- **The text** is the label of the pill as the value of its field: `person:"Hendrick
  Swaardecroon"`, `place:Batavia`. The buttons are named as the suggestions name the same
  search: "Any person whose name contains “…”" (one function for both).
- **Not for** a field that the search does not know, the fields of the earlier query language
  (their value is an id) and `year:` and `translation:` (their value is no name). The card of
  such a pill only removes it. Nothing in the page makes such pills; a pasted query can.
- **Nothing is searched until Enter**, as with every other edit of the bar. Each write is one
  step to undo. The card closes when the text of the bar changes by anything else, such as
  the back button.
- **After closing**, the bar has the focus with the cursor behind what the card wrote.

### 201. A pill is opened by a click, or by Alt+↓ next to it

The cursor can't be inside a pill (task 4), so the keyboard needs a key: Alt+↓, which opens a
list of choices in other places too. It takes the pill right before the cursor, or else the
one right after it. Both are in the editor package (`createEntitiesPlugin.ts`), which only
reports the pill (`token.onOpen`); without that option a pill is as it was. A click on a pill
does not move the cursor.

**Fixed on the way:** the ✕ of a pill removed both pills when two touched (`@{…}@{…}`,
without a space). It removes its own.

### 202. The look of a pill

Lodewijk added the second criterion on 4 December: the size of a pill fits its text, its text
never runs over one line, and its letters are like those of the text around it.

- **Letters**: a pill was 90% of the size of the text; it has the same size and weight now.
  It still fits in the line, so the bar is as high with a pill as without (decision 54,
  point 10).
- **Width**: the room between the icon and the label was that of an icon in the list of
  suggestions (8 px, the two share a class); it is 4 px, as the padding of the pill.
- **One line**: a label does not wrap. A pill that is wider than the bar is cut off with "…"
  before its ✕; the whole label is in its title and in its card. For this the text of the bar
  can no longer be wider than the bar, and a pill with its margins is two pixels narrower than
  the line: at the full width it moved to the next line and left the first one empty.
- **Kept**: the colour of the annotation type as the background, the icon, the ✕.

### 203. Straight corners for the tabs and the buttons of the results (Lodewijk, 4 December)

Lodewijk saw rounded corners on the tabs, the order and the results per page on a wide
screen, and straight ones on a narrower screen, and asked for the style of the viewer:
"mostly straight edges". The tabs had rounded ends only where they are one row (from 70rem);
the two groups of buttons had the 4 px corners of the design package on every width.

- All of them are straight on every width now, and so are the page numbers next to the page
  sizes and the two buttons in the card of a pill.
- **In the styles of the search page only.** The viewer is mostly straight (its fields, panels
  and tags), but its own buttons (Scan/Text, the tools) have the same 4 px corners of the
  design package. Those are not changed: that is the dev team's design system. If the
  straight corners should be everywhere, it is a change of two rules in `Controls.css` of
  `@globalise/design`.

### 204. Known, and left

- **Text has no card.** `person:adriaan`, and what the card wrote once it is closed, is text
  (decision 43). A card for it would need a list of records to pick from, which is what the
  suggestions are.
- **The name in the card can differ from the pill.** The pill has the name that was picked
  (*Hendrick Swaardecroon*: persons have no preferred label in the index, decision 61), the
  card the name that the object card gives the record (*Henricus Zwaardecroon*).
- **"This origin", "This archive".** The buttons are named by the label of the field. For
  `origin:` (a word named after a place) and `archive:` (a part of the archive) that reads
  less well than for a person.
- **The card lies over the line that reads the query**, as the list of suggestions does
  (decision 196). The line under the two buttons says what each finds.
- **A screen reader is not told that a pill can be opened.** A pill is a part of the text of
  the bar; the manual names the key.
- **A pill whose record can't be read** (an id that no longer exists) says so in its card;
  the data server answers 403 for it.

### 205. Code review of task 11

`/code-review` on the branch found eight things. Six are fixed, one is answered, and one was
there before and is fixed too.

1. **The card of a concept from a filter had no record.** The "+" of a filter writes a concept
   by its id alone (`@{doctype|<id>|…}`), the suggestions with `thesaurus:` before it; the card
   only knew the second. It reads both now.
2. **The text of a switch ran into the word next to the pill.** A pill is a term by itself,
   also right behind a word; text there is part of the word: `peper@{…}` became
   `peperplace:Batavia`. The text gets a space on a side where the pill touched something
   (not before a closing bracket, `^` or `~`), and switching back gives the query as it was.
   A pill that is the value of a field (`title:@{…}`, which nothing in the page writes) has
   no switch: its card only removes it (adds to decision 200).
3. **The ✕ of a pill no longer gave the bar the focus**, because a click on a pill does not
   move the cursor any more (decision 201). The ✕ gives the bar the focus itself, so Enter
   searches without the pill.
4. **A label that is the word of an operator** (`OR`, `AND`, `NOT`) was written without
   quotes, which the bar reads as an operator: `person:OR`. This was so for the values that
   the suggestions and the filters write too. Such a word is written between quotes.
5. **Remove can leave an operator behind**: `a OR <pill>` becomes `a OR `, which is an error
   until the `OR` is gone. Answered, not changed: the ✕ and Backspace do the same, the bar
   says what is wrong ("Put a term after OR."), and which operator belongs to a pill is not
   always clear (`a OR <pill> b`).
6. **Closing the card always put the cursor in the bar** (changes the last point of decision
   200). On a phone that brings up the keyboard, also when the card was only looked at. The
   bar gets the focus when the card wrote something or was opened from the bar; otherwise the
   focus stays where it was.
7. **A scheme or broader concept from another source** (Getty) was a name without a link in
   the card of a pill. It is a link to that source, as in the other cards.
8. **The manual** said that the cursor is behind the pill after closing; that is only so when
   the card wrote something. Corrected.

### 206. Tests of task 11

- **Unit tests**: `fields/pillChoices.spec.ts` (17): the label, the address of the record for
  every kind of id, the two texts, what is not offered, that every text the card writes is
  read without a problem for every field of the registry, and the space next to a word.
  `suggestions/pillText.spec.ts`: a value that is the word of an operator.
- **End-to-end tests**: `pillCard.e2e.ts` (27). The card: what it shows for a person, where it
  opens, the switch both ways with the line that reads the query, Enter, undo, remove, Escape
  and a click next to it, the focus, the keyboard (Alt+↓, Tab, the arrows), a concept from the
  suggestions and from a filter, a part of the archive, a record that can't be read, an
  unknown field, the value of a field, a word that the pill touched, the back button, the ✕
  of two pills that touch, a phone. The look: the letters of the text, the width, a long label
  on one line on a desktop and a phone, no label over two lines, the pointer.
  `searchLayout.e2e.ts`: the straight corners at 1920, 1100 and 390 px.
- `pnpm build` passes with 1,258 unit tests. The complete end-to-end run passed twice, before
  the code review and after its fixes: 382 tests the last time, one of them at the second
  try (a snippet to the viewer, where the viewer doesn't always scroll to the hit: decision
  10).

## After Lodewijk's review of task 11 (4 December 2026)

Lodewijk tried pull request #24 and asked for five things and two answers. They are on the
same branch, as the points of his review of task 9 were.

### 207. The card has no "Remove from the search" (changes decisions 199 and 200)

Lodewijk asked to take it out. The ✕ of a pill and Backspace remove it; the card said the same
a second time. The card now shows what the pill refers to and switches between the two ways
to search it. A pill that has no second way (the value of a field, a field that the search
does not know) has a card that only says what it is. The criterion of the task named remove;
this replaces that part of it.

### 208. How a pill is edited: his question, and what is advised

He asked how a pill is edited, whether that is the card, and whether it is the best way.

- **What can be edited now**: the way a pill is searched (the record, or anything with its
  name), in the card; and the pill can be removed. The card opens with a click, not when the
  pointer is on the pill: the bar is where one types and moves the pointer about, and a card
  that comes up by itself would lie over the query; a phone has no pointer to hold still.
- **What can't**: change which record it is. That is: remove the pill and pick another one.
- **Advice, not built**: keep the card for the switch, and add one line to it, "Pick another
  …", which puts the name back in the bar as text with the list of suggestions open, so that
  a namesake or a concept above or below it is one pick away. That is the one edit that is
  missing, and it uses what is there. It waits for his word: task 12 is launch-critical and
  comes first.

### 209. A smaller list of suggestions

The names in the list were 16 px, larger than the 14 px of the bar itself, and a list of
concepts with their paths was long. A name is 14 px now, and what is said about it (the
counts, the other name, the path) 12 px, with less room around a line. Lodewijk asked for a
smaller font; the room is my addition, so that the list is shorter too.

### 210. What is above and below a concept is a tree with indents (replaces the lists of decision 68)

Lodewijk found it hard to see where a term sits: the list had three groups ("Above …", the
concept, "Below …") with arrows before the names, all at the left edge. He asked to try
indents.

- **One tree under one heading**, "Where “carpenter” sits": each concept above it a step
  further in than the one before, the concept itself marked (a bar in front, bold), and the
  concepts below it a step further. No arrows, no "All of …": a line is the name.
- **The path is not repeated** under each line; the tree shows it. The Dutch name stays.
- **The same tree follows the matches** of a value that is typed (`profession:timmerman`),
  where "Broader than …" and "Narrower than …" were. The best match is in the list twice
  there: as a match, and as the marked line of the tree. Without it the tree has a hole.
- **A concept under more than one**: its other paths come first, and the one it is shown
  under right above it.
- → on a line shows the tree around that line, ← the tree around the one above: as before.
- To try out, as he asked. What it costs: a name that is in a match and in the tree, and the
  first line of an opened tree is the selected one, not the marked one.

### 211. "active" above the years of a person

Lodewijk wants it clear that the years of a person are when the person appears in the
archive, and asked whether "active" above them is the way. It is, and it is added.

- **What the years are**, from the index definition (`person.yaml`): the earliest and latest
  of a birth, a death, and the periods of the statuses and occupations that the sources give.
  For Hendrick Swaardecroon the record has no birth or death; 1684–1725 are his first and last
  status. So for nearly everyone the years are those of activity.
- **Where it is not exact**: a person whose birth or death is on record gets a range that
  starts or ends there. The index does not say which of its dates is which, so the page can't
  tell; the manual says it. 682,955 of 728,921 persons have dates.
- Only on the Persons tab. The word is in the definition of the tab (`datesLabel`).

### 212. Why a ship has one year: the index has the dates, the record does not have the voyages

Lodewijk asked why the Ships tab shows a single year, and whether the index lacks begin and
end.

- **The index has both fields**, `dateBegin` and `dateEnd`. The page shows the earliest and
  the latest year of all of them (decision 85).
- **But they are nearly empty**: 1,425 of 23,388 ships have a date at all. Of those, 1,109
  have one year, 316 more than one.
- **The one year is the year the ship was built.** The index definition (`ship.yaml`) reads
  the dates of the building, of changes of owner and custody, of the end of the ship and of
  its voyages, from the record of the ship. In the record of the *Midloo* only the building
  has a date (1719). Its 20 voyages are there as links to the records of the voyages
  (`voyage:11756`), and the dates are in those records (an arrival on 1 June 1721): the
  path `moved_by[*].timespan` finds nothing in the record of the ship.
- **What would give the years of sailing**: the pipeline reading the dates of the voyages into
  the index of the ships (a point for reference-data-pipeline#5), or the page reading the
  voyages of the ten ships of a page from their records. Not built: it is a question to
  Lodewijk which of the two, and whether the year should say "built" until then.

### 213. Tests of this round

- **Unit tests**: `toSuggestions.spec.ts` (the tree under one heading, the indent per level,
  a concept under more than one, no path in the note of a line), `pillChoices.spec.ts` (a pill
  that is the value of a field keeps its record: it had lost it with point 2 of decision 205).
- **End-to-end tests**: `suggestions.e2e.ts` (the tree with its indents and the marked line,
  the tree after → and ←, the smaller letters), `pillCard.e2e.ts` (nothing in the card removes
  a pill; the ✕ does), `resultList.e2e.ts` ("active" above the years of a person, and no word
  above those of a ship, an organisation or a polity).
- `pnpm build` passes with 1,261 unit tests; the complete end-to-end run with 384 tests, none
  at a second try.

### 214. The year of a ship is not always the year it was built, and the wrecks are missing (corrects decision 212)

Lodewijk pointed at the *Muiden* (`ship:DAS_ship1018`), whose year, 1675, is not when it was
built. Decision 212 said "the one year is the year the ship was built", from one record. That
was too broad. The records of 60 ships with a date, picked at random, read on 4 December:

- **Which event has the date**: built for 52 of the 60, bought for 15, hired for 3, captured
  for 2, the end of the ship for 3. The *Muiden* has no date for its building, and one for
  its purchase: 1675, the only year the index has for it.
- **So the year can't be called "built"** from the index: it does not say which event a date
  is of. The page could read it from the records of the ten ships of a page.
- **A wreck or a sinking never reaches the index.** The record has it under
  `transformed_by`; the index definition (`ship.yaml`) reads `was_transformed_by`, for the
  dates and for the places. 13 of the 60 ships have a wreck or sinking with a date, and for
  11 of them the index lacks that year: the *Meerhuizen* is 1714 in the index, built 1714 and
  wrecked 1730 in its record. A point for reference-data-pipeline#5: one name in two lists of
  paths.
- The voyages are as decision 212 says: records of their own, not read.

## The years of a ship from its records (4 December 2026)

### 215. A ship shows the first and the last year of its record and its voyages, under "active"

Lodewijk, after decisions 212 and 214: don't post the finding to the pipeline; read the
records of the ships; take the earliest and the last date related to the ship and to its
voyages; label them "active".

- **What is read**: the record of each ship of the page, and the record of every voyage that
  it links to (`moved_by`). Every period in them counts (built, bought, hired, captured, the
  periods of its names, wrecked or sunk, the end of the ship, each voyage), with all four of
  its bounds. Not the periods of the sources of a record: a book has its own year.
- **Where**: on the server (`activeYears`), in one request per page, after the list. A page
  of ten ships is a few hundred records at most, read 16 at a time; 50 ships with their 400
  voyages took two seconds the first time. An answer is kept for a day per ship. The browser
  would have had to ask for each record itself.
- **Until the years are there** a ship has none; when the records can't be read it shows the
  years of the index, as before. A ship of which one voyage could not be read is not in the
  answer: half its voyages would give the wrong years.
- **Only records of the portal are read**: the address of a ship or voyage is made from its
  name (`ship:…`, `voyage:…`) on the data host, whatever a request or a record says.
- **The Muiden** (`ship:DAS_ship1018`) reads 1652–1675: voyages from 1652, bought in 1675
  by its record. That is what the data says; whether those voyages and that purchase are of
  one ship is a question for the data.

### 216. The order and the Date filter of the ships still go by the index

"Oldest first", "Newest first", the Date filter and `year:` are searches of Elasticsearch, and
the index has a date for 1,425 of the 23,388 ships, without wrecks and voyages (decision 214).
So on the Ships tab a list in the order of the years can show years that are out of order,
ships with years can come after the dated ones, and a ship can be missing from a period in
which it sailed. Not solved: the page can read the records of ten ships, not sort 23,388 of
them. It needs the dates in the index. Until then the manual says it. A question for
Lodewijk: leave the two orders on the Ships tab, or take them away there until the index has
the dates.

### 217. Code review of what came after the first review

Lodewijk asked whether the review had run on this task. It had, on the first three commits
(decision 205); not on what followed his review. `/code-review` then ran on those commits:
decisions 207 to 216. Nine findings, all fixed.

1. **The tree put a concept under the wrong one** when two paths of a concept start at the
   same top (*sailor* under *occupations › maritime* and *occupations › military*): the other
   paths came first, and what they share with the own path only after them. The paths are now
   one tree: what they share is one line, each line is under the one it sits in, and the own
   path comes last (refines decision 210).
2. **A request could make the server read another path of the data host.** The address of a
   ship from a request only had to start with `ship:`, so `ship:x/../../anything` was read,
   and fifty such addresses for one ship were fifty reads past the cache. Only a strict name
   (letters, digits, `_`, `.`, `-`) is read now, for a ship and for the voyages that a record
   names, and the address is made by the functions of `@globalise/common`. Every one of the
   23,388 ships of the index has such a name.
3. **No years at all while the data host is slow.** A ship showed nothing until its records
   were read, and a page could wait eight seconds per record. A row shows the years of the
   index until the answer is there (changes decision 215), a page has six seconds for all its
   records, and the request stops when the page no longer wants it.
4. **The list jumped when the years came.** A row of a ship keeps the room of its years.
5. **A ship that fails was read again on every page**, with all its voyages, and the browser
   kept an answer without it for an hour. A ship that failed is not tried again for ten
   minutes; an answer that lacks ships is asked for again after a minute.
6. **A screen reader heard the tree as a flat list.** A line says its level, and which line
   the tree is around, in words that are not on the screen.
7. **More than sixteen records could be read at once**: a place that came free was taken
   twice. It is handed to the one that waits.
8. **An address was made by hand** where `parseObjectCardSplat` and `getJsonUrl` do it.
9. **The manual still said that 6% of the ships have years.**

Tests added with the fixes: the tree of a concept with two paths under one top and of a path
with a concept that has no line (`toSuggestions.spec.ts`), the names that are read and those
that are not (`activeYears.spec.ts`), the years of the index until the records are read with
the rows where they were, and when they can't be read (`resultList.e2e.ts`).

`pnpm build` passes with 1,272 unit tests. The complete end-to-end run passes: 388 tests, two
of them at the second try (a snippet to the viewer: decision 10).


## Task 12: hardening and the user guide (4 December 2026)

### 218. Live indexes: unchanged. The index definitions: the country of a place is back, and the dates of the voyages of a ship

`/_cat/indices`, `/_cat/aliases` and the mappings are as in the snapshot of 2 December. No
translation field, and no broader or path fields (the standing check of decision 88).

`reference-data-pipeline/data/paths` changed on 4 December (origin/main `de78647`):

- `place.yaml` has `place_country` again. The live `place-objects` index does not have the field
  in its mapping yet; the Country facet reads it from the records as before (decision 134).
- `ship.yaml` reads the dates of a ship also from the records of its voyages
  (`$.moved_by[*].id|$.timespan…`). The live index is not rebuilt yet: 1,425 of 23,388 ships
  have a date, as before. When it is, the order and the Date filter of the Ships tab go by the
  same dates as the years in the list (decision 216), and the question there is answered by the
  index. The wrecks (`transformed_by`, decision 214) are still not read.

Nothing of task 12 needs an index.

### 219. Upstream pull requests: one touches the Elasticsearch client

The main branch of upstream is in the main branch of this fork, and that is in `search-vibe`:
nothing to merge first. Open pull requests of `globalise-huygens/globalise-research-portal` that
change files of this task:

- **#340** (Bas, new: the addresses of Elasticsearch and kweepeer from a config file) changes
  `client.server.ts`, where this task adds two lines (the time limit of the client), and the
  files of the query expansion, which this task leaves alone. A conflict of a few lines when it
  is merged.
- **#328** (Bas: fewer redraws of the viewer) changes `searchToViewer.e2e.ts`; not touched here.
- **#281, #282, #289** as before (decisions 161 and 198); #343 adds a route, no search code.

No pull request limits the time of a request, tests accessibility or writes a search guide
other than #281 (decision 161).

### 220. One time limit for every request, in the browser (answers the open point of decision 5)

The criterion: no request takes more than ten seconds without a message, and a failed request
shows a retry message. What was there: Elasticsearch stopped a search after ten seconds
(`timeout`), and TanStack Query retried a failed request three times. Measured on 4 December:

- **On the live index nothing is slow.** The heaviest queries (`*a*`, `/.*a.*/`, `*en* *an*`,
  `(place:* person:*)~2`, the persons by date) answer within two seconds.
- **A request that got no answer waited for ever**: the page said "Loading…" and nothing else.
  The limit of Elasticsearch does not cover the network, the server of the app, the lookups
  before a search and the labels after it, or an aggregation that does not stop.
- **A request that failed said so after about eight seconds**, the retries of decision 5.

What is built:

- **`withinTimeLimit`** (`queries/withinTimeLimit.ts`) is around every request of the search
  page, and around the hits of a search in the viewer. A request gets ten seconds, its retries
  included; then it is stopped and fails with "No answer within ten seconds.", which the page
  shows next to "Try again". In the browser, because the route `/search` is not rendered on
  the server: every request starts there, so one limit covers everything.
- **The retries are in that function**: two, a second apart, and none once the time is over.
  TanStack Query retried each time with a time of its own (`retry: false` now). Only a request
  that did not reach the server is sent again (`fetch` fails with a `TypeError`); an error that
  the server answered with is shown at once, because the same request gets it again (review
  round 1, decision 228). A request that fails once is not seen; one that keeps failing says
  so after about two seconds. This replaces `retryUnlessStopped`.
- **Elasticsearch stops a search after eight seconds, not ten** (`searchTimeout`). Its message
  says what to change ("This wildcard is too broad…", "This search takes too long…"), and it
  has to be in the browser before the ten seconds of the page are over. Two seconds are for the
  lookups, the labels and the network. A search of eight to ten seconds, which found something
  before, now gets the message; no query takes that long today.
- **The Elasticsearch client** waits ten seconds for an answer and asks once more; it waited
  thirty seconds and asked three more times, so a server function could work for two minutes
  for a page that had stopped waiting.
- **One message for whatever the cause**, short, because "Try again" is right behind it. The
  page can't tell a slow network from a server that is down.

Not chosen: a limit per attempt with the retries of TanStack Query (a request that fails slowly
three times takes far longer than ten seconds); no retries at all (a network that drops for a
moment would show an error each time, and the end-to-end tests, which make thousands of
requests to the live index, would fail on it).

### 221. What the time limit does not cover

- **The card of a record** (a value of a filter, a pill, a place on the globe) reads its record
  with the query of `@globalise/object-card`, which has no limit. The card shows the name and
  "Loading…" until the record is there. Putting it under `withinTimeLimit` would retry a
  record that does not exist (the data server answers 403) for two seconds before the card
  says so. A limit belongs in `fetchEntityResource` of that package, which the viewer and the
  object cards use too: one line for the dev team, not changed here.
- **The spelling variants** are asked before the search, with their own five seconds.
  So a first search can take five seconds for the variants and ten for the
  results, with a message at each step ("Looking up variants…", then the results or a message).
- **The labels of the archive** (`labels.server.ts`, the dev team's) are fetched once when the
  server starts, without a limit. A request that waits for it is stopped by the page.

### 222. One test per worked example, in one file

The examples of #122 (section 4) were tested in two places: what the documents find
(`documentsQuery.e2e.ts`) and what the tabs show (`resultTabs.e2e.ts`), mostly from a url.
`workedExamples.e2e.ts` has one test per example, from the query typed in the bar to what the
proposal says it opens on, and the older tests are taken out.

- **The two examples with a region** (`margin:(slav*)`, `header:(ship:*)`) are out of scope
  (TASKS.md). The first is tested without its region, as task 3 has it.
- **`doctype:letter settlement:Ternate slav*` finds nothing**: 24 documents have a document
  type, none of them from Ternate. The test checks that the query is read and searched and says
  so, and that each part finds documents by itself.
- **"Opens on"** is read as: the search opens on Documents (task 6), and the tab that the
  proposal names has the result. For `concept:binna` that is 0 documents and the concept on
  the Concepts tab, with its definition in its object card.

### 223. Lighthouse: 100 on a desktop and on a phone, run without a dependency

`/search?q=batavia` scored 97 on a desktop and 100 with the phone emulation of Lighthouse
(4 December, Lighthouse 12.8.2). The criterion is 90.

- **Fixed**: the bars of the date histogram were buttons without a name (`aria-command-name`,
  the three points). A bar is named by what its tooltip says: "1675–1699: 29,285 results".
- **Left**: `label-content-name-mismatch`, which has no weight in the score, for the line that
  says where a document is in the archive. Its name is "Place in the archive: " and every level
  with " › " between them; on the screen the levels are next to each other.
- **The test** (`accessibility.e2e.ts`) runs Lighthouse for both, and asks for 90 or more. It
  runs the command line tool with `pnpm dlx lighthouse@12.8.2`, in the browser of Playwright.
  Not a dependency of the repo: Lighthouse brings some 150 packages into the lock file, which
  upstream changes weekly (dependabot). The cost: the first run downloads it, and the test
  needs the npm registry.
- Lighthouse sees the page as it loads. What it does not see (the suggestions, the + menu, the
  card of a pill, the panel of the filters) has the keyboard and screen reader tests of tasks
  4, 5, 9 and 11, and was looked at in the review rounds of this task (decision 228).

### 224. The phone: what was there holds; one test for the way through it

Every part had a test at 390 px (the tabs, the filters, the menu, the card, the line under the
bar, the result list). Looked at on 4 December at 390 × 844: nothing scrolls sideways, the tabs
are two next to each other, the filters are a panel from the right behind the button next to
the bar. `phone.e2e.ts` is the way through all of it by touch: the bar and its suggestions, a
tab, a filter ticked in the panel and removed by its chip, a snippet to the viewer.

- **The button of the filters is an icon** (a panel with an arrow, named "Open filters" for a
  screen reader), as the dev team built it. The criterion says "a Filters button". Not changed:
  the word next to the bar would take a fifth of the width of the query. **A question for
  Lodewijk**: the word "Filters" under or in place of the icon?
- **Small things to tap**, known and left: "Show variants", "Show 10 more" and the line of the
  archive are 17 to 20 px high (text with room around it), and the two arrows of a year field
  in the Date filter are 22 × 12 px (the field can be typed in, and the slider does the same).
  Lighthouse's check of tap targets passes.

### 225. MANUAL.md: the query language first, and a test that reads the manual

The manual had grown with the tasks: feature by feature, the query language last. For #124 it
is turned round: contents, the six steps, "The query language at a glance" (new: every way to
search with an example), "Query language", and then the page part by part. New at the end: "On
a phone", "Keyboard and screen reader", "When something goes wrong" (every message of the page)
and "What the search does not do yet" (the limits that were spread over the sections).

- **Added to the query language**: the boost (`paard^2`), which the search had and the manual
  did not; that operators are written in capitals; a table of every field with its other names
  and an example; `type:`, `placeId:` and `personId:` of the earlier query language.
- **`manual.spec.ts`** reads `MANUAL.md`: its 63 example queries are searched without an error,
  each mistake gets the message that the manual gives, each sentence of "The query in a
  sentence" is what `readQuery` says, and the table of fields is the field registry. A field
  that is added to the registry fails the test until the manual has it.
- **The numbers of results** are those of 2 December; the index has not changed. The test does
  not check them: that needs the live index.
- **The content page** (globalise-portal-content#68, decision 180) was made from the manual of
  task 9. It does not have the new sections yet. To do after Lodewijk's review of this task:
  bring that draft up to date from this manual.

### 226. `paard or ezel` searches for the word "or"

Found while writing the manual: the operators are read in capitals only (`AND`, `OR`, `NOT`), as
in Lucene. In small letters they are words, searched with their spelling variants. The line
under the bar shows it ("“paard”, “or” and “ezel”"), and the manual says it in three places.
Not changed: a note under the bar ("“or” is searched as a word; write OR for either") would be
a new rule in the parser for three words that are also Dutch and English words of the texts
(*of*, *en* and *niet* are not operators either). **A question for Lodewijk**: is the line
under the bar enough?

### 227. The clean-up

- **Dead code**: every export, file and CSS class of `packages/search` and
  `packages/searchfield` was checked against its uses. Nothing unused; two names lost their
  `export`. The commented-out code in `labels.server.ts` (an earlier version, the dev team's)
  is removed.
- **TODOs** in the code, each the dev team's and each left:
  `packages/search/src/elasticsearch/labels.server.ts` (the labels of the archive from SQLite
  instead of a file of the object store), `packages/router/src/routes/…/inventory:{$}.ts`
  (render the viewer on the server) and `pnpm-workspace.yaml` (three packages that are let
  through the rule of a week). None is of the search tasks.
- **Comments**: the files with the fewest were read again, and the parser, the React component
  of the bar, the tree of the archive facet, the frame of a facet, the histogram and the pages
  got the lines that a reviewer needs.
- **ARCHITECTURE.md** has the time limit, the new tests and the status in place of the plan.

### 228. Review round 1: an independent agent, with accessibility

The task asks for two rounds of adversarial review by an independent agent, on unnecessary
complexity, duplicated functionality, architectural inconsistencies, unhandled edge cases,
insufficient test coverage and changes outside the scope. Lodewijk added, while the task ran:
the rounds also look at the accessibility of the portal. Round 1 read the commits of task 12
and most of the search code, ran 40,000 generated queries through the parser, the compilers,
the reading and the printer, walked the page with the keyboard at 1280, 390 and 320 px, and
ran Lighthouse on five pages. 22 findings. No finding on scope: the changes to the shared
packages are small and each needed by a task.

**Fixed**

1. **A word with a hyphen was searched as either of its parts.** `gouverneur-generaal` found
   178,492 documents, the phrase 67,082: a word was a `match`, which finds any of the tokens
   that the index makes of it. From the search before this work; the records copied it. A
   word is a phrase now, in the text, near other words and in the names of records.
2. **Queries that the bar took and the search server refused**: `timmerman~5` (two letters at
   most), a distance or a boost that is no number any more. Each is an error in the bar now.
3. **Space on a row of a filter marked it selected and filtered nothing.** The tree had a
   selection of its own next to the ticks. The ticks are the selection of the tree now: Space
   ticks, and a row says whether it is ticked.
4. **Nothing told a screen reader that a search was done.** The line "1–10 of 92 ships", "No …
   found." and the reason that a tab is not searched are statuses.
5. **Text in the list of suggestions was too faint** (2.5 to 1 for the note under a concept;
   4.5 is asked): an opacity on top of a grey. Every text of the list is 4.5 or more, with a
   test that measures it, because Lighthouse does not see the list.
6. **The date slider**: its two ends are "From year" and "To year" (both were "Range slider"),
   and a year is read as 1605, not 1,605.
7. **On another page of results the focus stayed on a button that was out of view.** It goes to
   the top of the list, with the view.
8. **A regular expression with a capital found nothing** (`/Bata.ia/`): it is put in small
   letters, as the words of the index are, but for what follows a backslash.
9. **A query with an error in the address was searched by the filters**, for the part that
   could be read. The search state itself is empty for such a query now, so nothing searches it.
10. **An error of the server was asked for three times.** See decision 220.
11. **Two constructs passed the bar and failed in the compiler**: `person:((a NOT b)~5)` and
    `containing(type:place, NOT batavia)`. The rules of the bar look inside both now.
12. **What a request can hold**: the name of a document must be one (its record is read by it),
    the id and the snippet of the viewer have a maximum length, and a query tree a maximum size.
13. **The page had no main part and no heading.** The search is the `main` of its page, with a
    heading for screen readers, and the filters are a part named "Filters".
14. **Names**: the × of a chip says which filter it removes; the icon and the ✕ of a pill are
    hidden from a screen reader (Backspace removes a pill).
15. **The archive filter had no time limit of Elasticsearch**; it has. ARCHITECTURE.md says
    which requests have one.
16. **A boost on brackets was dropped** (`(peper nagelen)^2`).
17. **`peper -nagelen` searched for nagelen**, the opposite of what it means elsewhere, without
    a word. The bar says so now, and for `+word` and for `12/3/1700`, which has a regular
    expression in its middle.
18. **A ship could be marked as unreadable** by the time limit of another page that read it at
    the same moment.
19. **Duplicates**: one `escapePattern` (the parser's), one `noSearch`, and one function that
    reads a query with the fields of the registry (`parseSearchQuery`), where six places did.

**Answered, not changed**

- **The bars of the date histogram are nine stops for Tab, and buttons that do nothing.** They
  are the dev team's, with a tooltip on focus; they have a name since decision 223. A press
  that selects the period of a bar would be a new feature. A point for the dev team.
- **Every arrow key on the slider is a search.** As a drag is at its end. Left: the keys are
  seldom used next to the two year fields.
- **After "Try again" the focus is on the page**, not on what was loaded. The message is gone
  with its button; a place for the focus needs an element around every part that can fail.
- **A regular expression that the search server can't read** (`/[/`) is not caught by the bar:
  its syntax is that of Lucene, which the browser can't check. The list says "This search could
  not be run. Check the query, or try again.", at once since point 10.
- **The heading of a filter is named by what a press does** ("Close Date"), the count of a value
  is a label on a `span`, and every page is titled "Globalise": the dev team's, used by many
  tests, and the last one outside the search.
- **`toTotal` twice**: the two differ on purpose. A count of a tab that failed is a question
  mark; a count of a suggestion that failed is a failure of the request.
- **The batching in `countDocuments`** stays; it is one request for a list of suggestions.
- **Tab in the bar picks the first suggestion**, which is the search as typed (decision 66 and
  the manual): Escape first, to leave the bar with Tab.
- **The message of Elasticsearch about a search that it stopped** is tested in parts (the
  message, that it is shown as it is), not from the search server to the page: no query takes
  eight seconds on the live index.
- At 320 px the order buttons are cut off; the criterion is 390.

**Outside the search, reported and not changed** (Lighthouse, accessibility, desktop / phone):

| Page | Score | What fails |
| --- | --- | --- |
| The home page | 95 / 95 | Contrast of the label "Research guide" (3.95 to 1) |
| A document in the viewer | 93 / 96 | Contrast of the metadata and of "Scan 936" on a phone (2.0 to 3.1 to 1); tags in the text that are 4 px wide to tap; the name of the "Text" switch |
| An object card | 96 / 96 | Tags that are 20 px high to tap |
| The content page "Searching" | 100 / 100 | – |

The search page: 100 / 100 on the Documents and Persons tabs and on a tab that can't search
the query.

### 229. Review round 2: the fixes of round 1, and what round 1 did not read

A second independent agent reviewed the fixes of round 1, the code that round 1 did not get to
(the reading of a query, the suggestions, the edits of the + menu, the facet values, the url
parameters, the races between the bar and the page), `MANUAL.md` against the page, and for
accessibility what round 1 left: zoom to 400%, forced colours, text spacing, the focus ring of
every control, the contrast of the menu, the card and the panel, and what a screen reader gets
of a result. It ran 30,000 generated texts and edits through the suggestions and the edits, and
40 odd addresses. 18 findings, none of them severe. It found two fixes of round 1 half done.

**Fixed**

1. **The note for `-slav*` said that the word is searched, and it found nothing** (from round
   1): a word with a wildcard or a `~` is searched as written, with its sign. The sign is taken
   off the word now, for every kind of word; a number keeps it (`-5`).
2. **A query with more than fifty plain words could not be searched**: the server refuses more
   than fifty words with variants, and the page asked variants for all of them. A pasted
   sentence gave "This search could not be run" with a "Try again" that could not work. The
   first fifty words get their variants; the manual says so.
3. **The number of results was probably not said after a new search** (from round 1): the line
   came onto the page with its text, which many screen readers don't say. There is one status
   now that is always on the page, and gets its text when a search is done. The filters no
   longer each say "No values for these results."
4. **Forced colours**: the open tab, the chosen order and size of a page, the box of a filter
   and a pill had no mark left; the histogram was nearly gone. Each has a rule for forced
   colours now. Looked at in a screenshot; no test.
5. **`date=1700` in an address broke the page**: the results and two filters failed, with a
   "Try again" that could not work. A period that is not `from:to` with the earlier year first
   is no filter now.
6. **A query with an error was still searched by the Date filter** (from round 1), and the
   filters kept the counts of the search before. The Date filter is empty without a search,
   which also takes away a request that every page made: the histogram of everything, before
   that of the search.
7. **The test for "a query with an error is not searched" could not fail.** It counts the
   requests now, and expects none.
8. **No test that an error of the server is shown at once.** There is one: one request, the
   message within two seconds.
9. **At 400% zoom the card of a pill was cut off**; it scrolls. **At 320 px the orders were
   cut off**; they go on two lines (changes the last point of decision 228).
10. **A pasted address found nothing**: its `//` was a regular expression of nothing. Two
    slashes with nothing between them are ignored, with a notice.
11. **The focus of the search bar** was a border of one pixel, as on hover; it has the ring of
    the other controls. **The type in the card of a pill** was 4.2 to 1; it is 5.7 to 1.
12. A comment said that Shift with an arrow does not tick a row; onto a row that is not ticked
    it does, as extending a selection does. The comment follows.

**Answered, not changed**

- **Escape before the list of suggestions is there clears the bar**, and Tab with the list open
  searches. Both are as built and tested in tasks 4 and 5 (Escape clears; the first line of the
  list is the search as typed). Which of the two Escape does depends on whether the list is
  open, which a keyboard user sees and a screen reader user may not. Undo brings the text back;
  the manual says it. **A question for Lodewijk**: should Escape only close, and the ✕ clear?
- **A wildcard on a word with a hyphen** (`gouverneur-gen*`) finds nothing: the index has two
  words there. In the manual, with what to write instead.
- **The + of a filter value drops text that was typed and not searched**: it adds to the query
  of the address. In the manual; undo brings it back.
- **Tests with a time in them** (19 fixed waits; ten seconds measured with room up to 13 under
  the load of a complete run; an answer of the live server within two seconds): they test what
  a user waits for, on the live server. Left, and watched in the complete runs.
- `findLabels` asks for labels with a time limit and takes what it has when the time is over:
  a value whose label is missing is shown without it, not as an error.
- Outside the search: on arrival in the viewer from a snippet, and back, the focus is on the
  page and not on a part of it. For the dev team.

**Verdict of round 2 on the fixes of round 1**: the phrase for a word holds (the same counts for
words that the index keeps whole: `d'Engelse`, `1.000`, `E.E.`); the limits and rules of the bar
have no false alarms; the ticks as the selection of the tree hold for every way to press, also
with a concept in two places and thousands of rows; only a `TypeError` is retried, and a server
error never is one in the browser; the checks of a request refuse nothing that the page sends
(all 337,817 names of documents fit). Not read by either round: the code that places a hit on a
scan (`repeatedText.ts`, `calculateHtrOffsets.ts`, `scanOffsets.ts`), `conceptTree.ts`,
`conceptHierarchy.ts`, `describeValues.ts`, and most end-to-end files line by line.

### 230. Offline, the page waited without a word

Found after the two rounds, while writing down how to try the ten seconds: with the browser
offline a search stayed on "Loading…". TanStack Query does not send a request then; it waits
for the network (`networkMode: 'online'`, its default), so the time limit never started. The
queries of the search page and the lookup of the spelling variants are sent anyway now
(`networkMode: 'always'`): the request fails, is tried twice more, and after two seconds the
page says "This search could not be run. Check the query, or try again." What is given up: a
search that waited went on by itself when the network came back; now that takes "Try again".
A message is what the criterion asks, and a page that hangs looks broken. Test:
`requests.e2e.ts`, offline and back.

## After Lodewijk's review of task 12 (4 December 2026)

Lodewijk read pull request #25 and asked for three things, without a complete end-to-end run
for them, and for the content page to be brought up to date.

### 231. A note for `or`, `and` and `not` in small letters (answers decision 226)

Lodewijk: "Yes, note for small letter or and not." Read as all three operators; `and` is in,
because it does the same harm as the other two: `paard and zadel` also asks for the word *and*.

- **Where**: only where the word stands as the operator would: between two terms, and for `not`
  before a term. `or` by itself, at the end of a query, in quotes or as the value of a field is
  a word and gets no note. In any mix of capitals but all capitals (`Or`, `And`).
- **What**: a note, not an error: "“or” is searched as a word. For either of two terms, write
  OR in capitals." The word is still searched, as before: the texts have English too, and
  `translation:( … )` will.

### 232. "active" above the years of an organisation (adds to decision 211)

Lodewijk asked for it. The years of an organisation are, by the index definition
(`organization.yaml`), the periods in which the sources give it a type or a purpose: when it
shows in the archive, as for a person. Polities and conversions keep their years without a word.

### 233. The Conversions tab comes before the Concepts tab

Lodewijk asked to swap the two in the row of tabs. The order of the tabs is one list
(`searchTabs` of the router package); the tables of the manual follow it. The counts of the tabs
are asked in that order too.

### 234. The content page "Searching" is brought up to date (answers decision 225)

Lodewijk: update the draft. globalise-portal-content#68 follows `MANUAL.md` as it is after this
task.

Tests of this round: `queryLanguage.spec.ts` (the three notes, and where there is none),
`manual.spec.ts` (the three new rows of mistakes), `countTabs.spec.ts` (the order), and the
end-to-end files of the tabs, the result list, the layout, the search bar, the reading of a
query, the worked examples and the phone. No complete run, as he said.

## Small fixes after Lodewijk's test on a phone (5 December 2026)

Branch `search-vibe-13-small-fixes`. Lodewijk tests locally and comes back with more; the code
reviews, the screenshots and the pull request come at the end of the rounds, as he asked.

Upstream pull requests that touch this code, checked on 5 December: #192 (the globe of a
person's places) changes `packages/map/src/drawMap.ts` and `WorldMap.tsx`: it names the zoom
behaviour `zoomBehavior` and adds buttons to zoom; it has no pinch. The change here uses the
same name, so the two merge without a rewrite. #281 and #282 (the search guide) touch
`SearchField.module.css` and `Layout.tsx`; nothing of them is taken over. #289, #333 and #340
don't touch what changes here.

### 235. Two fingers zoom the globe

On a phone the globe could not be zoomed. `d3-drag` takes the touches before `d3-zoom` sees
them (it stops the event), so `d3-zoom` only ever got the wheel. The drag now zooms itself
while two fingers move apart or together (`handleDrag.ts`), around the place between the
fingers, within the limits of the zoom behaviour. When the drag ends, the zoom behaviour is
told the scale (`drawMap.ts`), so that the wheel goes on from there. When one of two fingers is
lifted, the other goes on from where it is: before, the globe jumped to the place between the
two.

This is a change in the dev team's `packages/map`, kept to those two files.

- **Not done**: a test. A pinch needs touch events with two points, which Playwright only has
  through the DevTools protocol of Chromium. Tried by hand that way (zooms in, back out to the
  smallest size, no jump, the wheel goes on); an end-to-end test of it comes with the review
  round.

### 236. On a phone a tab is its icon and its count (overwrites the phone part of decision 224)

Lodewijk: the row of tabs is too busy on a phone. Below 48rem a tab shows the icon of its type
and its count, four in a row (two in a column narrower than 20rem, where a count of six digits
does not fit in a quarter). The name stays in the tab for a screen reader, and the count has no
brackets there. My addition: on the selected tab the icon is as dark as the count, on every
width, because the light colours of some types (a conversion, a concept) could not be told from
the ground of a selected tab.

### 237. A conversion has the icon of its object card

`EntityTag` of the design package showed a conversion with the icon of a document; the badge of
its object card has `IconToll`. `EntityTag` now has that one too. This changes the dev team's
component (one line), so a link to a conversion in an object card has the icon too.

### 238. A date of a result is never broken; more room around the line above the list

On a phone the years of a result could break in the middle ("171" above "9"): the row breaks
its texts anywhere, and the dates were part of that. A date now stays whole and goes under the
badge when the line is too narrow. Not reproduced in Chromium at 390px, where it fitted; the
rule holds in every engine. And there is more room between the tabs, the line with the number
of results and the first result, on every width.

## The look of the viewer (5 December 2026)

Branch `search-vibe-14-viewer-look`, on top of the small fixes.

### 239. Why, and how it was chosen

Lodewijk: "I like how the search works now, but find that it looks so different from the
viewer that it links to": the search was black, the viewer has greys (#363636, #262626) and the
parchment #d2c1b1. He asked for three mock-ups first. They were a canvas with three steps:
(1) only the greys and the panels of the viewer, (2) that and the snippets on paper, (3) that
and the results as sheets of paper on parchment. He chose 3, for all tabs and the phone, and
named two things of the mock-ups to keep: the sans for the headings of the filters, and the
short place in the archive of a document.

### 240. The place of a document in the archive: the first level and the last (overwrites the line of decision 91 about it)

A document showed every level of its place in the archive on one line, each cut short. It now
shows the archive and the volume with "…" between them: `NL-HaNA 1.04.02 › … › 1389 1684 XXXX.
Achtste boek: …`. The pointer on the line shows all of it in a tooltip, as before, and a press
still opens all of it on as many lines as it takes: a finger and the keyboard have no tooltip.
On a phone the line stays the volume alone.

### 241. The frame, the colours and the fonts of the viewer

All colours are tokens of `@globalise/design`; nothing in the design package changes.

- **The frame.** The filters are a grey panel (`neutral-800`) against the left side, from the
  top of the page to its end, with a bar per filter as the sections of the viewer's sidebar
  ("Table of Contents"): `neutral-900`, 48px, the heading in the sans. The page no longer has a
  margin left and right, as the viewer has none. The bar, the tabs and what is said about the
  query are on `neutral-900`, the ground of the viewer's toolbars. The search bar starts 24px
  under the site header, where it was 64px.
- **The results** are sheets of paper (`parchment-50`, black text) on the parchment that the
  viewer has around a scan (`parchment-300`), which reaches from the filters to the edge of the
  screen (for how wide a result is, see decision 242). The snippets are lines on the paper with
  a line between them; the scan of a snippet is a label as that of the open scan in the viewer
  (`turquoise-800`, white). A marked word keeps the yellow of the viewer.
- **What is selected** is in the parchment: the open tab, the order, the page and the size of
  a page, the open item of the + menu. It was white.
- **The search bar** is a white field, as the fields of the viewer. The editor has its light
  theme (a dark cursor), and the parts of a query have the dark shades of the same colours
  (`mint-800`, `turquoise-700`, `vermilion-700`, `parchment-700`), each at least 4.5 to 1 on
  white. The list of suggestions and the card of a pill stay dark, as the menus of the viewer.
- **The pages** are under the parchment on the dark ground, as the bar under a scan.
- **Fonts.** The headings of the filters and of the + menu are in the sans (they were in the
  serif, decision 174): the viewer has no serif in its panels.
- **Greys that can be read.** A note on the panel of the filters is `neutral-300` (5.7 to 1 on
  `neutral-800`; `neutral-400` is 4.2 to 1), on paper `neutral-700`. A link is the turquoise on
  the dark ground and `turquoise-800` on paper.
- **Not taken from the mock-up**: an icon in the bar of every filter. The filters have no
  icons, and the tabs differ in which filters they have; left for a later round if wanted.
- **Kept as it was**: the height that a row of a ship keeps for its years, which come after the
  list (decision 217), so the sheets of that tab are higher than their text; the row under the
  bar that waits for the chips of the filters (decision 192).

### 242. A large screen: a wider panel, wider results, and the rest in the middle (overwrites the widths of decision 116)

Lodewijk, on the first version of decision 241: "on a large screen, there's a large area to the
right where nothing happens". He left the way to me (centre everything from the search bar
down, or scale everything), and then asked whether widening both the filters and the results
would work.

- **Wider results**: the bar, the tabs and a result are 88rem at most (`--results-width`), where
  they were 72rem. On a screen of 1920px they fill the room next to the filters.
- **A wider panel**: from 120rem (1920px) the panel of the filters is 26rem, where the sidebar
  of the viewer stops at 22rem. Long names of filters fit on one line.
- **The rest in the middle**: on a screen that is wider still, the bar, the tabs, the results
  and the pages are in the middle of the room next to the filters, with as much parchment left
  of the results as right of them (`--search-side`). Not wider than 88rem: a result is mostly
  single lines of text, and wider sheets would add empty paper, not content.
- **Not done: scaling.** Larger letters on a larger screen would make the search differ from
  the viewer and the rest of the portal on the same screen.

### 243. A snippet is longer, and has its hit in the middle

Lodewijk noticed that his hits were often at the end of a snippet, and asked whether that was
coincidence. It was not: of 179 snippets of six searches, 58% ended at their hit, with a median
of 99 characters before it and none after it.

- **Why.** The snippets were cut by the highlighter of Elasticsearch with its own settings:
  about 100 characters, from the start of a sentence. For a sentence longer than that it takes
  the text before the hit first and gives what is left to the text after it. These texts have
  few sentence breaks, so nothing was left. (How the highlighter does this is from what I know
  of it, not read in its source; the numbers fit it.)
- **`fragment_size: 200`** (Lodewijk: "I would actually like a longer snippet"). Tried first by
  itself: 45% of the same snippets still ended at their hit, now with 200 characters before it.
  A longer snippet finds the start of a sentence more often, but not often enough here.
- **The search cuts the snippets itself** (Lodewijk: "also center the hit; think of a method to
  account for snippets with multiple hits"). `documentSnippets` asks the index for all of the
  text of a document with every hit marked, in one request where it made two (the snippets, and
  the text to find their scans in), and `cutSnippets` cuts them:
  - a snippet is about 200 characters (`snippetSize`), with its hit in the middle;
  - hits that are close together are one snippet, in the middle of it as a group: every next
    hit that ends within half a snippet (100 characters) of the first. So a snippet with two
    hits has at least 50 characters around them;
  - a hit further on has a snippet of its own, with that hit in the middle;
  - no text is in two snippets: two snippets next to each other meet halfway between their
    hits, and what a snippet can't have on that side it has on the other, as at the start and
    the end of a document;
  - a snippet starts and ends at a word, and is a part of the text as it is: the viewer finds
    the hit of a snippet by its text.
  Measured on the same six searches afterwards: 1% of the snippets end at their hit (a hit at
  the end of its document), with a median of 91 characters before the first hit and 91 after
  the last.
- **What changes with it.** The number of snippets of a document ("3 of 6 snippets") counts
  these passages, which is not always the number that the index cut. The search of the list
  still counts the three snippets of the index to keep their room, so a result can show one
  snippet more or fewer than the room it kept.
- **Not done: the snippets of the translation.** They are still cut by the index, at 200
  characters. To cut them here the text of the translation is needed with the page that each
  part is on; the index has no translations yet, so there is nothing to try it on.
- **Risk.** Only what a snippet shows changes: not which documents are found, and not where a
  snippet opens (the scan of its first hit, as before). The request is not heavier: the text
  of the document was already fetched, and the hits were already all asked for.

### 244. The + menu is in the sans throughout (overwrites "the items as code" of decision 174)

Lodewijk asked for Noto Sans in all of the + menu. The items and the examples were in a
monospace font, as code; they are now in the font of the page, as everything around them.

### 245. A hit in a snippet is orange, as the hit that the viewer is on (overwrites the yellow of decision 153)

Lodewijk: the viewer uses #ff9632; if that is a colour of the palette, use it. It is:
`--search-hit-active` of the design package, the colour of the hit that the viewer is on. The
other hits of a document are yellow there (`--search-hit`), which the snippets had. A snippet
opens the viewer on its hit, so the word has the same colour before and after the click.

### 246. The server refuses a wildcard without letters too

Lodewijk asked whether a search for `*` can be prevented, and where.

- **The search bar** already refuses it ("Add letters to the wildcard, as in slav*.", decision
  34 and the table of mistakes in the manual), so the page never sends it.
- **The server functions of the app** take a query tree, not the text of the bar, and did not
  check it: a request written by hand could have a wildcard of `*` alone, or a prefix without
  letters, and the app would send it on, held only by the eight seconds of `searchTimeout`.
  The schema that every search request passes (`GlobaliseSearchStateSchema`) now refuses such
  a tree, wherever the wildcard is in it, with the rule of the parser (`isBareWildcard` of the
  searchfield package). `ship:*` and the like are no wildcard on the words of the text and
  pass.
- **Not solved here, and said to Lodewijk**: the search server itself answers requests without
  a login (a plain POST to `/documents/_search` works from any machine), so nothing in the
  app protects it. That needs the server closed to all but the app and other known clients, or
  limits in the proxy in front of it and a default search timeout on the cluster. Not
  `search.allow_expensive_queries: false`: that would stop our own wildcards, fuzzy terms and
  regular expressions. This is configuration of the search server, which is not in this repo.

### 247. The pinch on the globe has its test (answers "Not done" of decision 235)

`phone.e2e.ts` pinches the globe of the filters on a phone: two touches are sent through the
DevTools protocol of Chromium, which the tests run in. It reads the canvas: the globe covers
all of it after the fingers move apart, stays as it is when one finger is lifted, turns with
the finger that is left, and is whole again, and no smaller, after the fingers move together.
The test fails on the code before decision 235 (the globe stays at 78% of its canvas).

### 248. Review round 1 of the work of 5 December: an independent agent

Lodewijk asked for the reviews of task 12 on this work too: two rounds by an independent agent,
on unnecessary complexity, duplicated functionality, architectural inconsistencies, unhandled
edge cases, insufficient test coverage, changes outside the scope, and accessibility. Round 1
read the five commits on top of `search-vibe`, ran 200,000 generated texts through
`cutSnippets` and 60,000 generated queries through the parser and the request schema, pinched
the globe through the DevTools protocol, measured the page at seven widths and ran Lighthouse
(100 on a desktop and on a phone). No finding of high severity; nothing found in the cutting of
snippets itself.

Upstream pull requests for the look (the check that every task starts with, which decision 239
did not log): #281 and #282 (the search guide) change `SearchField.module.css`,
`SearchField.tsx` and `Layout.tsx`, which the look changes too; nothing of them is taken over,
and they will need merging by hand. #192 changes `packages/map` (see decision 235). No open
pull request restyles the search page or changes the snippets.

**Fixed**

1. **The server refused `\**`, which the bar takes** (the words that start with a star): the
   rule for a wildcard was put on the text before the `*` of a prefix, which is plain text. A
   prefix is refused only when it is empty. The tests of the schema now take the trees that
   the parser makes of a list of queries, where one test had a tree that the parser never
   makes.
2. **`/.*/` asked for every word, as `*` does**, and passed the bar and the server. A regular
   expression without a letter or a digit is an error in the bar now ("Add letters to the
   regular expression, as in /pa+rd/.") and is refused by the server (`isBareRegex`). This is a
   new rule in the bar, on top of what Lodewijk asked (decision 246): it is the same search by
   another way.
3. **The list jumped when the snippets came**: a result kept 34 px per snippet, and a snippet
   of 200 characters is 55 px on a wide screen and 117 px on a phone, so the results under it
   moved by 91 to 277 px. The room that is kept follows the width of the list of snippets
   (`.pending`), in lines. What still moves is the line that says how many snippets there are,
   which is not known before (28 px, as before this work).
4. **Between 768 and 900 px a result was cramped**: next to the filters the text of a snippet
   had 100 to 130 px, twelve lines or more. A result is laid out by the width of its list
   now, not of the screen: in a narrow list its badge and dates are above the title and the
   scan of a snippet above its text, as on a phone. (Found with finding 3.)
5. **The ring of a button of the white bar was 2.2 to 1**: the turquoise of the other rings,
   on white. It is the teal of the design there (7.5 to 1).
6. **On a phone narrower than 390 px the fourth order, "Inventory number", could not be seen
   or tapped**: it went to a second line that the group cut off. From before this work; the
   group is as high as its buttons now.
7. **At 320 px a count of six digits was cut ("337,8…")**: the rule for the narrowest phones
   did not hold at exactly 320 px. It holds below 21rem; the test that reads the tabs at every
   width allowed one pixel too many, and does not any more.
8. **A finger next to the globe made it jump** to another size: the drag read every finger on
   the screen. It reads the fingers on the globe itself.
9. **A snippet near the end of a document ran on into the copy that the index has of the
   ending.** `findTextRanges` says where that copy is, and `cutSnippets` does not enter it.
10. **Contrast**: the line around the search field of the filters (2.1 to 1 on the grey of the
    panel; now 3 to 1), and the wavy line under a warning in the bar (2.2 to 1 on white; a
    darker orange now).
11. **The snippets and the viewer did the same work twice** to place the hits of a document.
    `documentHits.server.ts` does it for both.
12. **The check of a request** walked the tree with a function that calls itself, which a tree
    of 5,000 levels breaks; it walks without that, and a tree that is too long is not read.
13. **Smaller**: the page number that is open has the colours of the system in forced colours;
    the search no longer loads Noto Serif; the paper, its surround and the teal are the
    tokens that the design package has for them (`--paper`, `--paper-surround`,
    `--interaction-teal`); "3 of 12,000+ snippets" lost its plus, because the count is exact
    now; a comment in the parser was in the wrong place; a test named the volume of today's
    first result.
14. **Docs**: the manual described the bar as grey with white words, and the place in the
    archive as every level; ARCHITECTURE.md did not have the pinch, the tabs of a phone or
    the check of a request.

**Left as it is**

- **`archive:""`** asks for every document with a description of its place in the archive, and
  a fuzzy term without letters can be written by hand. Both are cheap: one field with few
  values, and the words of one or two letters.
- **A regular expression with letters can still match every word** (`/[a-z]+/`). The rule is
  that of the wildcards: it stops the query that says nothing, not every broad one; the time
  limit of eight seconds is for those.
- **The order of the keyboard**: bar, "Expand words", the filters, the tabs, the results. The
  panel of the filters is at the top left now, so the eye meets it first; the bar is the
  start of the page for the keyboard, and stays that.
- **The name of the line with the place in the archive** has all levels, and the line shows
  two (Lighthouse: the name does not hold the visible text). The name is what a screen reader
  needs; from before this work in the same form.
- **Between 500 and 767 px a tab is an icon and a count**, though its name would fit: one rule
  for "a phone" (decision 236).
- **The globe is drawn twice at the end of a drag** (decision 235): one more quick drawing, for
  less code in the dev team's package.
- **The line "3 of 6 snippets"** still comes with the snippets (finding 3).

**Could not be checked**: Safari and Firefox (the tests run in Chromium), a real screen reader,
and snippets of the translation, which the index does not have.

### 249. Review round 2: the fixes of round 1, and what round 1 did not read

A second independent agent read the commit with the fixes of round 1 line by line, argued
against what round 1 left, and looked where round 1 had not: the viewer and the object cards
(for side effects of the shared packages), the quality of the tests, and what is left over. It
ran 150,000 generated queries through the bar and the server (they agree), 200,000 texts with
parts left out through `cutSnippets`, and measured twelve widths. One finding of high severity,
from the commit of the look, which round 1 and I had missed.

**Fixed**

1. **On a phone the button for the actions of the bar was white on white** (search, undo,
   redo, clear): a button of the design package is white, for a dark ground, and the bar is
   white since decision 241. It could be tapped and not seen. It is black on the bar now,
   with the teal ring. A test reads its colour.
2. **The ring of the + was on the dark page on three sides** after fix 5 of round 1 (2.0 to
   1): the + fills the end of the bar, so a ring around it is outside the bar. Its ring, and
   that of the button of a phone, is inside the button.
3. **A request nested 8,000 levels deep still broke the check** (fix 12 of round 1 moved it):
   what counts the length of a tree calls itself per level too. A tree of more than 200 levels
   is refused first, by the walk that has no such limit.
4. **The rule for a regular expression (fix 2 of round 1) was too strict and too loose.** "No
   letter or digit" refused `/=/`, `/-+/` and `/.*-.*/`, which say what to find, made an error
   of `12/-/1700`, which was a notice, and let `/.{0,}/` through. The rule is the twin of the
   wildcard's now: an expression of "any character" and how often alone (`.*`, `.+`, `.?`,
   `.{0,}`) is refused; one with anything else in it passes, as `*-*` does. The parser has
   its own tests of it.
5. **The room kept for snippets (fix 3 of round 1) was a line short** at some widths, and the
   line that says how many snippets there are came on top (28 px per document above the one
   being read). The lines follow the measured widths more closely, and a document that the
   list counted three snippets for keeps the room of that line too. Measured at fifteen
   widths from 320 to 1920 px: the result under the first stays where it is at twelve of
   them, and moves one line (20 px) at three, where the snippets of a document are not all
   as long. Tested at four widths.
6. **Fix 4 of round 1 changed more than it said**: with the layout by the width of the list,
   a result at 1024 px had the layout of a phone, and between 520 and 767 px the layout of a
   phone, which Lodewijk approved, changed. The rules are by the width of the screen again:
   the badge and the dates above the title below 61rem (a list under 36rem), the scan above
   the text of a snippet below 57.5rem (a list of snippets under 30rem). Below 48rem nothing
   differs from before this work; 1024 px is as it was.
7. **A snippet lost the last word of a document when the copy followed it without a space**
   (fix 9 of round 1): the start of the copy was taken for the middle of a word. The edge of
   a part that is left out is the edge of a word.
8. **Nothing tested that the snippets use the place of the copy.** `toDocumentSnippets` is
   the one function from the hits of a document to its snippets, with a test on a document
   whose ending the index has twice.
9. **Tests**: the test that opens a snippet finds it by its link, not by its place in a list
   that still grows; the test of "Show more" takes whichever document has more than three
   snippets today.
10. **Docs**: a function name that round 1 removed; "without letters" for a wildcard, which
    is not its rule.

**Left as it is**

- **The name of the line with the place in the archive** (Lighthouse: the name does not hold
  the visible text, an audit without weight; the score is 100). The reviewer disagrees with
  my reason in decision 248 and is right about it: I did not check that it failed before this
  work, and the "…" of decision 240 is not in the name. The fix is to keep every level in the
  line and hide the middle ones from the eye. Not done, because Lodewijk said of this line
  "don't touch it" after decision 240; proposed to him.
- **`/\w+/`, `/[^x]*/` and other expressions that match every word with something written in
  them** pass, as `*e*` does: the rule stops what says nothing, the time limit of eight
  seconds is for the rest (decision 34).
- **Two hits less than 100 characters apart on both sides of a short repeat** are one
  snippet, which then shows the repeat.
- **The fixed waits of the test of the pinch** (2.5 s until the globe has turned, as the other
  tests of the globe wait; 0.3 s after a finger is lifted). It passed in every run so far.
- **The wavy line under a warning is a mix of a token with black**, not a token: the palette
  has no dark orange.
- What decision 248 left, but for the first point above.

**Could not be checked**: as in round 1 (Safari, Firefox, a real phone, a screen reader, the
translation), and whether real documents have a copy at their end without a space before it.
The two Lighthouse tests fail on this machine while its screen is locked (no page is painted,
also not the home page, with the Chromium of the tests); with the system's Chrome the search
page scores 100.

### 250. The line with the place in the archive is named by what is in it

Overrides "Left" of decision 223 and the first point of "Left as it is" of decision 249.
Lodewijk agreed to the change of the markup (5 December), as the line stays as it looks.

- **The problem**: the button had a label (`aria-label`) with "Place in the archive: " and
  the whole path. What is read on it ("NL-HaNA 1.04.02 … 1389 …") is not in that label as it
  stands, which Lighthouse reports as `label-content-name-mismatch` (no weight in the score).
  It is for speech control, which finds a button by the text on it.
- **Now**: no label. The button holds "Place in the archive: " (not seen), and every level.
  The levels between the first and the last are hidden from the eye while the line is closed
  (1 px, clipped: `display: none` would take them out of the name too), and on a phone the
  first one as well. The "…" is not read out (`aria-hidden`). The sign between two levels is
  the `::before` of a level, read out as "› " (`content: '›' / '› '`), so the name is the same
  text as the label was.
- **Checked**: 18 pictures of the line (the first three results, closed and open, at 390,
  1024 and 1440 px) are the same before and after, pixel for pixel, and so are their boxes;
  the name of the button is the same string as before. Lighthouse: 100, the audit passes and
  no audit fails. The two Lighthouse tests pass again (the screen is on).
- **Tests**: the levels have `data-test="archive-level"`. The test of the line checks that a
  level between is not seen and is in the name, closed and open, and that the button has no
  label; a new test does so for a phone. The test of the order by inventory number reads the
  volume from the last level instead of from the label.
- **Could not be checked**: a speech control program and a screen reader themselves; an older
  browser without the second text of `content` shows no sign between the levels, as before.

### 251. No empty row and no line under the bar; room above "Add … to the search"

Two points of Lodewijk (5 December). Overrides, of decision 192, the room of the row of the
selected filters; the room of the line that reads the query stays.

- **The row of the selected filters takes room when a filter is selected.** It was 52 px
  high with a line under it, also when empty: the layout of the dev team (80 px with a line
  on `main`), kept so that the page did not move when a filter was ticked. Most searches have
  no filter, and then it was an empty band with a line between the reading of the query and
  "Expand words". Now the chips are right under the reading (8 px), and "Expand words" or the
  tabs 12 px under that. Without a filter the tabs are 56 px higher than they were.
- **The line is gone**: the reading, the chips and "Expand words" are three things said about
  one search, and the tabs start the results.
- **The cost**: the results move down 36 px when the first filter is ticked, and up when the
  last one is removed. The filters themselves do not move (their panel starts at the top of
  the page), so nothing moves under the pointer that ticks.
- **A tab without filters keeps the room while another tab has them** (`Selection.tsx`: an
  empty box as high as a chip). Every tab has its own filters, and without this the tabs
  would move under the pointer that goes from a tab with filters to one without: what
  decision 192 kept the room for. Not on a phone, which keeps no room there (decision 192);
  its row looks as it did, with and without a filter.
- **"Add 1700–1750 to the search"** under the years of the date filter has 12 px above it, as
  the years have above them. Its rule asked for 16 px since commit 76e92bd7, and
  never got it: the rule that takes the look of buttons away (`.search button`,
  `Search.module.css`) is stronger than one class. The same goes for its size and weight
  (12 px, bold), which are left out now: the button looks as Lodewijk knows it, in the size of
  the filter. The selector has the slider before the button, which makes it the stronger one.
- **Upstream**: PRs #281, #282 and #289 change `Layout.tsx` and `RangeFacet.tsx`; this is in
  the two style sheets only.
- **Tests**: `searchLayout.e2e.ts` (no room without a filter, the chips under the reading, no
  line; the tabs stay where they are between a tab with filters and one without),
  `facets.e2e.ts` (room above the button).

### 252. Two pull requests: the small fixes, and the look of the viewer on top of them

Lodewijk (5 December): "screenshots, push, PRs; do separate PRs for the earlier fixes and the
design update".

- **`search-vibe-13-small-fixes`** has the first round (decisions 235–238), and
  **`search-vibe-14-viewer-look`** was branched from it and has everything after. Both pull
  requests go into `search-vibe`. The second shows the commits of the first until that one is
  merged: the first is to be merged first. The history is as it was made; nothing is moved
  between the branches (CLAUDE.md: no rebase).
- **What the first lacks**: its decisions, the manual and the test of the pinch were written
  in the later rounds, on the second branch, and the fix for a finger next to the globe
  (decision 248) is there too. Its pull request says so.
- **The first branch was tested by itself**, in a worktree with its own dev server (port
  5187): `pnpm build` passes (1,411 unit tests). The complete end-to-end run found one test
  that this branch broke and did not update: the widths of the tabs took the name of a tab on
  a phone, one pixel wide for a screen reader, for a text that is cut short. The test has the
  text of the second branch now (commit 76eb4725). The run after that: 404 passed, 2 at their
  second try, 1 failed; all three are the test that opens a snippet in the viewer (decision
  10), which passes alone (three runs of its 25 queries) and which the second branch rewrote
  (decision 249, point 9). A first run, made while a second dev server and the screenshot
  scripts were busy, had six more failures that pass alone.
- **The two new commits of the first branch are merged into the second** (the screenshots and
  that test, which is the same text on both), so the second has no conflict once the first is
  merged.
- **Screenshots**: `docs/screenshots/task-13/` from the dev server of the first branch, and
  two from the morning of the work (the tabs before, the globe before and after a pinch);
  `docs/screenshots/task-14/` from the second, with the look before from the first.

### 253. Minor fixes after the merge of tasks 13 and 14: one branch, tested at the end

Lodewijk (6 December): "start a new branch for some new minor fixes … Do not run end to end
checks etc yet; I expect to share more fixes, which we can then test together."

- **Branch**: `search-vibe-15-minor-fixes`, from `search-vibe` at 731cc9a0 (pull requests #26
  and #27 merged; the image of that merge was published). The fixes are committed one by one;
  lint, the build and the end-to-end run come once, before the pull request.
- **Upstream** (checked 6 December): no open pull request touches `Facet.module.css` or
  `TermsFacet.tsx`. #289 (query expansion) changes `HierarchyFacet.tsx` and `RangeFacet.tsx`,
  not their frame.

### 254. On a phone a filter is as high as its values

Lodewijk (6 December): on a phone "Show more" was not shown properly in the filters and could
not be pressed.

- **Cause**: under 48rem a filter had a height of its own, at most `min(24rem, 45dvh)`
  (`Facet.module.css`, from the upstream layout in which every filter scrolled by itself). Ten
  values and the line under them need 377 px. On a phone with 664 px of screen 45dvh is
  299 px, so the list was pressed together: its last rows were drawn over "10 of 414 · Show
  more", and a press on the button went to a row.
- **Fix**: the height is gone. The panel of the filters scrolls (`.filter-list` in
  `Layout.module.css`), as the page does on a desktop, and a list gets longer with "Show
  more". The trees of concepts and of the archive are no longer cut off on a phone either.
- **Checked** by looking at the Ships tab at 390 × 664 in Chromium, before and after: the
  button is under the list, a press on it gives 40 values. No test yet (decision 253).

### 255. Four more fixes on a phone (Lodewijk, 7 December)

Lodewijk, with three screenshots of his phone: no overview of the applied filters while editing
them; the slider of the date can't be used and a tap on a bar does nothing; a filter can't be
scrolled after opening levels; the orders on two lines miss a border. "Don't do an end-to-end
run at the end yet."

1. **The chips of the selected filters are in the panel of the filters too**, in a bar at its
   end (`Layout.tsx`, `Selection` with `wraps`), with "Clear … filters". They do not scroll
   with the filters. In the panel they go on as many lines as they need, so that a long name is
   read whole; more than about four lines scroll in their own room (`min(8.5rem, 30dvh)`).
   First built at the top of the panel, under its heading: there the first chip pushed every
   value down by its height, so that a second tick, right after the first, was on another row
   (measured: 0 px now). Not chosen: a count on the button of the filters or on the heading of
   each filter, which say how many and not what.
2. **The panel had none of the colours and button rules of the search.** The library draws a
   modal outside the element of the page, and `--search-link`, `--search-muted` and the rule
   that takes the look of a browser button away were on that element. So in the panel "Add
   1650–1824 to the search" had the border of a browser button (his first screenshot), and
   "10 of 414" was not grey. Those rules are the class `theme` of `Search.module.css` now, which
   the page and the panel both have. `box-sizing: border-box` came with it, as on a desktop.
   The size of the text in the panel is as it was (16 px where a part sets none, not the 14 px
   of the page): that is no part of this fix.
3. **The slider.** A drag that starts on the thumb worked, also by touch; one that starts 10 px
   next to it did not, and the thumb was 14 px. For a coarse pointer (`pointer: coarse`, so a
   tablet too) a thumb is 20 px with 12 px of room around it that takes the finger (44 px), the
   track takes a tap in the 12 px around its line, and the years are 24 px under the track,
   outside the room of the thumbs. A tap under the line moves the nearest thumb there. A tap
   just above the line does not in Chromium: the browser gives a tap near something that can be
   pressed to that thing, and the bars are right above the line. Left so: the thumbs are what
   is dragged.
4. **A bar.** Its tooltip opened for the pointer and for the focus of the keyboard, which a
   finger has neither of. The histogram keeps which tooltip is open and hands it to the trigger
   of the library; a click on a bar opens it. It closes when another bar is pressed, when the
   focus leaves the bar (a tap elsewhere) and with Escape. With a mouse a click keeps the
   tooltip open, where it closed it before.
5. **Scrolling after opening levels** was the height of decision 254: the tree was cut off at
   `45dvh` and had no scrolling of its own. Checked now: with four levels of the archive open,
   a finger on the tree scrolls the panel.
6. **The orders on two lines.** The design package gives a toggle no right border and leaves it
   to the last of the group, which on two lines is not the last of the first line. Every order
   has its four borders now, lying over those of its neighbours, as the tabs have
   (`ResultsBar.module.css`).

- **Checked** in Chromium with touch (a Pixel 7 of 390 × 700, and 340 px wide for the orders),
  by looking and by measuring: drags on and next to a thumb, taps on a bar and around the line
  of the track, two ticks after each other and the × of a chip in the panel, a drag over the
  open tree; and the desktop page at 1280 px (the tooltip
  with the pointer, the keyboard and Escape). `tsc`, `eslint` and the unit tests of
  `packages/search` pass (1,095).
- **Not done**: end-to-end tests for decisions 254 and 255, and the complete run (decision 253).
- **Seen while checking**: the object indexes were changed in the meantime. The filters of the
  Ships, Persons, Places and Polities tabs fail with "Fielddata is disabled on [place] in
  [ship-objects]" and the like (`place`, `shipClassification`, `personStatus`,
  `placeClassification`, `polityType`, …). Lodewijk: "index has changed; working on that in
  another chat". Not touched here. The checks above were made on the Documents tab.
- **Seen, not changed**: the two fields of the years are 13 px in the panel and on the page
  (the size a browser gives a field); iOS zooms in on a field under 16 px that is tapped.
- **Known**: an opened level with thousands of values (the inventory numbers 1056–3986) makes
  the list of the filters that long, on a phone as on a desktop; the filters under it are far
  away until the level is closed.

### 256. The tests of decisions 254 and 255, the build, and a run that the changed data fails

Lodewijk (7 December): "Do the full build, end to end, then open PR."

- **Tests.** `phone.e2e.ts` has "the filters on a phone", by touch at 390 × 664: "Show more"
  is under its list and takes a tap; a finger on an open tree of the archive scrolls the panel
  on; the chips are in the panel, a new chip leaves the next value where it is, and the × of a
  chip takes the tick away; a drag that starts 10 px under a thumb of the date slider moves
  it, "Add … to the search" has no border, and a tapped bar shows its tooltip, one at a time.
  `searchLayout.e2e.ts` asks every order on two lines for its four borders. "Show more" is
  tested on the owners of the ships: the places of the ships do not load now (below).
- **Build**: `pnpm build` passes: 1,467 unit tests, the type check, lint (16 warnings, none
  new), the build of the app.
- **The complete end-to-end run** (423 tests, 1 hour 12 minutes): **324 passed, 99 failed**.
  The six tests of this branch passed. The run before it, of pull request #27 on 5 December,
  had 1 failure. Every failure of this run is in what the changed data no longer gives:
  - *The object indexes* (58): the filters of the object tabs are not there ("Fielddata is
    disabled on [place] in [ship-objects]", and so for the types, the statuses and the voyage
    places), the bar suggests document titles only, and the rows of persons, places, ships and
    polities miss their lines. `facets` 32, `suggestions` 13, `resultList` 6, `queryBuilder`
    4, `phone` 2 (the two tests of task 12 and 13, which tick a place of the ships and turn
    the globe), `resultTabs` 1. No failing test gets as far as code of this branch: the ones
    with chips stop at the tick of a value that is not listed.
  - *The viewer* (41): after a click on a snippet the viewer is on the scan, with "Error: No
    htr transcription" for scans and no hit marked; the translation does not load either.
    `snippets` 39 (one of them has no marked word in the snippet itself), `searchToViewer` 2.
    Upstream pull request #348 ("translation loading with
    new uri prefix", open) names a changed prefix of the addresses in the data; whether that
    is the cause for the transcriptions too is not checked.
  - Lodewijk saw both on the deployed site: "index has changed; working on that in another
    chat", and of the viewer "I noticed the issue online too; I can investigate with the dev
    team". Neither is touched in this branch.
  - *Not done*: the failing tests were not run on `search-vibe` without this branch. That
    they fail there too follows from their errors, not from a run.
- **To do after the data is back**: the complete run again, on this branch or on `search-vibe`
  after the merge.
- **Screenshots**: `docs/screenshots/task-15/`. The two of "Show more" are of 6 December,
  before the indexes changed.

### 257. Upstream #342 and #343 into `main` and `search-vibe`; the cause of "No htr transcription"

Lodewijk, 7 December, after the merge of pull request #28: "sync search-vibe and see what
upstream commits there are", then "Open the two sync PRs".

- **What upstream had**: 9 commits on its main that the fork did not have (5 without the
  merges), of two pull requests: #342 (content and design of the catalog) and #343 (an overview
  page of the thesaurus with its route and its entry in the navbar, a link back to it on
  concept cards, one palette for the cards of the overview pages). 16 files in `app`,
  `design`, `object-card` and `router`; nothing in `packages/search` uses them.
- **Two pull requests**, as on 3 December (decisions 97 and 136): #29 merges upstream main into
  `main`, and a second one merges that into `search-vibe`. Both were opened at once, so the
  second merges the branch of #29 and not `main` itself: the commits are the same, and #29 is
  to be merged first. No conflicts in either.
- **Checks**: `pnpm build` passes on both (407 unit tests on `main`, 1,467 on `search-vibe`;
  16 lint warnings, none new). Of the end-to-end tests the files of the page, its layout, the
  bar, the pill cards, accessibility and the phone were run on the merge into `search-vibe`:
  103 passed, 2 failed. The 2 are the phone tests that tick a place of the ships and turn the
  globe, which the changed object indexes fail (decision 256). The complete run was not done:
  it fails on the data now (decision 256), and waits for that.
- **Open upstream pull requests** that touch what we use: #348 (translation loading with the
  new prefix; approved) and #328 (fewer renders of the viewer; approved; it changes
  `searchToViewer.e2e.ts`, which we changed too).
- **"No htr transcription" is on globalise.nl too**, and its cause is the prefix of the
  addresses. The manifests now give their canvases as `https://id.globalise.nl/hdl:…/canvas:…`,
  and the code still makes them with `https://data.globalise.huygens.knaw.nl/hdl:…` (`idBase`
  in `common/src/uri/uriPatterns.ts`, which has the comment "future: https://id.globalise.nl/…").
  The viewer so finds no annotations for the canvas it asks for. The transcriptions themselves
  are there: the page of scan 1053/0004 has its `#page-htr` annotation. With `idBase` on the
  new prefix, tried on the dev server and put back, that scan shows its transcription. Tried on
  one scan only; the hits, the snippets and the other users of `idBase` (the records of the
  documents, the texts of the inventories, the object cards) were not looked at. Not changed
  here: it is upstream's code and Lodewijk takes it up with the dev team. No upstream commit
  since 1 December touches it, on any branch.

### 258. Upstream #348 into `main` and `search-vibe`

Lodewijk, 7 December: "Bring the newest upstream commits in please, then do a PR to merge with
search-vibe".

- **What upstream had**: 2 commits since decision 257, of pull request #348 (by the dev team):
  `findTranslation` in `packages/metadata` now finds the page of a canvas by the id of the canvas
  in `digitally_shown_by` (now `https://id.globalise.nl/…`), and no longer rebuilds a canvas id
  from the label of the image. Of our code only a comment in
  `packages/search/src/elasticsearch/pageTranslations.ts` names it; that file matches the
  translations to snippets by their text, not by canvas, and needs no change.
- **Two pull requests**, as in decision 257: #32 merges upstream main into `main`, and a second
  one merges the branch of #32 into `search-vibe`. #32 is to be merged first. No conflicts.
- **Checks**: `pnpm build` passes on both (408 unit tests on `main`); 16 lint warnings, none new.
  End-to-end tests were not run: the change is in the viewer's translation panel, which they do
  not cover, and the complete run waits for the data (decision 256).
- **Open upstream pull requests** that touch what we use:
  - #350 (BasLee, not yet reviewed): `idBase` on `https://id.globalise.nl/…`, the cause of
    "No htr transcription" found in decision 257. Once it is merged upstream it comes in with the
    next sync; nothing to do on our side before then.
  - #352 (BasLee, not yet reviewed): the end of a hit in the viewer is off when a document starts
    with whitespace; it prepends that whitespace, read with a script field, in
    `fetchAnnotatedText` of `packages/search/src/elasticsearch/highlightDocument.server.ts`.
    `search-vibe` rewrote much of that file (75 lines added, 23 removed against `main`), so the
    sync after #352 is merged will likely conflict there. To check then whether our version has
    the same offset problem, and to keep their fix.
  - #328 (approved) still changes `searchToViewer.e2e.ts`, as noted in decision 257.


## The new object indexes (7 December 2026)

Branch `search-vibe-16-new-indexes`, from `search-vibe` at 47b8a50d (pull request #33 merged).
Lodewijk: "make the search and the facets work with the new indices. Note that the places now
have a hierarchy of their own, use this to create the hierarchical facet. Also use the other
hierarchies in the indices. Report to me when you don't see a hierarchy in the concepts index.
Note that the documents index is still old."

### 259. Live indexes: the object indexes were built again, with hierarchies

Checked `/_cat/indices`, `/_cat/aliases` and the mappings on 7 December (Elasticsearch 9.5.7).
Against the snapshot of 2 December:

| Index | Built | Records | What changed |
| --- | --- | --- | --- |
| `documents` → `annotated-documents.2026.11.05` | 5 November | 337,817 | Nothing: the same 15 fields, no translation, 24 documents with a type |
| `person-objects` | 6 December | 728,921 → 729,248 | `place`, `personOccupation`, `personStatus`, `personIdentity`, `personRelation` and `personPolity` are `text` with `.tree` |
| `place-objects` | 6 December | 7,206 → 7,365 | `placeHierarchy` is gone; `place` and `placeClassification` are `text` with `.tree`; `placeCountry` is in the mapping (keyword, 7,021 places) |
| `ship-objects` | 6 December | 23,388 → 23,395 | `place`, `shipClassification`, `shipDeparture`, `shipArrival` are `text` with `.tree` |
| `organization-objects` | 6 December | 270 | `place` and `organizationClassification` (now in the mapping) are `text` with `.tree` |
| `polity-objects` | 6 December | 277 | `place`, `polityType`, `polityPolityClassification`, `polityDynastyClassification` are `text` with `.tree` |
| `conversion-objects` | 6 December | 2,068 | `place`, `conversionUnit`, `conversionCommodity` are `text` with `.tree` |
| `thesaurus-objects` | 7 December, 11:38 | 9,336 | New `conceptPath` (`text` with `.tree`); `conceptScheme` is `text` with `.tree` and filled |
| `persons` → `persons.2026.11.04` | 4 November | 729,245 | Nothing. The dev team calls it deprecated: `person-objects` replaces it (reference-data-pipeline#5) |

Not built again: `autocomplete` (not used since decision 56), `organisation-objects`, the empty
`voyage-objects` and `occurrence-objects`.

**What a field with a hierarchy holds now.** Each value is the way to a concept or place, from
broad to narrow, with `|` between the ids of the records in their index:
`thesaurus:a46f…|thesaurus:bac9…|thesaurus:165a…`, `place:NEW_ADMIN_1161|place:GLOB_479`. Before
it was the address of the concept or place alone. A record with a concept has every way to it:
*steward's mate* is below *steward* and below *mate*, and a person with it has both ways. The
field is `text`; its subfield `.tree` has every start of a way as a whole value (tokenizer
`path_hierarchy`, with fielddata). So a terms aggregation on `.tree` is every level with the
number of records at or below it, and a `term` on `.tree` is a level with all below it. An
aggregation on the field itself fails ("Fielddata is disabled"), which is what broke the
filters (decision 255).

| Field | Records | Levels | Top levels | Depth |
| --- | --- | --- | --- | --- |
| `place` of persons | 631,288 of 729,248 | 8,838 | 8,628 | 4 |
| `personOccupation` | 692,076 | 1,493 | 8 | 7 |
| `personStatus` | 710,813 | 1,583 | 14 | 7 |
| `personIdentity` | 5,989 | 109 | 9 | 7 |
| `personRelation` | 19,161 | 27 | 1 | 4 |
| `place` of places | 2,292 of 7,365 | 2,392 | 572 | 4 |
| `placeClassification` | 6,627 | 136 | 8 | 5 |
| `place` of ships | 22,182 of 23,395 | 499 | 290 | 3 |
| `shipClassification` | 9,502 | 79 | 1 | 4 |
| `conversionUnit` | 2,068 of 2,068 | 607 | 11 | 9 |
| `conceptPath` | 9,336 of 9,336 | 13,550 | 98 | 9 |

`personPolity` has names as ways of one level; `shipOwner`, `polityRuler`, `polityDynasty`,
`conceptCollection` and `placeCountry` are keywords as before.

**The concepts index has a hierarchy**: `conceptPath`, the ways to the concept itself, added on
7 December after the request in reference-data-pipeline#5. It starts at a top concept, not at a
concept scheme (decision 264).

### 260. Upstream pull requests that touch what this changes

Checked on 7 December. Upstream main is at #348, which `search-vibe` has. No open pull request
is about the object indexes or their facets: upstream searches the documents only.

- #289 (query expansion, of 26 November) changes `HierarchyFacet.tsx`, `elastic.server.ts`,
  `hierarchyFacetItems.server.ts` and `search.server.ts`, as noted in decision 253. This branch
  changes the first two as well: lines of the trees of concepts, which upstream does not have.
- #340 (configurable addresses) changes `client.server.ts`; #352 `highlightDocument.server.ts`.
  Neither is touched here.
- #350 sets `idBase` to `https://id.globalise.nl/…`. The cards of the values of the trees are
  read at `parseObjectCardSplat` of `@globalise/common`, which uses `idBase`: they follow it.
- `labels.server.ts` has the dev team's note that the labels of facet values are to come from
  the table `facet_value_titles` of `globalise.db` (decision 267).

### 261. The trees read the hierarchy from the index; the hierarchy file is gone

What decision 128 foresaw. A new facet type `recordTree` (records in their hierarchy: concepts,
places) replaces `concepts`:

- **One request** gives every level of a tree with its number: a terms aggregation on `.tree`.
  Before: the values, then the hierarchy of the thesaurus from a file, then a second request
  with every level as a filter on thousands of values.
- **A ticked level filters on its way** (`term` on `.tree`): one value. Before: every concept
  below the level that the field held, looked up first.
- **Gone**: `data/conceptHierarchy.json` (1.5 MB) and its script `hierarchy:build`,
  `conceptHierarchy.ts`, `conceptTree.ts`, `thesaurusRecords.ts`, `heldConcepts.ts` (what a
  field holds of the concepts, kept ten minutes), `storedFields.ts` (the runtime fields for
  `placeCountry` and `organizationClassification`, which are in the mapping now),
  `recordUris.ts`, `conceptFacetItems.server.ts`. 14 files, 986 lines with their tests.
- **New**: `hierarchy/paths.ts` (a way, its levels, the row of a level itself),
  `hierarchy/pathQueries.ts` (the queries), `hierarchy/recordTree.ts` (the tree of a facet),
  `elasticsearch/recordTreeFacetItems.server.ts`, `elasticsearch/findParents.ts`.
- **Every hierarchy of the indexes is a tree**: the places of the persons, ships, organisations,
  polities and conversions; the voyage places of a ship; "Part of" of the places; the types,
  occupations, statuses, identities, relations, units and commodities; and the concepts
  themselves. Lists stay: Owner, Ruler, Dynasty, Polity of a person, Country, Collection, and
  the concept schemes (decision 264).
- **The filters of the documents are as they were**: their index did not change. When it does,
  its ids will likely get `thesaurus:` too; the code that reads ways takes both forms
  (`toThesaurusId`).
- **A link with a filter of a tree from before 6 December no longer filters**: the values are
  other ways. The search is not public yet.

### 262. "Only this concept, not what is below it": the two queries of the dev team, and what works

The dev team answered the request for a keyword next to `.tree` (decision 134) with two
queries, and Lodewijk passed them on. Tried on *steward*
(`thesaurus:165a8310-c23a-4265-bb1b-0c661a62c09a`) in `personOccupation` of `person-objects`:
5,555 persons are a steward or something below it, 2,866 a steward's mate, and 2,877 are
recorded as steward itself.

| Query | Persons | What it is |
| --- | --- | --- |
| `term` on `.tree`, the way to steward | 5,555 | Steward and all below |
| `wildcard` on `.tree`, `*thesaurus:165a…` (theirs, "as the leaf of the tree") | 5,555 | The same: the way to steward is a start of the way to a steward's mate, and `.tree` has every start |
| `match` on the field (theirs, "anywhere in the tree") | 528,580 | Wrong: the id is split into its parts at the hyphens, and one part is enough for a match |
| `match_phrase` on the field | 5,555 | Anywhere in a way: this is the right form of the second query |
| `intervals` on `.tree`: the way to steward, not followed by a longer start | 2,877 | Steward itself |

So their query for the leaf does not find the leaf, and their `match` needs to be a phrase.
But no extra field is needed. The starts of one way are at consecutive positions in `.tree`
(`a`, `a|b`, `a|b|c` at 0, 1, 2), and the next value of a record starts a hundred further. A
level itself is its way with no longer start right after it:

```json
{ "intervals": { "personOccupation.tree": { "match": {
  "query": "<way>", "analyzer": "keyword",
  "filter": { "not_contained_by": { "all_of": { "ordered": true, "max_gaps": 0, "intervals": [
    { "match": { "query": "<way>", "analyzer": "keyword" } },
    { "prefix": { "prefix": "<way>|" } } ] } } } } } } }
```

- It is the filter of the row "… itself" (`itselfQuery`), and its number: a `filters`
  aggregation with one such query per level with levels below it. For all 729,248 persons and
  the 354 such levels of their occupations that takes 0.4 seconds; 233 of them are a value
  themselves.
- The prefix takes the 4,514 starts below the largest level of the thesaurus without an error.
- **A keyword with the whole ways would still be simpler and cheaper**: a `term` and a terms
  aggregation, in place of an interval per level. Not needed for launch.
- `match_phrase` on the field is how a `concept:` or `place:` pill finds the records of a tab
  (decision 266).

### 263. The first level of a tree is a list

The trees of concepts start at 1 to 14 levels. The trees of places do not: the persons name
8,628 places at the first level (8,275 of them are addresses at GeoNames, without a
hierarchy), the places 572, the ships 290. Whole, the tree of the persons would be about 1 MB
for every search of that tab (8,838 levels with their ways and labels; estimated, not built).

- **A tree of records is listed as a `terms` facet is**: ten rows of the first level, "Show
  more" for thirty more, the hundred with the most results at most, and the search field above
  the filters finds the others. Each row comes with all that is below it.
- **The server searches the tree**, as it does a list, also below the first level: `soldaat`
  finds *soldier* in the tree of occupations and opens the tree down to it.
- **A searched tree is a part of the tree, and the ticks know it.** The first version gave the
  page the found part as if it were all. The test of the row "… itself" found what that does:
  with `steward` searched, a tick on both rows below *steward* ticked every row that the page
  had of *ship's officers*, so the filter became that level (74,322 persons, not 5,555). An
  item with only a part of what is below it now says so (`partial`), and counts as more than
  its rows: it is ticked when it is selected itself.
- One component for a list and for such a tree (`ListFacet.tsx`, before `TermsFacet.tsx`); the
  trees of the documents keep their own (`HierarchyFacet.tsx`), with the whole tree in the
  browser.

### 264. The Concepts tab: the schemes are a list, the tree starts at the top concepts

The tree of the Concepts tab started at the concept schemes. `conceptPath` starts at a top
concept, and `conceptScheme` says which schemes a concept is in. The two do not make one tree:

- 1,266 of 9,336 concepts are in more than one scheme.
- A concept is often below the top concept of another scheme than its own: of the concepts of
  the scheme *Occupations*, 216 are below *form of address*, a top concept of *Person related
  concepts*. 15 of the 17 schemes have such concepts, under 1 to 23 top concepts of other schemes.

So a tree "scheme, then way" would show a scheme with parts of other schemes in it, and a tick
of a scheme would not be the sum of the rows below it. The tab has two filters now:

- **Concept scheme**: the 17 schemes as a list, each with the number of concepts that are in it,
  which is what the index says and what a tick filters on.
- **Broader concept**: the tree of `conceptPath`, with only the levels that have levels below
  them (the concepts themselves are the results): 90 top concepts, ten shown. A level has no
  row "… itself".

They narrow each other down: with a scheme ticked the tree has the levels of its concepts.
*To ask the dev team if wanted*: the way with its scheme in front (`scheme|top concept|…`), as
asked in reference-data-pipeline#5. It needs a rule for the concepts above.

### 265. Places: "Part of" is every related place; the row reads what a place is part of from other records

`place` of `place-objects` is, by `place.yaml`, every place that a place has a topographical
relation with (`$.is_topographical_subject_of[*].ascribes_place[*].id`), each as the way to
that place. The field that had only "falls within" (`place_hierarchy`) went out on 3 December
(decision 132). In 60 records, read from `id.globalise.nl`, the relations were: overlaps with
80, contains 48, falls within 46.

- **The filter "Part of" is the tree of `place.tree`**, as asked. It is mostly right: *Maluku ›
  Hila* has the three settlements of Hila. But a place is also listed under the places that it
  contains or overlaps: Hila itself is under its settlements, an island under its villages. 280
  of the 2,292 places with a value have a way through themselves to a place inside them.
- **The row of a place can't say "part of" from this field**: for Hila it read "part of Hila,
  Hila, Fort Amsterdam (Ambon), Maluku". A guess by the ids (a place is no part of
  `…_HUM_1` of itself) was right for 47 of the 60.
- **What a place is part of is the level above it in the ways to it**, and other records hold
  those ways: the settlements of Hila have `Maluku|Hila`. `findParents.ts` asks every object
  index with `place.tree` for the ways that end in the places of a page, in one request. For
  the 60 records the answer was the "falls within" of the record in all 60 (45 with a parent,
  15 without). 1,721 of the 7,365 places have such a way; the first hierarchy file of the dev
  team had 1,723 places (reference-data-pipeline#5).
- *For the dev team* (Lodewijk owns `place.yaml`): a hierarchy facet on the place itself
  (`$.id`), as `conceptPath` is for a concept. With it "Part of" is exact and the lookup can go.

### 266. Pills on the tabs with records: by the ways, without a lookup of what is below

- **A concept** (`concept:`, `profession:`, `status:`, `identity:`) is searched as a phrase in
  the fields with ways of the tab: `thesaurus:<id>` at any level, so the records with the
  concept or one below it. Before: every narrower concept from the hierarchy file, as far as
  the field held it. The Concepts tab is searched the same way, in `conceptPath`.
- **A place** (`place:`) is searched the same way in `place`, and for the ships also in
  `shipDeparture` and `shipArrival`: `place:GLOB2_894` or an address elsewhere of the place at
  any level. So `place:` now finds the records of the places **within** a place too, which it
  did not before. The field with the text has no capitals, so a place whose id is written in
  small letters (decision 268) is found as well.
- **Owners and rulers** are whole values, as before (`shipOwner`, `polityRuler`).
- **The polity of a person** is a name: a `term` on `personPolity.tree`, which has it whole.
- **The documents still need the concepts below a concept**: their text has a token per
  concept. They are read from `professionIdPaths` of the documents, and from `personStatus`
  and `personIdentity` of `person-objects`, where the index `persons` was used before.
- **The suggestions** read the hierarchy of the concepts from the same fields, and count the
  persons of a concept in `person-objects`. Their order of records counted the places of a
  record with `doc['place']`, which fails on a text field: that was why the bar suggested
  document titles only (decision 256). It counts `place.tree` now.

### 267. The labels come from the object indexes, not from `facet_value_titles`

The dev team made a table for the labels of the ids in the ways: `facet_value_titles` in
`globalise.db` (781,287 rows; the copy in `data/` has it). Not used:

- A level is the id of a record in its index (`place:GLOB2_894` is the document `place:GLOB2_894`
  of `place-objects`), so `findRecords`, which the lists use, finds it as it is. It also gives
  the other names of a record, by which the search field above the filters finds it, its
  coordinates for the globe, and its type for the pill. The table has one title.
- The search would need the database for its filters, where it now needs it for the snippets
  only. A deployment with an older database would have filters without labels.
- The table has no label that the indexes lack: of the levels without a record (decision 268)
  it knows one.

### 268. What the data has, for the dev team

Seen while building; nothing here is worked around.

- **Place ids in small letters**: 4,318 persons have a place as `place:glob_77`, where the record
  is `place:GLOB_77` (52 such ids). They are not in the hierarchy, and have no label, so they
  are not listed in the Place filter. A `place:` pill finds them (decision 266).
- **Levels without a record**: 7 of the ships (`place:GLOB2_1852`, `GLOB2_E_15`, `GLOB_BN_100`,
  …), 3 of the polities, 1 type of place (`thesaurus:851d29fa-…`, 12 places). A level without a
  label is left out, or shown by its id when a level below it has a label.
- **109 places of persons are addresses at Wikidata**, without a label anywhere: not listed.
- `polityType` and `polityPolityClassification` hold the same ways (16 polities).
- `place-objects` has 7,365 records, 7,364 with a label; `ship-objects` 23,395, 23,388 with one.

### 269. What else the new indexes changed: the names of rulers, the dates of the ships, regions without names

Found by the end-to-end tests and by looking at the tabs.

- **`related` is `text` now**, in every object index. The Polities tab finds a polity by the
  names of its rulers there: with a regular expression on whole values before, which finds
  nothing in a text field (`polity:"Arung Palakka"` found no polity). It is a phrase now, which
  is whole words as well.
- **The index has the dates of the voyages of a ship** (`ship.yaml`, decision 218): 22,545 of the
  23,395 ships have a date, where 1,425 had one. So the Date filter, `year:` and the orders by
  date of the Ships tab find most ships now: 2,413 ships for 1700–1710, where 124 before.
  Compared for 260 ships of six pages, with the lookup of the records (`activeYears`) held back
  and let through: 248 have the same years, 12 a later last year in their records (the
  *Naaldwijk*: 1680–1681 in the index, 1680–1688 by its record). So the lookup stays. The first
  comparison blocked nothing, by a mistake in the script, and found no difference; the tests
  that expected the *Meerhuizen* with 1714 from the index showed that.
- **The regions of the place hierarchy have no names in the index.** The 157 records
  `place:NEW_ADMIN_…` (*Central Java*, *Maluku*, *Western Cape*) have a label and an empty
  `title`, which is the field that names are searched in. So `place:"Central Java"` finds
  nothing, and the bar does not suggest a region. Their filter works, and so does its +: a pill
  finds a place by its id. `place.yaml` got the label in `title` on 6 December at 17:38
  (reference-data-pipeline `a85935f`), an hour after `place-objects` was built: the next build
  has it. Not worked around.
- **The lookups of `globalise.db`** are not touched: the snippets read it as before.

### 270. Tests, and what was checked

- **Unit tests**: 1,097 pass in `packages/search` (1,095 before: the tests of the removed files
  went, and those of `hierarchy/`, of `findParents` and of the ticks of a searched tree came).
- **Build**: `pnpm build` passes: 1,470 unit tests in the repository, the type check, lint (16
  warnings, none new), the build of the app.
- **Checks on the live indexes**, with scripts that are not in the repository: every hierarchy
  field of every object index (records, levels, depth, the form of the ids; the table of
  decision 259); whether every level has a record; the queries of decision 262; the schemes
  against the top concepts (decision 264); the relations of 60 place records (decision 265).
- **End-to-end**, against the dev server on the live indexes. The complete run: 426 tests, 380
  passed, 46 failed.
  - 41 are the viewer: after a click on a snippet it shows "No htr transcription", so no hit is
    marked (`snippets` 39, `searchToViewer` 2). The same 41 as in decision 256, with the cause
    of decision 257 (`idBase`, upstream #350, not merged yet). Not of this branch.
  - 5 were of this branch, and pass now: the order of what a place is part of, the two tests of
    the years of a ship (decision 269), a polity by the name of a ruler (decision 269), and one
    in the suggestions that ran while a source file was saved. The five files with those tests
    and with the filters were run again after the last change: 217 passed, 0 failed.
  - The filters: 70 tests, of which 8 are new or rewritten for the trees of the index (the
    places of the ships as a tree, a searched tree, "Part of", the two filters of the Concepts
    tab, a region added to the search).
- **Found by the tests, in this branch**: the ticks of a searched tree (decision 263), the chips
  of the concept schemes, which read "unknown" (the label lookup knew a scheme by its address
  only), a ticked level that left its list while the filters were searched, the card of a
  concept scheme.
- **Not done**: a run of the complete suite after the last fixes (the five files were run, the
  others were not touched by them); the content page "Searching" of the portal, which follows
  MANUAL.md.


## After Lodewijk's first look at the new filters (7 December 2026)

### 271. "Part of" is called "Place"

Lodewijk: "rename the Part of facet to simply 'Place'".

- The label of the tree of places on the Places tab is "Place", as the filter of places is called
  on every other tab. Its key in the url stays `places.part_of`: `places.place` is the place of
  a dot of the globe, the filter that is not listed.
- So the Places tab has two filters with this label, of which one is listed. A chip of either
  reads "Place: …": the places within Maluku, or the one place of a dot.
- It has no +, as before: `place:` on the Places tab is the place itself, and would find one
  record where the row says 141.
- What decision 265 says of the field still holds: it has every related place, not only the
  ones a place lies in.

### 272. The row "… itself": a question, with five mock-ups

Lodewijk finds the label "steward itself" a bit ugly: "Could we leave out the 'itself', or
replace it with an invisible character? Or would that be strange for users?"

Five wordings, drawn on the real page (`docs/screenshots/task-16/itself-row-options.png`):
A "steward itself" (now); B "steward", without a word; C "only steward"; D "steward" with a
quiet, slanted "only"; E a quiet "not further specified".

- **Without a word (B) is strange**, and an invisible character is the same to the eye: the tree
  has "steward 5,555" with "steward 2,877" right below it, which reads as a mistake; the chip
  above the results says "Occupation: steward" for two different filters; and a screen reader
  says the same name twice. An invisible character also can't be typed in the search field
  above the filters.
- **What is clumsy is the name twice in the same weight.** D and E keep the row told apart and
  make it quiet. "only" suggests persons with no other occupation, which is not what the row
  is: 188 persons are recorded as a steward and as a steward's mate, and are in both rows. "not
  further specified" says what it is, in the words that classifications use for it.
- **Advice**: E, with the chip "steward, not further specified". Not built: it waits for
  Lodewijk's choice.

### 273. The row of a level itself reads "not further specified" (answers decision 272)

Lodewijk, 7 December: "Go with E".

- **The row** under a level that is a value itself reads "not further specified", in the grey of
  a note and slanted (`ownLabel`; `FacetItem.itself`, `.itself` in `FacetTree.module.css`). It
  was "steward itself".
- **The chip** of the selected row is not under its level, so it has the name: "Occupation:
  steward, not further specified" (`toOwnLabel`).
- **The value in the url is as it was** (`…|`), and so are the filter and the number.
- **The search field above the filters** finds the row by its level, as before: a level with the
  text is kept with everything below it. "specified" finds every such row.
- **Not changed**: the row "Hila" of a place under "Hila" in the Place filter of the Places tab
  is no such row. Those are other records with the same name (decision 265).


## Upstream into `main` and `search-vibe` (7 December 2026, evening)

### 274. Upstream #346, #347, #350 and #352 into `main` and `search-vibe`

Lodewijk, 7 December: "Now bring recent changes into search-vibe", and during the work: "Nothing
should point to data.globalise.etc anymore. Use id.globalise.nl instead".

- **What upstream had** since decision 258: #346 (concepts keep all their sources), #347 (a link
  in the viewer's content warning), and #352 (hit offsets in the viewer when a document starts
  with whitespace), with #350 in it: `idBase` is now `https://id.globalise.nl/hdl:20.500.14722`.
  So the search too reads the records of the documents (`documentSnippets.server.ts`) and the
  texts of the inventories (`textOffsets.server.ts`) from `id.globalise.nl`; both answer there
  (tried: document `NL-HaNA_1.04.02_1968_0347-0350`, `inventory:1968.txt`).
- **Two pull requests**, as in decision 258: #35 merges upstream main into `main`, and a second
  one merges the branch of #35 into `search-vibe`. #35 is to be merged first.
- **A test that fails on upstream main**: `findTranslation.spec.ts` ("does not match an image
  label in place of a canvas id", from #348) built its "old host" canvas id with
  `createCanvasId`, which since #350 gives the new host. #35 removes the test rather than writing
  the old host out (Lodewijk: nothing points to `data.globalise` any more); "finds nothing when no
  page shows the canvas" covers an id that is not on the page. Upstream's CI only builds the
  image, so it does not catch failing tests.
- **The conflict in `highlightDocument.server.ts`: our version is kept, #352's fix is not taken
  over** (decision 258 meant to keep it). `search-vibe` already does what #352 does, in its own
  way: it asks the index for the text itself too, and `findHitsInText` moves the hits by the
  white space that the text starts with (since 3 December, with unit tests in
  `findHitsInText.spec.ts`). #352's script field would only add a second request for the same
  thing. The end-to-end tests `searchToViewer` and `snippets` pass (52).
- **`data.globalise.huygens.knaw.nl` in our code**: no code makes such an address any more. Two
  of our tests used it only as an example (`recordCard.spec.ts`, `activeYears.spec.ts`); they now
  use `id.globalise.nl`. `findLabels.spec.ts` keeps an old-host id on purpose: the `documents`
  index still gives its records ids on the old host (e.g. `id` of
  `NL-HaNA_1.04.02_1968_0347-0350`), and `findLabels` finds a record under either address.
  Outside `packages/search` the old host is still in upstream's files: tests in `common`,
  `manifest` and `object-card` (including the same tolerance in `referenceHit.spec.ts`), and the
  demo data of `diplomatic` and `map` (about 2,400 lines). Not changed here: they are the dev
  team's files, and every change there is a possible conflict at the next sync.
- **Checks**: `pnpm build` passes (1,469 unit tests on `search-vibe`, 407 on `main`); 16 lint
  warnings, none new.
- **Open upstream pull requests** that touch what we use:
  - #356 (BasLee): failed requests are no longer cached in `hierarchyFacetItems.server.ts`.
    `search-vibe` does this already with `cachePromise` (task 1). The sync after it is merged
    will conflict there; keep our version.
  - #340 (approved): configurable addresses of Elasticsearch and kweepeer, in
    `client.server.ts`, `selectTextRangeMappings.server.ts` and the query expansion.

## The feedback of the design colleague (7 December 2026, task 17)

Lodewijk, 7 December: "My design colleague gave feedback on the search design. Let's work on
this in one big task", with a list of points. One branch, `search-vibe-17-design-feedback`, and
one pull request. The decisions below follow his list.

### 275. Before the work: upstream pull requests and the live indexes

- **Indexes** (`/_cat/indices`, 7 December, evening): as in decision 259, but for `autocomplete`
  (771,951 documents, was 771,467). Nothing that this task uses changed.
- **Open upstream pull requests that touch what this changes:**
  - #192 (jonaschlegel, "Show person places on a globe"): rewrites `WorldMap.tsx` so that the
    card of a place is the shared popover card, which stays open while the pointer goes onto
    it. Decision 286 takes that direction, with the popover card as it is in the design
    package now, and without the rest of #192 (the controls, the keyboard, the list of places).
    The sync after #192 is merged will conflict in `WorldMap.tsx`: take upstream's, and keep
    `placeRadius`.
  - #358 (BasLee): the button of a facet's heading without `aria-label`. Our heading names what
    a press does ("Close Date"); not touched here.
  - #356 (BasLee): see decision 274. Not touched here.
  - #281 and #282 (jonaschlegel, the query guide): no change since decision 174.
- **Upstream `main`** (`f16887bd`) is in `search-vibe` already (decision 274).

### 276. The buttons are round again, and what is chosen is white (overwrites the straight corners of 4 December and "what is selected is in the parchment" of decision 241)

The feedback: "button should rounded after all; check the viewer for the exact specifications;
look especially at the Scan Text button: when inactive it becomes grey with a very thin white
outline; and this is segmented button", for the tabs, the order and the size of a page.

- **Measured in the viewer** ("Scan | Text", `ToggleGroup` of `@globalise/design`): corners of
  4px on the outside of the group; a line of 1px, white at 70%; a button that is not chosen
  white at 12% with text white at 65%, and at 18% under the pointer; the chosen one white with
  black text. "Scan | Text" is the regular size (40px, 14px text); the small size is 32px with
  12px text.
- **So**: the tabs, the order and the size of a page are that group as the design package
  draws it, in the small size (the feedback: "make them smaller"). The overrides for straight
  corners and for the parchment are gone. `--search-selected` is white, so the open item of the
  + menu and its button are white too.
- **A group that wraps.** The viewer's group is one line; the tabs and the order go on two
  lines on a phone. `Segmented.module.css` keeps the look there: the line around the group is
  the group's own border, with round corners, and the lines between the buttons are the ground
  of the group, which shows through gaps of 1px. The grey of a button is mixed into a colour of
  its own for that (`color-mix`, white 12% on `neutral-900`), which is the colour the viewer's
  button has on its bar.
- **Other buttons and fields**: the search bar, the search field of the filters and the items
  of the + menu have corners of 4px, as the fields and buttons of the viewer; the two ways of
  the card of a pill are a round group. Not round: the pills, the chips of the selected
  filters, the checkboxes and the labels of the scans, which are no buttons, and the panels and
  cards, which are straight in the viewer.
- **To go back to the parchment**: one variable, `--search-selected`, and the colour of
  `.toggle[data-selected]` in `Segmented.module.css`.

### 277. A tab: the open one with its name and its number, the others an icon and a rounded number

"the active tab should get an icon with text and exact count; the other ones just icon and
rounded count '(~ 3k)'".

- The open tab: icon, name, "(44,736)". Another tab: icon and "(~ 45k)". Below a thousand a
  number is not rounded ("(47)"); from a million on it has one decimal ("~ 1.2M"); a number
  that is exactly that has no "~" (`toRoundedCountText`, with unit tests). The dash and the
  question mark are as they were.
- **The name and the number itself are in a tooltip** of every tab, and the reason of a tab
  that can't search the query. A screen reader reads the name on every tab, as before.
- This is on every width, so it overwrites decision 236 (a phone had the icon and the exact
  number): the tabs of a phone are two rows now.

### 278. The frame: the bar over the full width, then the tabs, then the filters next to the results (overwrites the frame of decision 241)

"search bar and things that are related to it (explanation, query expansion) should fit the full
width; the filters and the entity tabs should go beneath", and "filter should go under entity
tabs icons; it should be clear that a filter only applies to one tab".

- From the top: the search bar; the line that reads the query and its problems; the notices and
  the query expansion; the tabs; and under the tabs the panel of the filters next to the
  results. The chips of the selected filters are under the tabs too, above the results.
- **The filters are in the panel of the open tab** (`TabPanel`), with the results. That is what
  they are, and it is needed: see ARCHITECTURE.md, "The frame of the page".
- The results are still in the middle of their column on a large screen (decision 242); the
  bar and the tabs are as wide as the page.

### 279. The search bar and the search field of the filters stay in view

"the search bars (the full width one and the filter one) should be sticky".

- **The bar** sticks to the top of the page, with what is about the text in it: the + menu,
  the line that reads the query, and its problems. The problems because a query with an error
  is not searched, and the message has to be where the bar is; the menu because it writes in
  the bar. The query expansion and the tabs scroll away.
- **The filters** are a panel that sticks under the bar and is as high as the rest of the
  screen at most. Its heading and its search field are at its top and stay there; the filters
  scroll under them, as the panels in the sidebar of the viewer do.
- This replaces `useStaysInView` (decision 138: the shorter of the filters and the results
  stayed in view), which is removed: the panel no longer scrolls with the page.
- A cost: on a screen that is not high, the bar with its line takes about 100px of every
  screen of results.

### 280. On a phone the filters come in from the left, and their button is in front of their search field (overwrites the place of the button in decision 224)

"on mobile, the filters bar should come in from the left; I guess I'd find it logical to also
move the button that expands it to the left (i.e. to the left of the filter search bar)".

- Under the tabs is a row with the button and, behind it, the search field of the filters. The
  row sticks under the search bar (decision 279).
- **The field in the row opens the panel**: it looks as the search field and is a button, which
  opens the panel with the real field ready to type in. Two fields with one text, one of them
  under a panel, would be one too many for the keyboard of a phone and for a screen reader.
- The open panel has the same row at its top, with the button that closes it. The panel slides
  in (not with "reduce motion").
- The button was next to the search bar. It is of the filters, which are of the open tab, so
  it is under the tabs now.

### 281. A filter scrolls in its own frame; "Show more" is gone (overwrites "Ten values, then Show more" of decision 102 and decision 254)

"remove 'show more' from facets; instead facets should have endless scroll, but only within a
fixed height container within the facet bar (cf the viewer sidebar)".

- The values of a filter are in a frame of at most 17rem (about eight values), or 45% of a low
  screen. A longer list scrolls in it. The list draws the rows in view (it did already), so it
  can be long.
- **A list holds 1,000 values** (`maxListedValues`, was 100, which "Show more" stopped at). The
  server counted and named every value of a facet already and sent the first hundred; it sends
  the first thousand now, about 80 kB for the longest. A facet with more values (the places of
  the persons: 6,312) says so under its list, and that the search field finds the others.
- On a phone too, where decision 254 made a filter as high as its values: that was for a list
  that was cut off above its "Show more". A list in a list that scrolls is harder to scroll
  with a finger; said in the pull request.

### 282. The pages of the results: the browser of the viewer's scans

"reuse component from viewer for the pagination in results", with a screenshot of the bar under
a scan: ⏮ ‹ Scan 4 of 2298 › ⏭.

- **The component itself**: `PrevNextInputBrowser` of `@globalise/manifest`, with "Page" for
  "Scan", between a button for the first page and one for the last, as
  `ManifestCanvasNavigation` has them. The number can be typed.
- **A new entry of the manifest package**, `@globalise/manifest/navigation`, exports it with
  `TooltipIconButton` and the class of its buttons. The main entry of that package is the whole
  viewer (OpenSeadragon and the rest), which the search page should not load.
- **Its look is repeated** in `Pagination.module.css`: the viewer's rules are for what is
  inside `.manifest-viewer`. A question for the dev team: move the component and its styles to
  `@globalise/design`, so that both pages use one set of rules?
- The page numbers "1 2 3 … 9" are gone, and `toShownPages` with them.
- The size of a page stays next to it, as a round group (decision 276).

### 283. The badge of a result is that of the catalog; the dates are from the left

"entity icons for in list of search results: use the exact design from catalog pages", and "dates
in results list aligned left (date begin / date end), also the '-', also 'active'".

- **Looked at** on globalise.nl/catalog: the lists of persons, places, organisations, polities,
  ships and conversions have `EntityTypeBadge` of `@globalise/object-card` (the tint of the
  type on dark, a line in its colour, the icon, the type in capitals). A result has that
  component. The catalog has no badge for a document, and no list of concepts: those two have
  the same badge of the design package (`EntityBadge`) with their own icon.
- The badge was in the full colour of its type, from the design of glob-portal-infomodel#158
  (decision 91). On the paper of a result the dark badge of the catalog stands out more.
- The badge, "active", the dates and the dash between them start at the left side.

### 284. Tooltips and cards are those of the viewer

"all the hovers should show an info card that is styled like in the viewer, so straight edges,
grey, etc." and "all the tooltip hovers should be correct hover style (cf viewer)".

- **No native tooltip is left** (`title`) but in the text of the search bar: a pill still has
  its type and its whole name in one, and an underlined part of a query its problem. The editor
  draws those inside the line of the bar, which cuts off what is drawn outside it, so a tooltip
  of our own does not fit there. A click on a pill opens its card, which has the same; the
  problems are also under the bar. What else had one has the tooltip of the design package
  (`Tooltip`: grey, straight corners), which the viewer has on its buttons: a tab, the
  place of a document in the archive, the explanation of "Expand words", the headings of the +
  menu, the values of its tree, "dynamic" and "static", and the › of a suggestion (in the list
  of the editor, with CSS: the editor has no components).
- `Hint.tsx` is that tooltip for what is no control. It opens for a pointer only; what it says
  is also in the name or the description of the element, as before.
- **The bars of the date**: the same tooltip, a size larger (the feedback: "make this also
  slightly bigger"), with the years, the number of results and what a click does.
- The cards of a value of a filter, of a pill and of a place on the globe were the viewer's
  cards already (`EntityPreviewCard`).

### 285. The date: grey bars, and a click on a bar selects its years

"maybe also (double?) click on a bar in the date facet to select that date period" and "use grey
color instead of parchment as the bar fill color".

- The bars are `neutral-300`. They were the parchment of decision 241.
- **One click**, not two: a double click is found by nobody, and a single click did nothing
  but open the tooltip. Enter or Space on a bar does the same. On a phone a tap selects the
  years; the tooltip was how a finger read a bar, and the chip and the two fields now say what
  was tapped.

### 286. The globe: the card of a place is the viewer's, and leads to the full card

"map: make spacing of preview card when you hover over a place like in the viewer? also: make
it a 'real' place small object card from where you can click to the big object card".

- `WorldMap` (`@globalise/map`) showed what `renderPopoverPlace` gives in a popover that
  followed the pointer and closed when the pointer left the dot, so nothing in it could be
  clicked. It now shows it in the attached popover card of the design package, which the viewer
  has on its tags: 8px under (or above) its anchor, and open while the pointer is on the dot
  or on the card. The anchor is where the pointer came onto the place, 24px high, so that the
  card is clear of the dot.
- `AttachedPopoverCard`, `usePopoverCardState` and `useAttachedHover` are exported from
  `@globalise/design` for this.
- The card of a place has its link to the full card (decision 137 left it out, because the
  card could not be reached).
- A click on the dot is still the filter.

### 287. The variants open under the middle of the bar; the AND that is not typed looks as one that is

"query expansion modal: more centred below the search bar" and "make the default AND styled in
the search bar (like OR etc)".

- The list of variants is anchored to its line, which is as wide as the bar, and opens under
  the middle of it. It was under its button, at the left.
- The "and" and "near" between two terms have the colour and the weight of a typed operator,
  in capitals. They were faint and slanted. They are still not part of the text: they can't be
  selected or copied. That they now look the same as what is typed is what was asked; a query
  that is copied has no AND where the bar shows one.

### 288. The + menu: a thing can be given up, and the suggestions open under the menu

"when you click, e.g. 'Person' … you cannot simply unselect it … add this. Also: the autocomplete
is often in the way of the + menu; think of a way to mitigate this".

- **A click on the open thing closes it**: its second level goes, and its field goes from the
  bar when it still waits for a value (`{ do: 'unfield' }`, a new edit of
  `@knaw-huc/searchfield`, with unit tests). A field that has a value is left: that is a query
  already.
- **The list of suggestions is under the menu** while the menu is open, and as high as the
  room under it. Considered and not done: closing the menu when the typing starts (the menu is
  for the next step too), and no suggestions while the menu is open (the menu says "pick a
  suggestion").

### 289. A filter and "add to search": four things that tell them apart

"we need a better distinction between filters & add filter term to search … add a hover to the +
signs in the filter that explains what clicking the + does … please also think of another way to
make the distinction between filter and add to search clearer".

1. **Where the filters are**: under the tabs, in a panel whose heading names the tab ("Filter
   persons", with the icon of the tab).
2. **A legend** under the search field of the filters, with the two controls as they look: the
   box "Tick a value to filter these persons", the + "adds it to the search bar, for every tab".
3. **A tooltip on every +**: "Add to the search bar. A term in the search bar searches every
   tab; a tick filters this tab only."
4. **The other way**: while the pointer or the focus is on a +, the + turns white, as the bar
   is, and **the search bar lights up**. It shows where the value goes before the click.

### 290. More suggestions: a longer list on demand, which scrolls

"the autocomplete gives a limited number of suggestions; can we make this scrollable so that a
user can find all suggestions?"

- A list had three suggestions per group, or ten after a field. Every suggestion costs a count
  of the documents it finds, and three times as many records are counted as are shown, so a
  long list for every key would be a heavy one.
- **"Show more suggestions"** is the last line of a list that can be longer. Picking it asks
  for lists three times as long (9 per group, 30 after a field), and once more for 27 and 90.
  The longer list takes the place of the shorter, and is selected at the line where that one
  ended. The list scrolls in the room under the bar.
- **A longer list is not the shorter one with more under it.** The records with the name are
  not ordered by how often they are found (the index does not know that); the ones that the
  reference data knows most about are counted, and of those the most found are shown
  (decision 60). A longer list counts three times as many, so a person who is found more can
  come in at the top: `person:jan` starts with Hendrik Jans (1,495 documents), and after "Show
  more" with Jan Hans (3,848).
- **Not all suggestions**: 90 after a field is where it stops (270 records counted). A name
  like "jan" has thousands of persons; typing more of the name is the way to the others, and
  the line says so.

### 291. Checks of task 17, and what the runs showed

- **`pnpm build` passes**: 1,469 unit tests (new: the rounded counts, the edit `unfield`, the
  longer lists of suggestions, the columns of the tabs on a phone; gone: those of
  `useStaysInView` and `toShownPages`), type-check,
  and lint with 16 warnings, none new.
- **End-to-end**: 440 tests. About sixty described the page as it was (the counts of the tabs,
  the page numbers, "Show more", where the parts are) and are rewritten; every point of the
  feedback has a test of its own, most of them in `searchLayout`, `resultTabs`, `facets`,
  `resultList`, `queryBuilder`, `suggestions` and `phone`. The last full run: 438 passed. The
  two that failed ("opens the full card of a value with the title of its small card", "counts
  a value for the query and the other facets") passed three times out of three on their own:
  they fail at times when all tests run at once against one development server.
- **Lighthouse** (accessibility, in the end-to-end tests): 90 or more on a desktop and on a
  phone, as before.
- **A development server that had served two full runs highlighted the wrong words in the
  viewer** (the snippet tests: "noppo,dieik" for "prins Eugenius"), until it was restarted; a
  second server on the same code was right all along. Nothing of the viewer or of the offsets
  is changed by this task, so this looks like something that the server keeps (the offsets of
  a text, or the text itself) going wrong under load. Not looked into further; noted for the
  dev team.
- **Found on the way**: `Tabs` of `react-aria-components` draws its children a second time, out
  of sight, to collect the tabs; a `Tree` (the values of a filter) can't be drawn there. So
  the filters are inside the panel of the tab. And the label of the person in
  `pillCard.e2e.ts` is "Hendricus Zwaardecroon" in the index now (was "Henricus").

## Lodewijk's comments on task 17 (7 December 2026, evening)

Four comments on the page as it then was. Two to build, two to advise on first ("No end to end
run necessary before we've discussed points 2 and 3").

### 292. The + of a value says what it adds

"can we make the + things in the filter bar interactive on hover? I.e. a text that explains
actually what will be added to the search when you click it."

- The tooltip of a + had one sentence for every value. It now starts with the term itself, as
  the search bar will show it: a pill with the icon and the colour of its type and the field
  that it is searched as ("Adds ⌖ Utrecht to the search bar, as place:"), or the text of a
  field with its value ("Adds year:1700-1710 to the search bar"). Then what it does: "It then
  searches every tab. A tick filters this tab only."
- The field matters: the + of *Voyage departure place: Texel* adds `place:`, and that of a
  unit `concept:` (MANUAL.md, "Add to search").

### 293. On a phone the tabs are two full rows (changes the rows of decision 277)

Lodewijk's screenshot: seven tabs on the first row and the eighth alone on the second, as wide
as the screen.

- The tabs filled a row with as many as fit, and the rest went to the next row and was
  stretched. They are now counted in columns: a tab is one column, the open tab two, and there
  are `toTabColumns` columns (five for the eight tabs), so that the tabs are 4 + 4 or 5 + 3 on
  two rows wherever the open tab is. A row with room left shares it among its tabs.
- The numbers have no brackets on a phone, as before decision 277: with them "(~ 729k)" does
  not fit in a column.
- On a phone of 360px or less the name of the open tab is cut short when its number is long
  ("Perso… 729,248"); its number is never cut.

### 294. Open: the room above the results, and the + menu with the suggestions

Lodewijk asked for advice on two points; nothing is built for them yet.

- **The room above the filters and the results** ("on a wide screen, can we put the expansion
  and the entity tabs next to each other?"). Options given: (a) the tabs and the line of the
  variants on one row; (b) the line of the variants on the row of the reading of the query,
  under the bar, which is about the query as it is; (c) the order of the results on the row of
  the tabs. Advice: (b) and (c) together.
- **The open + menu with the list of suggestions under it** ("a bit much"). Options given:
  (a) the menu folds to its second level while a value is typed; (b) the suggestions inside
  the menu, as the values of a tree are; (c) the menu closes while a value is typed. Advice: (a).

## Lodewijk's choices for the open points of decision 294 (7 December 2026, late evening)

Mock-ups of the advised options were made first, as drawings on a canvas (no code): the page as
it was, "b + c", and "a". Lodewijk: "yes, build both as drawn".

### 295. One line about the query, and the number and order of the results on the row of the tabs (answers decision 294; changes the rows of decisions 278 and 279)

- **The variants are at the end of the line that reads the query**, under the search bar. That
  line was already part of what sticks, so the variants can be switched from anywhere on the
  page. Their list opens under the middle of that line, which is as wide as the bar. On a tab
  without a reading the variants are still at the end of the line.
- **"1–10 of 7,650 documents" and the order are at the end of the row of the tabs.** The
  results draw them there (a portal into a place that the tabs keep), because only the results
  know their numbers. Where the row is too short for both (below about 1,340px with the four
  orders of the documents), they are on a row of their own under the tabs, at the right.
- The results start about 100px higher: two rows are gone.
- **On a phone neither moves**: the variants take three lines there, which is too much for a
  bar that stays, so they are under the bar and scroll away; the number and the order are
  above the list, under the row of the filters, as before.
- On another page of the results the view goes to the top of the list with the row of the tabs
  above it, under the bar (`scroll-margin-top`), so that the line that says which results
  these are is in view. The focus goes to the top of the list, as before.
- The wording of the line is unchanged ("Also searching variants of …"); the mock-up had the
  shorter "Variants of …". There is room for the longer one, and it says what happens.

### 296. The + menu folds while a value is typed (answers decision 294)

- As drawn: the five groups become one line, "Build a search" with the groups after it and the
  open thing marked ("Mentions › Person"); the second level stays; the line that explains an
  item is not shown; the suggestions are right under the menu. About 110px instead of about 380.
- **Only while the value of a field is typed** (`person:jan`), which is what was drawn. The
  first version folded at every key, and seven existing tests showed what that costs: after
  typing a word, AND and OR were a click further away. Words leave the menu as it is.
- **It unfolds by itself** when the value is done: a suggestion that is picked, or a value that
  is taken away. And with "Build a search". What the menu writes itself (a click on a field)
  never folds it.
- Whether a value is being typed is asked of the searchfield (`getTyping`, now exported), which
  the suggestions use for the same question.
- With the keyboard the folded menu has one stop, "Build a search", which unfolds it; the
  items of the second level are reached from the unfolded menu, as before.

### 297. Checks after decisions 292 to 296

- `pnpm build` passes: 1,469 unit tests, type-check, lint with 16 warnings, none new.
- **End-to-end, a full run on a freshly started server: 442 of 444 passed.** The two that
  failed were the same two as in the run of decision 291, and they failed in a full run only.
  Both are tests that were in a hurry, and both are made to wait for what they test:
  - "opens the full card of a value with the title of its small card" gave the page that
    opens after the click three seconds, and clicked again when it took longer, on a page
    that was leaving. The click no longer waits for the page; the next line does.
  - "counts a value for the query and the other facets" read the number of the first owner
    while the list of the owners could still be the one of the first of two places. It now
    compares the results with the number that the ticked owner has once the list is there.
  After that the whole file of the facets passed, its 75 tests side by side. There was no
  third full run.
- Seven tests of the + menu failed on the first version of the folding, which folded at every
  key: that is how decision 296 came to fold for a value only.
- The screenshots in `docs/screenshots/task-17/` are those of the page as it is now.

## The content of the portal (8 December 2026)

### 310. The content submodule moves to the latest `globalise-portal-content`

Lodewijk asked to pull in the new content. `content` pointed at `4c1fec5`, as on `main` and
upstream `main`; the content repo's `main` is 70 commits further, at `7d8bbca` (its #75). The
pin moves there, so the image of `search-vibe` builds the new pages (the container build checks
out the submodule at the pinned commit).

- Upstream, open pull requests that touch the content: #320 ("Update footer content links")
  moves the pin to `5370295`, an ancestor of `7d8bbca`, and brings `siteMap.ts` in line with
  `SITEMAP.md`. This change builds on it and leaves the footer to it: five pages of the footer's
  snapshot (`pages/about/project/…`) did not exist at the old pin either, and the footer shows
  no link for a page that is not there. #340 and #349 touch `packages/content`, not the pin.
- `pnpm content:build`: 78 of 78 pages (77 of 78 at the old pin), with two warnings for
  unresolved links in the content (`/search` on the Explore page, and a link to
  `technical_documentation.md` on Bias & limitations), for the content repo to fix.
- The draft "Searching" page (globalise-portal-content#68) is not merged, so it is not in.
- `pnpm build` passes: 1,469 unit tests, type-check, lint with 16 warnings, none new. The
  end-to-end tests open no content page (one checks the href `/content/searching` only) and
  were not run.
## Lodewijk's comments of 8 December 2026 (task 18)

Branch `search-vibe-18-scroll-and-small-screens`. GitHub Actions was back: the merge of pull
request #37 was built 12 minutes after it (19:45 UTC) and published `:search-vibe`.

### 298. Before the work

- Open upstream pull requests that touch `packages/search` or `packages/searchfield`: #358,
  #356, #340, #289, #282 and #281, as in decision 275, and #357 (BasLee, 7 December): every
  failed query and every promise that is rejected becomes a toast, in the `Popover` of the kind
  `warning` of the design package, and the viewer's own error message goes. It changes three
  lines of `Facet.tsx`. Decision 301 takes the same vermilion for the messages of the search;
  once #357 is in, a failed request of the search shows a toast as well as its message with
  "Try again" in place, and the sync then has to decide whether both stay.
  Upstream `main` gained #328 (the viewer); not brought in here.
- The indexes are not touched by this task.

### 299. The end of the filters could not be reached (changes the height of the panel of decision 279)

"scroll in the filters doesn't always work … currently you cannot get to the lower part of the bar".

- **The cause**: the panel was as high as the view under the search bar, which is right once
  it sticks. At the top of the page it starts lower, under the tabs, so its last 60px were
  under the screen, and 105px on a phone on its side. The page had to scroll to bring them up,
  the list did not hand its scrolling on to the page (`overscroll-behavior: contain`), and with
  few results the page had little to scroll.
- **Now** the panel is as high as the view has room from where the panel is
  (`utils/useTopInView.ts`): its end is at the end of the screen at every position of the
  page. And at the end of the list the page scrolls on.
- On a low screen the two lines that explain the box and the + are left out of the head of the
  panel, and the empty line under the bar is not kept: the filters need the room.

### 300. On a small screen the bars go away while the page scrolls down

"on my mobile in landscape … the sticky search takes up too much room => make it disappear when
you scroll down and reappear when you scroll up => also on mobile in portrait … the two sticky
bars".

- A small screen is one below 48rem wide (the phone layout) or below 34rem high (a phone on
  its side, which has the layout of a large screen). There the search bar and, upright, the
  row of the filters stick above the view while the page scrolls down, and come back when it
  scrolls up by 12px, at the top of the page, and when something is typed in the bar.
- The bar stays while the + menu is open. When it goes, the focus leaves it: the keyboard of a
  phone goes with it.
- On a phone on its side the panel of the filters gets the room of the bar.
- A large screen keeps the bar: there it is a small part of the view.

### 301. Small things

- **"+ Add 1700–1750 to the search"** under the date is in the size of the values of the
  other filters (12px; it was 14px).
- **"Tap an item"** in the + menu on a screen without a pointer (`hover: none`), for "Point at
  an item": a finger can't point without choosing.
- **The reading of the query and the variants are at one height.** They were lined up by
  their bottoms, and the variants have a checkbox that is higher than a line of text. Both are
  as high as the line now, with their text in its middle (within a pixel, measured).
- **A message of a request that failed is as an error in the viewer**: its text in vermilion
  (the viewer's `Popover` of the kind `warning`), and "Try again" a plain button of the design
  package, as the viewer's "Dismiss", with a thin line around it. It was white text with a
  turquoise link, which is the look of a link, not of an error. The shade is `vermilion-400`
  on the dark ground (the viewer's 500 is 4.0 to 1 on the grey of the filters) and
  `vermilion-700` on the paper of a result.

### 302. An error in Chrome in the + menu

"in Chrome I get an error when in the + menu I click for example place and then click for
example origin … it works just fine in Firefox and Safari".

- In Chrome `scrollIntoView()` returns a promise since this autumn. An effect of the menu,
  written as an arrow without a block, returned what the scrolling returns, and React takes
  what an effect returns for its clean-up: the next click called a promise as a function, and
  the page fell over. The effect is a block now. The bundled Chromium of the tests is older
  and did not have it; the installed Chrome showed it.
- A test gives the page a `scrollIntoView` that returns a promise; it fails without the fix.
- No other effect of the search returns a value; the viewer's effects of this form return
  nothing.

### 303. Asked for advice, not built: the order buttons, and downloads

- **The order of the results in less room.** Advice given: three buttons for the documents,
  "Relevance", one for the date that turns from oldest first to newest first when pressed
  again (with an arrow up or down), and "Inv. no."; the tabs with records get the first two.
  The design package has no sort icon; an arrow is a letter (↑ ↓). Relevance keeps its word:
  no icon says it.
- **Downloads.** Advice given on the result set of a tab as CSV or JSON, and, outside this
  work, on the scan, the text and the annotations of the viewer.

### 304. Checks of task 18, and a question about the number of snippets

- `pnpm build` passes: 1,469 unit tests, type-check, lint with 16 warnings, none new.
- **End-to-end, a full run: 448 of 449 passed.** The one that failed was right: on a tab
  without a reading of the query, and without words to expand, the tabs were 4px higher than
  on the Documents tab, because the line under the bar had lost its fixed height in the change
  of decision 301. The line has its height again with nothing on it; the test and the tests
  of the layout pass (42). No second full run.
- **"27 snippets" in the list and "Search hits 1 of 29" in the viewer** (Lodewijk, for
  `slav* banda`): both are right, and they count different things. A snippet is a passage of
  about 200 characters, and hits that are close together are in one snippet (decision 243);
  the viewer counts the marked words. In this document two snippets have two hits each
  ("slaven … slaven", "slaven … slavinnen"): 27 passages, 29 words. Checked by counting the
  marks in all 27 snippets. Not changed; the line under the snippets could say both
  ("27 snippets, 29 hits") if that is wanted.

## More from Lodewijk on 8 December (task 18, continued)

### 305. The line under the snippets says the number of hits too (answers decision 304)

"Yes, add the hit count to the search results."

- "3 of 27 snippets · 29 hits". The hits are the marked words of all snippets of the document,
  those that are not shown too: the number that the viewer steps through. The server counts
  them where it cuts the snippets. The pointer on the number says why the two differ.
- A document whose snippets are all shown has the line when it has more hits than snippets,
  so that the viewer's number is no surprise there either; with as many hits as snippets and
  nothing more to show, there is no line, as before.

### 306. Three small buttons for the order (answers decision 303)

"Implement the smaller order buttons; but we use this icon collection of Google … so please use
this for the arrow; look at all the other arrows and > < characters etc and use the same layout."

- **Relevance · Date · Inv. no.** The oldest and the newest first are one button: the first
  press sorts the oldest first, the next the newest first, and so on; from another order it
  starts with the oldest again. The group is 197px wide (was about 375) and is on one line on
  a phone of 320px. The url is as it was (`sort=oldest`, `newest`, `inventory`).
- **The arrow is a Material Symbol**, as the other icons of the design package (its README):
  `arrow_upward`, added there as `IconArrowUpward`. Up is the oldest first, and it turns to
  point down for the newest first. It is where a button of the viewer has its icon, before
  the word, in the 16px that the design package gives the icon of such a button.
- A tooltip says what the button does and what a second press does; "Inv. no." has "Inventory
  number: the order of the archive". For a screen reader the buttons are "Date, oldest
  first" or "Date, newest first", and "Inventory number".
- **The other arrows.** The values of the + menu's tree that open had a typed "›"; they have
  the arrow of the design package now (`ExpandCollapseIcon`), as the headings of the filters,
  "Show variants" and "Show 10 more". Left as typed: the "›" between the levels of a place in
  the archive, which is punctuation; the "›" of a suggestion that can be opened, which the
  editor draws; and the "+" signs, for which the design package has no icon.

### 307. The settlement of a document has the card of its place

"add a hover card for the settlement place that's mentioned in the documents result list … Use
the same hover card design as elsewhere."

- The index has the settlement of a document by its name alone ("Batavia"; 37 names). Which
  place it is, is in the record of the document: where it was made
  (`produced_by.took_place_at`). So the card reads the record of the document when it first
  opens, and then the record of that place: two requests, for the one document that is
  pointed at.
- The card is the one of the values of the filters and of the globe (`EntityPreviewCard`),
  with the link to the full card. The name has a dotted line under it, is a stop for the
  keyboard, and opens its card with a click, a tap or Enter too.
- A lookup of the name in the index of the places was not used: a name is not one place
  ("Batavia" is the town, the castle and the ship's namesake).

### 308. Checks

- `pnpm build` passes; unit tests, type-check, lint without new warnings.
- End-to-end: the tests of the result list, the layout and the + menu pass, with new tests for
  the number of hits (counted against the marked words and against the viewer), the order
  buttons and the card of a settlement. Then a full run: all 452 passed.
- Screenshots are in `docs/screenshots/task-18/`.

### 309. The plus signs are the Material plus too (answers "left as typed" of decision 306)

Lodewijk: "Yes, use material +."

- `IconAdd` (the Material Symbol `add`) is new in the design package. The search has it for
  every plus that is a sign: the button of the + menu in the search bar (which still turns
  into a cross while the menu is open), the "+" of a value of a filter, the line "Add
  1700–1750 to the search" of the date, and the legend above the filters.
- Still text: the "+" in a sentence ("Press + to see search options") and in a number of
  variants ("+29").
- No end-to-end run for this, as agreed; two assertions that looked for the typed sign are
  changed to the icon and were not run. Type-check, lint and the unit tests pass.

## Lodewijk's design comments of 8 December, afternoon (task 19)

"Couple of more small design things (start a new branch for this)": seven points, on the branch
`search-vibe-19-small-design-things`.

### 310. Open upstream pull requests

Checked before the work (8 December): #367 makes the title of a found document a link to the
viewer, in `Result.tsx`, `Results.tsx` and `Mention.tsx`; the search here has that since task
17, and this task does not change those lines, but a later merge of `main` will conflict there
(take ours, keep upstream's `viewerHref` helper if it is used elsewhere). #358 names the button
of a facet heading by its label alone, and #356 forgets a failed request for facet values: both
are one line in files that this task leaves alone, and merge cleanly. #357 (errors as toasts)
still overlaps the inline "Try again" messages, as noted in decision 302. #368 changes the
toolbar of the viewer, which the search does not use. Nothing to build on for these seven points.

### 311. The row of the tabs stays in view too

"change the scrolling behavior: both search bar and entity tabs / sort should remain sticky".

- The row of the tabs, with the number and the order of the results at its end, sticks under
  the search bar. The panel of the filters, and their row on a phone, stick under both. The
  page measures the row as it measures the bar (`--tabs-height`), and what is under it sticks
  at the sum (`--sticky-offset`).
- **A small screen**: the row hides and comes back with the bar (decision 299), so a phone that
  scrolls down still has the whole screen for the results. Scrolling up brings back the bar,
  the tabs and the row of the filters: about 240 of the 760px of a phone. On a phone the order
  is not in that row (it has no room there), so it is above the list, and scrolls with it.
- **A screen narrower than about 1,340px** has the number and the order under the tabs, so the
  row is two lines there: with the bar about 190px that stay.
- The room above the tabs (8px) was under what is between the bar and the tabs; it is in the
  row itself now. So the tabs are as far under the bar when the row sticks as when it does
  not, and nothing moves at the first scroll.
- Going to another page of the results scrolls to the top of the list under the bar and the
  row (and on a phone under the row of the filters).

### 312. An arrow for the inventory number, and how a number with a letter sorts

"add arrow up down also to inv. no. sorting options; how does this filter work with inv nos with
a letter appended (like xxxxA)?"

- **"Inv. no." is a button with an arrow, as "Date"**: the first press sorts the lowest number
  first (the order of the archive, arrow up), the next the highest first (arrow down). The url
  has `sort=inventory` as before, and `sort=inventory-desc` for the other way. Both buttons
  are one component now (`TwoWayToggle` in `ResultsBar.tsx`); the tooltip of "Date" starts
  with the word "Date" since.
- **A number with a letter.** The order is by the number that an inventory number starts with,
  as a number (so 1053 before 10000), then by the whole inventory number as text, then by the
  place of the document in its volume. So a volume with a letter comes right after its number
  and before the next: 1170, 1171A, 1171B, 1172; 1457A, 1457B, 1457C, 1458; 9524I, 9524II,
  9525 (checked in the index). The index has 6,906 volumes, of which 54 have a letter after
  the number; none has another form.
- The highest first is that whole order the other way round: 1172, 1171B, 1171A, 1170, and
  within a volume the last document first. A document without an inventory number would come
  last both ways; the index has none.

### 313. The settlement looks as a place in the viewer

"should be visually showing like the manifest viewer (cf the locations section in the inventory
section in the sidebar). we don't have this dotted lines. so change this in underlined and a
place icon."

- The settlement is a tag of a place of the design package (`EntityTag`, the `.entity-tag` that
  the sidebar of the viewer has for the locations of a document): its name underlined, with the
  icon of a place after it. The dotted line is gone. (Overrules the dotted line of decision 307;
  its card stays.)
- In the viewer the underline and the icon are the light green of a place, for a dark ground.
  A result is paper: there they have the colour of the line they are in, which reads on it.

### 314. "Show all" and "Show fewer" under the snippets

"show more / less under snippets: just do show all / show less (or show fewer?)"

- One press lists every snippet of the document, where it was ten and then fifty at a time.
  The other button was "Show fewer" already and stays that: snippets are counted.
- The server finds all hits of a document for any number of snippets, so this costs nothing
  more there. A page with thousands of lines would be slow, though: a press adds 500 at most,
  and the few documents with more left say "Show 500 more" (the longest document has some
  5,000 snippets for the most common word). My choice; say if it should be all, whatever the
  number.

### 315. Smaller points

- **The tooltip of a +** has the term without the icon of its type; it keeps the colour.
- **Room under the chips of the selected filters**: 12px, as above them, before the parchment
  of the results. On a phone the line with the number of results is under the chips and has
  that room.

### 316. A + for every filter

"I don't see + icons in all the filters; add those everywhere (except in the globe)". Five
kinds of values had none (decisions 114, 271 and the facets without a field). Each has one now:

- **A place outside the gazetteer** (Stockholm, 7,244 persons). It has no record, so its pill
  has its address at GeoNames as its id. That is how the records name it: the tabs with
  records find it by that address in the ways to their places. The documents have no id for
  it in the text, so there it is its name inside a tagged place, as a typed `place:Stockholm`.
  The card of the pill has its name alone. (Overrules decision 114, "has no +".)
- **"Place" on the Places tab.** A picked `place:` is on that tab the place with the places
  that have it in their ways (`place.tree`), the place itself first: as on every other tab,
  where a place is also the places within it, and what a row of the filter counts (Maluku:
  141, with Maluku). A typed `place:maluku` is searched in the names, as before. So picking
  Batavia from the suggestions on the Places tab now also lists the places of Batavia.
  (Overrules decision 271, "it has no +".)
- **Country, Concept scheme, Collection.** No field of the query language asked for them, and
  a + writes in the search bar. So three fields are new: `country:` (the places, by the name
  of the country as a whole value, whatever its capitals; a wildcard works), `scheme:` and
  `collection:` (the concepts; a picked one by its id in the index, a typed one by the words of
  its label, which are read from the thesaurus as the filter reads them). In the + menu
  `country:` is with Place and the other two with Concept.
- **A field that the documents can't search** is new with these: until now every field had a
  search for the documents. `search.documents` in the registry is optional, and
  `whyNotSearched` (moved from `indices/records/` to `indices/`) answers for the documents too.
  The Documents tab then shows "–" and "“country:” is about places, so this query is not
  searched in the documents.", and the line under the bar, which reads how the documents are
  searched, is empty.
- **Not done, on purpose.** The row "not further specified" has no +: no query asks for a
  concept without what is below it, and the + of the level above it adds the concept. The date
  has its + once a period is selected, as before: without one there are no years to add. The
  three new fields have no suggestions in the bar while typing (the country and the schemes
  are short lists; the filters have them).
- These fields are of little use by themselves: a tick does the same on their one tab. They
  are there because a + on every value was asked for; they do combine with the rest of the
  query (`country:Indonesia OR country:India`, `scheme:occupations koopman`).

### 317. Checks

- `pnpm build` passes: unit tests (1,489), type-check, lint without new warnings, build.
- End-to-end, a full run: 460 passed, 1 failed, of 461. The one that failed (a tick of a value
  of the archive that is under the fold of the filters, `searchUrl.e2e.ts`) passed in every
  later run: nine times alone and with another file. A test of the phone (a finger on the date
  slider) failed once in eight when it was repeated: it measured the slider while the panel of
  the filters was still sliding in, which it has done since task 17. The tests of the phone now
  wait until the panel is there; then 16 of 16 passed.
- A click that a test made on a + far down a list did nothing: the test runner scrolls the
  list, the panel and the page at once and presses in the same moment, and the list moved
  under the press. By hand (a wheel, then a press) it works at every screen height that was
  tried. The test finds its row with the search field of the filters instead.
- Screenshots are in `docs/screenshots/task-19/`.

### 318. The list of variants opens on the right

Lodewijk, during this task: "move the query expansion menu (when opened) to the right, where
the query expansion info is."

- The list of "Show variants" opens under the line that says which variants are searched, its
  right side at the end of that line, which is the end of the search bar. It was under the
  middle of the bar since the feedback of the design colleague (decision 287, "more centred
  below the search bar"); this overrules that.
- On a phone the line is as wide as the screen, and so is the list, as before.


## The security of the repo (8 December 2026)

Lodewijk: "Please improve the security of this repo. Look at globalise-research-portal and
globalise-mcp for how I want to have it: always PR with review needed, no force pushing, weekly
dependabot things."

### 319. A ruleset on main and search-vibe, and Dependabot against search-vibe

- Both repos of the dev team have a ruleset "protect main": no deletion, no force push, a PR
  with one approval, and the check `build` must pass. This fork had no rules at all. It now has
  the ruleset "protect main and search-vibe" with the same rules on both branches, because
  CLAUDE.md treats both alike (only through a PR). Two differences:
  - The only merge method is a merge commit, as the repo settings already allow (CLAUDE.md:
    commits must keep their ids).
  - Admins can bypass the rules only through a PR (the dev team's repos allow it always). So an
    admin can merge a PR without an approval, but cannot push or force-push to either branch.
- Turned on: Dependabot alerts, Dependabot security updates, secret scanning and push
  protection. The dev team's portal has the first three; push protection was added because it
  costs nothing on a public repo.
- `.github/dependabot.yml` is the same as upstream's (weekly, Monday 06:00), but it never ran:
  Dependabot does not run version updates on a fork until that is switched on, and it reads
  its config only from the default branch. Lodewijk chose to have the weekly PRs go to
  search-vibe, the branch that is deployed: PR #42 into main adds `target-branch:
  "search-vibe"`, and the change reaches search-vibe with the next main merge. The labels of
  those PRs (`dependencies`, `javascript`, `github-actions`, `docker`) were created.
- Open: switching on Dependabot version updates for the fork has to be done in the settings
  (Code security). Security updates always go against main, the default branch, so they make
  main differ from upstream; the alerts are the same as in upstream (same lockfile), and are
  best fixed there. When they were turned on, there were 31 open alerts in `pnpm-lock.yaml`
  (1 critical: `cross-spawn`; 11 high).


## Task 20: the query log (8 December 2026)

Lodewijk: "a plan for logging search queries that users enter via the search bar in the portal.
I don't want to log any data that may raise privacy concerns, but I hope just the query will be
okay. … the app is scaled in a portainer over 4 cores, so there can be simultaneous queries."
On the plan: "4 replicas on one host, SQLite, 12 months, add result count. I will read the logs
by logging into the server and downloading the db."

Upstream, before the task: no PR logs searches or visits. #340 (draft, "Read config.json")
moves `GLOBALISE_DB` into a `config.json` and changes `docker-compose.yaml`; #376 (error toasts)
changes `searchQueryOptions.ts`, which this task does not touch.

### 320. What is kept of a search, and when

- Kept: the text of the search bar, the tab, its number of results, and the time in UTC to the
  minute. The tab is there because a number of results says nothing without it (a query has
  thousands of documents and three ships); it says no more about the user than the query does.
- Not kept: the IP address, the browser, cookies, a session or visitor id, the referrer, the
  other parameters of the url (filters, order, page). Without them an entry can't be tied to a
  person or to the other searches of the same visit. The time is to the minute for the same
  reason.
- What is left is free text: someone could type their own name. A query is cut to 500
  characters, and entries are deleted after twelve months. Open: a sentence about this on the
  privacy or about page of the portal; MANUAL.md has it, under "What is kept of your searches".
- Logged from the browser, once the first page of results of a new query is there, and not by
  the server functions of the search: those run many times for one query (every page, order,
  filter, tab, count and facet), and the number of results is only known afterwards. A query
  that is not searched (an error, a tab that can't search it) is not logged.

### 321. SQLite, written by four processes at once

- The app already reads SQLite with `node:sqlite`, so no dependency was added. Each process has
  its own connection to one file, in WAL mode, with a busy timeout of a second, after which the
  entry is dropped: the search never waits for its log. Tested with four processes that write
  500 entries each at the same time: all 2,000 arrive.
- Each entry is written at once, not buffered as the plan proposed: one insert takes well under
  a millisecond, and nothing is lost when a container stops (an `exit` or `SIGTERM` handler
  would have to work with the shutdown of srvx).
- Its own file on its own writable volume (`./logs:/logs`), not `globalise.db`, which is
  mounted read-only and replaced with new data.
- Configured with `SEARCH_LOG_DB`, as `GLOBALISE_DB` is now; without it, nothing is logged
  (development, tests, CI). When #340 is merged, this becomes an optional property of its
  config.
- Limits, as the server function is public: 500 characters, 120 entries a minute per process,
  1 GB for the database.

### 322. Checks

- Unit tests of the store: what is kept, the 500 characters, the limit per minute, the twelve
  months, a full database, four processes at once (`queryLogStore.server.spec.ts`).
- End-to-end (`queryLog.e2e.ts`): one request for a new query, with its tab; none for the next
  page, the order, a filter or another tab; one for the next query; none for a query with an
  error. By hand, with `SEARCH_LOG_DB` set: the entries are in the database, and the command
  in ARCHITECTURE.md ("Reading it") copies it to one file.


## Upstream into search-vibe (8 December 2026, evening)

Lodewijk: "Bring new upstream commits (and the new content build, if possible) into this repo
through the 2 PR route (first into main, then into search-vibe)."

### 323. Upstream main up to e82e8f09, and the content at e6d5f1d

- PR #50 merges upstream `main` into the fork's `main`, without conflicts: #374 (content
  `e6d5f1d`), #367 (clickable titles of found documents), #357 (errors as toasts), #358 (the
  facet header button is named by its label), #356 (no caching of rejected facet promises), #354
  (scrolling to a page without a hit), #368 (manifest toolbar) and "allow indexing"
  (`robots.txt`). This PR merges that branch into search-vibe, with `main`'s own #42 and #44.
- The content comes with it: upstream moved the submodule to `e6d5f1d`, which has search-vibe's
  `7d8bbca` (decision 310) in it. The content repo's `main` is 11 commits further (`4fefe37`,
  with the accessibility page #78); that is left for a content PR of its own, as #39 was.
- Conflicts in `packages/search`. search-vibe had already done most of what upstream did, so its
  version is kept, and from upstream's only what is new:
  - `hierarchyFacetItems.server.ts`: `cachePromise` (task 1) forgets a rejected promise, as
    #356 does. Ours kept.
  - `Result.tsx`, `Results.tsx`, `Mention.tsx`: titles and snippets already open the viewer
    (`toViewerHref`, `toSnippetHref`). Ours kept, but a document's title now uses upstream's
    new `toDocumentHref` instead of the same two lines of our own. Upstream's `.titleLink` style
    is dropped: our `.title-link` already styles the title, with focus.
  - `Facet.tsx`: our `RequestErrorBoundary` is kept (it says the filter could not be loaded;
    upstream's `CatchBoundary` shows nothing). #358 is taken over: the header button is named by
    the facet's label only, and says whether it is open with `aria-expanded`, instead of "Close
    Place". Two end-to-end tests now look for the label and `aria-expanded`.
- Open: #357 shows a toast for every query that fails, so a failed search or filter is now
  reported twice, by the toast and by our message in its place. Upstream #376 (open) hides
  duplicate toasts and changes `searchQueryOptions.ts`; see what it does once merged.
- Open upstream PRs on `packages/search`: #379 (results with real data instead of the TODOs;
  search-vibe already shows dates, scans, settlement, archive levels and snippets, so keep ours
  when it comes), #376 (above), #340, #289, #282, #281 (known, decision 274 and earlier).

### 324. The content at the content repo's main (4fefe37)

- Lodewijk asked to move the content further than upstream, to the latest `main` of
  globalise-portal-content: `4fefe37`, 11 commits after `e6d5f1d`. In it: the accessibility
  statement (#78) and the cookie page (#79), both approved, the About, archive and footer pages
  approved for launch, and authors with full names (#80). The pages were there already, so the
  footer's `siteMap.ts` needs no change.
- In the same PR as the merge of main (decision 323), as a commit of its own. search-vibe's pin is
  now ahead of upstream's (`e6d5f1d`); the next upstream content update will be at or after it.

### 325. The viewer opens at the scan of a snippet again

- The merge also brings upstream #328 into search-vibe (its PR from main was never made after
  #40). In it, `ManifestViewer` no longer takes `initialCanvasId`: `useInitCanvases` starts at
  the canvas that `ManifestLoader` loaded the manifest at. The loader loads it once, as soon as
  the manifest is fetched, and that was before the highlights said where the hit is. So a
  snippet opened the first scan of its document: 8 of the 15 queries of "from a snippet to the
  viewer" failed (they pass on search-vibe without the merge).
- Fix in `ManifestPage`: the loader is rendered only when the hits are in (the spinner comes
  first), so it loads the manifest at the right canvas. Upstream has the same order, so a search
  hit that is not on the first scan of a document probably opens there too; not reported yet.
- With #357, a failed highlight request also gets a toast of its error, next to our "Search
  result could not be located" toast. The test of that message now looks for it by its text
  (decision 323: wait for upstream #376).
- The first full run of the end-to-end tests had 57 failures while DNS of `search.globalise.nl`
  failed on this machine; the rerun of those had these 4 left (and 1 flaky).


## Task 20, continued: the server and the code review (8 December 2026)

Decisions 326 to 328 were written on the branch of task 20 as 323 to 325, and the commits of
that branch call them so. They got these numbers when search-vibe was merged into the branch
(PR #49), as search-vibe had its own 323 to 325 by then, above.

### 326. The log folder on the server, where Docker runs rootless

- Setting up the stack (8 December 2026), `chown 1001:1001` on the folder of the log was not
  enough: the container could not write to it. Docker on the server runs rootless as
  `svc-docker` (host uid 1001), so root in the container is `svc-docker`, and the user of the
  app, uid 1001 in the container, is host uid 101000 (100000 from `/etc/subuid`, plus 1000).
  That uid got access with an ACL, the default ACL included, so that the `-wal` and `-shm`
  files that SQLite makes are writable too. ARCHITECTURE.md ("The query log") has both ways;
  this adds to decision 321, which assumed the uids of the container and the host are the same.

### 327. After the code review of the query log (PR #49)

A code review of the PR (8 December 2026) had nine findings. Lodewijk: "fix 1, 2 and 3 on the PR
branch; 4 and 5 I don't understand, please help. What to do about the nits?"

- Fixed, 1: a query could be logged with the number of results of the query before it. The
  logged text was `q` of the url, but the results are those of the search state of
  `FacetedSearch`, which follows the url in an effect, a render later. After the back button
  from `peper` to `paard`, `paard` was sent with the 64,150 documents of `peper` instead of
  its own 44,736. The query now comes from the search state too (`useSearchFacet`). This
  replaces "with `q` of the url" of decision 320; `queryLog.e2e.ts` has the back button.
- Fixed, 2: a database that was full never lost its old entries, as the delete only ran after
  an entry was written, and writing fails in a full database. The delete now runs before the
  entry and apart from it, and is tried again after a minute when it fails.
- Fixed, 3: a process that could not open the log once logged nothing until it was restarted.
  It now tries again at the first search after a minute, and closes a database that it could
  not set up. Opening a new file with several processes at once fails for all but one (see
  ARCHITECTURE.md, "Where"); the others lose the entries of that minute.
- Open, put to Lodewijk with an explanation: 4, that a log that is busy for a second holds up
  all requests of the process, as writing is synchronous; and 5, that the number of results is
  that of the query with the filters that are ticked, while the filters are not logged, so
  `results = 0` is not always a query that finds nothing.
- Open, the smaller ones: the same query after an emptied search bar is not logged again;
  entries above the limit per minute leave no trace; entries next to each other in a quiet
  hour can be read as one visit, against what decision 320 says; and `logs` is not in
  `.dockerignore`.

### 328. The open findings of the review: the wait, the filters and the smaller ones

Lodewijk, on the explanation and the advice of decision 327: "yes, 50 ms and the filter column,
plus the nits."

- A writer waits 50 ms for another, not a second (this replaces the second of decision 321).
  Writing is synchronous, so a process that waits answers nobody; a log that something keeps
  locked would hold up the searches of all users of that replica, a second at a time. The
  price: under the test of four processes that write 500 entries each at once, one run in six
  lost one of the 2,000, so that test now asks for more than 99%. Considered and not done:
  writing from a worker thread, which loses nothing and never waits, but is more code than
  this needs.
- `filtered` is kept: whether a filter of the tab was on, 1 or 0, not which one. The number of
  results is that with the filters, and a new query keeps them, so `results = 0` did not mean
  that the query finds nothing (`peper` has 64,150 documents, and 23,010 with one archive
  ticked). This changes decision 320, which kept nothing of the filters: a yes or no says no
  more about who searched than the number of results does. Considered and not done: logging
  the number without filters, which costs a second search for every query. Entries from
  before have null; an existing log gets the column when it is opened.
- The same query after the search bar was emptied is logged again: an empty bar ends the
  query, as another query does (`paard`, `peper`, `paard` was three entries already).
- A process says how many entries of a minute it dropped above the 120, in its output, at its
  first entry after that minute. Not in the database: that would be an entry for what the
  limit is there to keep out.
- Decision 320 said that an entry can't be tied to the other searches of the same visit. That
  is too strong: `id` goes up in the order of writing, so in a quiet hour entries next to
  each other are likely one visit, whatever the time is rounded to. What holds: nothing says
  who searched. MANUAL.md ("What is kept of your searches") now says so. The time stays to
  the minute; to the hour would hide when in the day people search, and change nothing here.
- `logs` is in `.dockerignore`. The image is built in CI, where there is no log, so this is
  for a build by hand on a machine that has one.
- Checks: unit tests for `filtered`, the column in a log from before, and the number of
  dropped entries; `queryLog.e2e.ts` for the filter and the emptied search bar (it fails
  without the reset). By hand with `SEARCH_LOG_DB`: the log of earlier today got the column,
  and `peper` with an archive ticked was written with 23,010 results and `filtered` 1.

## Task 20b: the MCP log (8 December 2026)

Lodewijk, in a session on the MCP server: "Can we keep some kind of logs of the MCP use? I'm just
interested in what people are querying and how much it is used; not collecting any data that
falls under GDPR." Then: "I do have access to the server where the search UI runs, not the one
where the MCP is", whether it would slow down the search of the portal, and "build it with
batching".

Upstream, before the task: #340 (draft, config.json) and the dependency bumps of #349 are the
open PRs that touch `packages/app/src/server.ts` or `packages/search/package.json`; neither
changes what this task changes. Branched from PR #49 (task 20), whose store this one shares;
after #49 was merged with decision 328, `search-vibe` was merged in (decision 330).

### 329. What is kept of a tool call, and where

- The MCP (mcp.globalise.nl) runs on another host, which Lodewijk has no access to: it can't
  write to `/data/globalise-research-portal/logs`. It posts its calls to the portal, which
  keeps them as it keeps the searches. The other way, moving the MCP container to this host,
  needs DNS and Traefik changes by others.
- Kept: the tool, its arguments, the number of results for the tools that count, whether it
  failed, how long it took, the version of the MCP, and the time to the minute. Not kept: who
  made the call. The portal only sees the MCP server as the sender. The arguments are free
  text, as the query of decision 320, and cut to 1,000 characters (a call has filters next to
  its terms).
- Batched: the MCP posts once a minute, so the portal gets at most one request a minute per MCP
  process, however busy the MCP is. Nothing is searched twice: the MCP searches Elasticsearch
  itself, and the portal only adds rows.
- Its own database (`MCP_LOG_DB`), so the public endpoint can't fill up the query log, and its
  own limits (decision 330). Not a server function: the MCP is not a browser of the portal, and
  the url of a server function is not meant to be called from outside. A plain route in
  `server.ts`, as the content assets have.
- Not in MANUAL.md: the users of the portal are not those of the MCP. The README of the MCP says
  what is kept.

### 330. The store of the query log, shared

- `logStore.server.ts` has what both logs need: WAL, the busy timeout, the limit per minute, the
  maximum size, the twelve months, opening again after a minute. `queryLogStore.server.ts`
  keeps its functions and messages; its tests pass unchanged.
- With decision 328 merged in, the shared store has its changes for both logs: the wait of 50
  ms, the warning with the number dropped in a minute, and a column that a log from before
  does not have is added when it is opened (`filtered`, in general: any column that can be
  null). A batch of the MCP log is written in a few milliseconds, well within one wait.
- An `add` takes several entries and writes them in one transaction, so a batch is kept whole
  or not at all; the limit per minute counts entries, not requests. When SQLite ends the
  transaction itself (a full database), it is not rolled back again, which would hide the error.
- The limits of the MCP log: 2,000 calls a minute per process (two batches of 1,000), 2 MB per
  batch, 1 GB in all.

### 331. Checks

- Unit tests (`mcpLog.server.spec.ts`): what is kept, the 1,000 characters, the time of the MCP
  and when it is not taken, what is refused (and that none of a refused batch is kept), the
  limit per minute, no log, the number dropped, and a batch that is written whole or not at all.
- By hand: the built app with `MCP_LOG_DB`, and the MCP of the branch `usage-log` with
  `GLOBALISE_PORTAL_BASE` set to it; three tool calls (search_documents, search_reference_data,
  a get_record that fails) arrive at its `SIGTERM` as three rows, with 10000, 540 and null
  results. The search page still answers.
- Before deploying: `MCP_LOG_DB=/logs/mcp-log.db` in the Portainer stack (the volume is there
  already), then the new image of the portal, then that of the MCP.


## Upstream into search-vibe (8 December 2026, late evening)

Lodewijk: "Bring all the new pr commits into search-vibe." The local `search-vibe` was 49 commits
behind (#43, #49, #51 and #52, merged that day) and was moved forward. Upstream `main` had two
pull requests more than the fork's `main`, which came in by the two PR route of decision 323.

### 332. Upstream main up to 8c48c912: the reading mode and the resolved dates

- PR #53 merges upstream `main` into the fork's `main`, without conflicts: #264 (the "layout
  elements" switch of the viewer is now the reading mode, kept in the document store as
  `isInReadingMode`; in reading mode the annotations on the scan are hidden, the layout markings
  are softer and the transcription does not react to hovering) and #361 (a date annotation
  shows its resolved timespan, in the locale). This PR merges that branch into search-vibe.
- **A lint error on upstream main**: #361 left out a trailing comma in `TimespanFormat.ts`, so
  `pnpm build` fails there. Upstream's CI only builds the image (decision 274). #53 fixes it in a
  commit of its own (`51f42e24`), so the merge commit is as upstream made it.
- **The content stays at `4fefe37`** (decision 324). Upstream #264 moved the submodule back from
  `e6d5f1d` (its own #374) to `5370295`, 45 commits earlier; that looks like an accident of the
  branch, and is not reported upstream yet. `main` follows upstream and has the older pin;
  search-vibe keeps its own. The content repo's `main` is at `7c99148` by now (#81, the privacy
  and MCP pages on the logs of tasks 20 and 20b); that is left for a content PR of its own.
- Conflicts: the content (above), and `packages/object-card/src/index.ts`, where both lines are
  kept: our `RelationValue` export and upstream's new `formatTimespan` export. Nothing in
  `packages/search` changed upstream, and search-vibe had not changed the viewer files of #264.
- **In reading mode the hit is no longer marked on the scan.** Before #264 the switch only hid
  the layout blocks on the scan; the search hits and the words stayed. Now `HighlightsOverlay`
  draws nothing in reading mode, the search hits included, and does not move the scan to the
  active hit. The transcription still marks the hits. The viewer opens outside reading mode, so
  from a snippet the hit is marked as before (`searchToViewer` passes). Left as upstream made
  it, as the viewer is the dev team's; a question for them whether hits should stay on the scan.
- Open upstream PRs near this code: #372 (the viewer opens at the scan of the hit: the manifest
  is loaded only when the hit's canvas is known; it changes `ManifestPage` and `ManifestLoader`,
  so it will conflict with our fix of decision 325, which can go then), #381 (fit the first scan
  to the width), #364 (hit navigator on a phone), #363, and on `packages/search` still #379 and
  #376 (decision 323), #340, #289, #282, #281.
- Checks: `pnpm build` (1,514 unit tests, type-check, lint with the same 16 warnings) and
  `pnpm content:build` (77 of 77 pages). End-to-end against the live index: 463 of 467 pass.
  Two were flaky and passed on their retry ("highlights the hit in the diplomatic view" and the
  snippet of `ethnicity:chinese`); the 29 tests from a snippet to the viewer then passed three
  times in a row. Two fail on this machine tonight, with and without the merge: the Lighthouse
  accessibility score of the search page, on a desktop and on a phone. Lighthouse's own headless
  Chrome reports that the page did not paint (`NO_FCP`), so there is no score to compare; the
  other five accessibility tests pass. To be run again when the machine is in use.

### 333. The Lighthouse tests pass on the merge

- Run again later that evening, at Lodewijk's request, on the branch of #54 with the merge
  commit of #53 in it: all seven accessibility tests pass, the two Lighthouse scores of the
  search page (desktop and phone, 90 or more) included. So the `NO_FCP` of decision 332 was the
  machine at that moment, as its failing without the merge suggested, and every end-to-end test
  has now passed on this merge.


## Task 21: the way back from the viewer (8 December 2026)

Lodewijk, after opening snippets in the viewer: "I want the transcription pane in the viewer to
be centred on the highlighted hit (currently you sometimes have to scroll down)", and "what does
the dev team have to integrate to create a back to search results button that goes back to the
snippet that was last clicked?" Then: an issue for the dev team for the first, and for the
second: build what is the search's, and an issue for the button in the viewer.

### 334. What was there: the viewer leaves a hit where it is, and the way back opens at the top

- **The hit in the text of the viewer**, measured with a script that clicks snippets of `rijst`,
  `peper` and `slaven` and reads where the active hit is in the text pane (0 is its top, 1 its
  bottom), on search-vibe with upstream main up to 8c48c912:

  | Text view | Window | Where the hit is |
  | --- | --- | --- |
  | Line by line | 1440 × 900 | the middle (0.52) in 6 of 12; the others at 0.19, 0.31, 0.67, 0.71, 0.87, 0.89 |
  | Line by line | 1280 × 620 | the middle (0.54) in 10 of 12; the others at 0.36 and 0.49 |
  | Diplomatic | 1440 × 900 | from 0.22 to 0.77 |
  | Diplomatic | 1280 × 620 | at the bottom edge (0.87 to 0.99) in 5 of 12 |

  Line by line: since upstream #354 (7 December) `useScrollToActiveHit` centres a hit only when
  its page is shown and the hit is not in view; a hit that is in view stays where it is. Before
  #354 it always centred (34 of 34 on a fast connection), but on a slow one 3 of 12 stayed at
  the top of the page; #354 is for another fault on a slow connection (the view ended on the
  page above the hit, with the hit not drawn). Diplomatic: `LazyDiplomaticCanvas`
  scrolls with `block: 'nearest'`, so a hit in view stays, and one out of view comes to the
  edge. A click on a hit on the scan does centre its line (`SegmentedLine`, `block: 'center'`),
  which is what Lodewijk wants for a snippet too. The viewer is the dev team's: an issue, not a
  change here.
- **The way back**, with the back button after a snippet on page 2 with "Show all" open: the
  search is the same (it is all in the url), but the list is at its top (the page is built
  again) and "Show all" is closed. The viewer keeps the query and the filters of the search
  (`searchHitQuery`), not its tab, page, order or size, and its url has none of it.
- Upstream, open: #379 and #289 change `Results.tsx`, #379 also `Result.tsx` and
  `DocumentResultContent.tsx` (decision 323: they will conflict when they are merged, in a few
  lines here too); #372 changes how the viewer opens (`ManifestPage`, `ManifestLoader`) and
  #364 the hit navigator on a phone. No issue or PR about a way back to the results, or about
  centring the hit.

### 335. The search remembers the result that was opened, and comes back to it once

- **What**: the address of the search, the name of the document, and for a snippet its place
  in the list and how many snippets were asked for. One value, in the session storage.
- **The session storage, and not the history of the browser.** The state of a history entry
  would be exact (this entry, this snippet), but the viewer can't read the entry before its
  own, and it replaces its own entry at every scan, so a button there would have nothing to go
  on. The session storage is read by both, is of one tab of the browser, and outlives a reload.
- **When the page comes back**: when the search page opens on the address that was remembered.
  So the back button, a link to that address (the button of the viewer) and a reload all do
  the same, and the button needs nothing but the address. A search that is typed again from
  the home page comes back to it too: it is the same list.
- **Once per visit.** The value is read when the page opens and dropped when it is shown. A
  list that is drawn again (the persons tab and back, a filter on and off) does not scroll: the
  page moving under someone who is working in it is worse than a list at its top.
- **The title too.** A document that is opened by its title replaces the snippet that was
  remembered; without that, the way back would lead to a snippet of an earlier document. The
  page comes back to the title then.
- **Only the document that was opened lists its snippets again.** Another document whose
  "Show all" was open shows three: the page comes back to one place.
- **Not the scroll position**: see ARCHITECTURE.md, "The way back from the viewer".
- **The address is written from the url parameters of the search**, not read from the address
  of the page. Found with a script: a snippet that is followed with the Enter key was
  remembered with the address of the viewer, as the press is handled after the router has
  moved on; with the pointer it was right. `toHref` of the router package writes it, when a
  result is opened and when the page compares, so the same search is the same text.
- Options that were not chosen: a "returning" flag that is set by the viewer (the search would
  depend on a change of the viewer), and asking the router where it came from (not tried: it
  depends on the moment at which the router updates its state, which it does not promise).

### 336. The mark: white, with a bar in the orange of the hit

- The snippet that the page comes back to is white, as what is selected on this page
  (decision 276), with a bar of 3 px before it in the orange of the hit that the
  viewer opened on. White alone is fainter than the parchment of the snippet under the
  pointer, which is where the pointer still is after the back button. A title has the bar.
- It is `aria-current` on the link, which the style is on, and the link has the focus, unless
  the focus is somewhere on the page already (the search bar of `/search#archive-search`).
- A new mark on the page, small and from what the page has; to be looked at by Lodewijk (the
  screenshot is in the PR).

### 337. For the dev team: the button, and the hit in the middle

- **The button in the viewer** is not built: the viewer is theirs. What it needs is exported:
  `getOpenedSearchHref(inventory)` of `@globalise/search`. The issue is drafted for Lodewijk,
  with the check that the router keeps leaving the scroll of the search alone.
- **The hit in the middle of the text pane**: an issue, drafted for Lodewijk, with the
  measurements of decision 334.
- Known, and left:
  - The snippet is near the middle, not exactly in it (0.42 to 0.5 of the page in the tests):
    the snippets of the documents above it come in after it, and one can be a line longer or
    shorter than its room.
  - A snippet that is opened in a new tab of the browser (Ctrl or ⌘ with the click) is
    remembered in the tab of the search: a reload of that tab comes back to it.
  - When the results have changed (a new index), the place can be that of another snippet of
    the document; when the document is no longer on the page, the list opens at its top.
  - The cookies page of the content says what the portal keeps in the browser; this value is
    not on it yet.
- Checks: `pnpm build` (1,530 unit tests, 16 of them new for what is stored; type-check; lint
  with the same 16 warnings). End-to-end against the live index: 474 of 474 pass, the 7 new
  ones of `openedResult` included (those also twice in a row). By hand in a script: a phone of
  390 px (the snippet is in the middle, the bar on the edge of the sheet), a reload, and a
  click with Ctrl or ⌘.
- **Not slower.** Lodewijk found the dev server slow while he tried it: the end-to-end tests
  were running against it. Timed on the idle server: a fresh load of the search to its first
  snippet 0.9 s, from a snippet to the hit in the viewer 2.2 to 2.5 s, and with the back button
  the results are drawn after 0.2 s and the snippet is marked 20 ms later. Coming back asks for
  nothing more than the snippets of the document that was opened.

### 338. The other tabs too, and the error messages of an object card

Lodewijk, after trying it: "So this works only for the documents? Not for the other tabs?" and
then: "implement it also for the other result tabs, in this PR".

- **Every tab comes back to the result that was opened.** A record is known by its id, as a
  document by its name; what is stored says `result` for both (decision 335 had `document`).
  `RecordResult` in Results.tsx does for the title of a record what `DocumentResult` does for
  that of a document, with the same hooks, mark and focus. Opening a record replaces a
  document that was remembered: one result is remembered, the one that was opened last.
- **"An error occured: NetworkError when attempting to fetch resource"** on an object card,
  which Lodewijk saw when he followed a result of another tab, is not of the search: the card
  shows it when it is opened by its address too. The card reads every link of a record to
  find its label (`fetchEntityResource` in the object-card package), also the link to the
  source on zotero.org, which a browser may not read from another site; and since upstream
  #357 every request that fails shows a message. The same on upstream main. The records have
  the labels of their Getty terms themselves (52 of 52 in a place, 20 of 20 in a ship), so
  nothing outside the portal has to be read. An issue for the dev team, drafted for Lodewijk.

### 339. The way back is offered wherever the reader is (overwrites the inventory number of decision 337)

Lodewijk: "what happens when you click a search result and then explore a few things and after
some clicks you hit 'back to search results': where do you go then?" And then: "drop the
inventory guard."

- **Where it leads**: to the search that the reader started from, at the result that was
  opened there. Only a click in the result list is remembered; other scans and hits, an entity
  in the viewer, the links of an object card write nothing. So it does not matter whether what
  was explored is in the results.
- **`getOpenedSearchHref()` has no inventory number any more.** In decision 337 it gave the
  address only while the viewer showed the inventory number of the document that was opened,
  against a link to an old search in a viewer that was reached in another way. That left out
  what exploring is: another inventory number, the viewer from a reference of an object card,
  a card itself. Now it gives the address whenever a result was opened from a search in this
  tab of the browser, so the dev team can offer the way back in the viewer and on the cards.
  What is given up: the link is also there in a viewer that is reached in another way later,
  and then leads to the search before that.
- **A test that went back too soon.** In the full end-to-end run the way back to a person and a
  place failed one time in three: the test went back as soon as the address was that of the
  card. Until the card is drawn the list is still on the page, and going back then leaves it
  as it is, where it was: nothing to come back to, so no mark. The tests now wait until the
  list is gone (40 of 40 in four runs). A first guess, that the list is drawn twice after
  arriving, was wrong, and the change for it was taken out again.
- Checks: `pnpm build` (1,528 unit tests; type-check; lint with the same 16 warnings).
  End-to-end against the live index: 477 of 477 pass, the 10 of `openedResult` included
  (those also four times in a row).


## Task 23: the logs write in a worker thread (9 December 2026)

A developer of the team, on the logs of tasks 20 and 20b: "You can't write to a SQLite db if we
scale horizontally, or this gets rather unstable. And if you do this 'synchronously', as you
write, that holds up the whole app." And: "such a public log API doesn't seem a good idea
either, as you can send it a billion messages if you mean harm." Lodewijk: "implement a worker
thread so that writing becomes asynchronous", and asked whether anything can be done about the
public endpoint without going to the server of the MCP.

Upstream, before the task: none of the open PRs of globalise-huygens/globalise-research-portal
touches `packages/search/src/queryLog` or `packages/app/src/server.ts`. PR #56 (task 22) is open
in this repo and has decisions up to 346; this task starts at 347.

### 347. Each log writes in a worker thread (overwrites the 50 ms of decision 328)

- **Synchronous writing is gone from the requests.** `node:sqlite` has only a synchronous API,
  so a process that waited for the log, or wrote to it, answered nobody meanwhile. Decision 328
  kept that wait at 50 ms and dropped the entry after it; writing itself, deleting the old
  entries and the WAL checkpoints had no limit. Now each log of a process has a worker thread
  that does all of that. A search, or a post of the MCP, hands its entries over and goes on.
- **The writer waits 5 seconds for another**, not 50 ms: it no longer holds up anyone. Four
  processes that write 500 entries each at once lose none now (the test asked for 99%).
- **The limit per minute is counted before the thread**, in the process, so that a log that is
  locked for long gets no more entries waiting for it than that limit lets through.
- **The worker gets its code as text**: the server is one Vite bundle, and Vite only bundles
  workers for the browser, so a file of its own would not be in `dist/server`. The writer is a
  function that uses nothing from outside (`createLogWriter`, `logWriter.server.ts`); checked in
  the built server. Considered and not done: a Vite entry of its own for the worker (more build
  configuration, for one file), and `module.stripTypeScriptTypes` on a TypeScript file read as
  text (experimental, with a warning at every start).
- **Opening is always "when possible"**: the writer opens the database at the first entry and
  tries again after a minute, so `openLogWhenPossible` and `openQueryLogWhenPossible` are gone;
  `openLog` and `openQueryLog` do it. A log has `flush()` (the tests, and `close()`).
- **What it costs**: an entry is in the database some milliseconds after the request, and what
  is still in the thread when a container stops is lost. Before, it was written before the
  answer.
- **Horizontal scaling is not solved by this.** The replicas still share one SQLite file, which
  needs a local disk: they must run on one host, as now (four replicas, decision 321). If the
  portal is to run on more than one host, the logs need one writer that the others post to
  (as the MCP posts to the portal), or a database server. That is put to the developer as a
  question: is it planned, and is there a place for logs already?

### 348. The public endpoint of the MCP log: open

- What it has now (decisions 329 and 330): 2 MB and 1,000 calls a batch, 2,000 calls a minute
  per process, 1 GB in all, twelve months. So a flood can't fill the disk or the query log, but
  it can push the calls of the MCP out of the minutes it floods, fill the MCP log with what it
  makes up, and make the portal read and check up to 2 MB per request.
- Only the sender can be told apart, and without the server of the MCP only by its address: the
  MCP (`mcp.globalise.nl`) is at 195.169.88.174, the portal at 195.169.122.131. A list of
  allowed addresses for `/api/mcp-log` in the proxy of the portal would need nothing on the MCP,
  if the MCP sends from that address and the proxy passes on the real address of the sender.
  Neither is known here. A shared secret (a header the MCP sends, an environment variable on
  both sides) is surer, but needs the server of the MCP. Put to Lodewijk; nothing changed yet.

### 349. Checks

- Unit tests: the tests of both logs now read after `flush()`. New: an entry added while
  another connection holds the write lock is not lost and does not wait (the lock is released by
  the thread of the test, which can only happen when `add` returned), and four processes lose
  none of their 2,000 entries (15 of 15 runs, with the machine at a load of 25). The database is
  made at the first entry, so a log without entries has no file, and that test now makes it with
  a first entry: four processes that make a new file at once lose the entries of all but one
  until the next minute, as ARCHITECTURE.md ("Where") says of new files.
- By hand, the built server (`node server.js`, port 5191) with `MCP_LOG_DB` and
  `SEARCH_LOG_DB`: a batch of two calls is kept; a batch posted while another process held the
  write lock for 2 seconds was answered in 1.2 ms (204), and its calls were in the database once
  the lock was released.
- `pnpm build`: 1,529 unit tests, type-check, lint with the same 16 warnings, the app build.
## Task 22: requests that the search server takes (9 December 2026)

Lodewijk, on 9 December: a tab that is opened without a search (`/search?tab=persons`,
`?tab=polities`) showed error messages with the HTML of an nginx error page, and filters without
values. The cause is on the search server (decision 340), which is not ours to repair, so he
agreed to a workaround in the app: the filters must work meanwhile. Not part of it, he said: a
readable text in the toast, which is `packages/app/src/useErrorToasts.ts` of the dev team.
Branch `search-vibe-22-request-size`, built in the worktree `../grp-experimental-request-size`
with its own dev server (port 5189), because other sessions were at work.

### 340. What was there: upstream, the indexes, and what the search server refuses

- **Upstream.** `main` is at 8c48c912, which search-vibe has (decision 332). Open PRs that touch
  this code: #376 (BasLee: a better message when the results can't be fetched, and no double
  toasts; `useErrorToasts.ts`, `toast.ts`, `searchQueryOptions.ts`), #340 (BasLee: the address of
  Elasticsearch from a config file; two lines of `client.server.ts`, next to the one line that
  this task adds there) and #379 (BasLee: the fields of a result; not touched here). None is
  about the size of requests. The toast is left to #376.
- **The indexes** are those of decision 259: the same indexes, aliases and numbers of records.
- **What the server refuses**, measured with requests of a chosen size to
  `https://search.globalise.nl/place-objects/_search`: nginx (1.31.6) answers a body that is too
  large with its own "500 Internal Server Error" page within some 50 ms, before Elasticsearch
  sees it. The size is that of the body as it is sent, so zipped for our client.

  | Request | Largest body that is taken |
  | --- | --- |
  | curl, HTTP/1.1 or HTTP/2, some 150 bytes of headers | 10,882 bytes |
  | with 300 bytes more of headers | 10,573 |
  | with 600 bytes more | 10,273 |
  | with 900 bytes more (the headers are over 1 kB) | 17,520 |
  | with 2,000 bytes more | 16,420 |
  | with 6,000 bytes more | 12,420 |
  | the headers first, the body 0.4 s later | 10,919 |
  | zipped, 10,406 bytes (16,043 unzipped) | taken |

  So headers and body together have some 11,000 bytes, or some 18,500 once the headers are over
  1 kB: the two sizes of the buffers in which nginx reads the headers, plus some 10,000 bytes
  for the body. That is what nginx does when it can keep a body in memory but can't write a
  larger one to its temporary file. **A guess, not confirmed** (no access to its log): the
  folder for those files (`client_body_temp_path`) is not writable for the user that nginx runs
  as, which fits a server that runs Docker rootless (decision 326 had the same kind of problem
  for the log folder). A body of 10,000 bytes is taken whatever the headers are; that is the
  number the app goes by. The comment in `client.server.ts` said 1 MB, which was measured on
  3 December (decision 123).
- **No other way in**: a body in chunks (`Transfer-Encoding: chunked`), HTTP/2 and the query in
  the address (`?source=`) are refused the same, or sooner.
- **What was too large**, from a log of every request of the client during the end-to-end
  tests. On search-vibe as it was, 57 of 477 failed, all of them for this. The third row is
  from the runs after the lookups were repaired: before, the page did not get that far.

  | Request | Largest, zipped | Why |
  | --- | --- | --- |
  | The records of the values of a filter (`findRecords`) | 60,985 bytes | 2,000 values in a request; the persons have 8,838 places, 1,583 levels of statuses, 1,493 of occupations |
  | The counts of the levels of a tree by themselves (`countItself`) | 11,672 | 300 levels in a request |
  | The counts of the tabs, with a group of concepts as a pill | 14,068 | The documents are searched for every concept below it, in their text |
  | The counts of the suggestions, with such groups among them | 25,339 | The same, for several suggestions in one request |

### 341. Requests that name many values are sent in parts that fit

- **By their size, not by a number of values.** `toRequestBatches(items, toRequest)`
  (`elasticsearch/requestSize.server.ts`) zips the request of the items as the client does, and
  divides them over as many requests as that size asks for, of 9,000 bytes at most: a tenth
  under what the server takes. A part that is still too large, because its items are larger
  than the others, is divided again. A fixed number (the plan had 400 values and 100 levels)
  is right for ids of one length only: the address of a place is three times the id of a
  concept, and zips to a third.
- **Where**: the records of values (`findRecords`: the 703 concepts of the statuses are four
  requests of 4,900 bytes), the counts of levels by themselves (`countItself`), and the
  searches of an `_msearch` (`searchTogether`: the counts of the tabs, and of the suggestions).
  The parts are sent at once, and their answers put together.
- **Dividing costs little**: 14 ms for the statuses, 42 ms for all 8,835 places of the persons
  when they are all asked for (decision 342 is why they are not). The records are kept ten
  minutes, as before.
- `recordIndexes`, the indexes in which a record is looked up, was written out in
  `findLabels.ts` and `findParents.ts`; it is one line of `fields/tabs.ts` now, and the new
  lookup of decision 342 uses it too.

### 342. A place at GeoNames without a record is not looked up

- The persons name 8,275 places by their address at GeoNames. 85 of those have a record in the
  gazetteer; the others are shown by their name at GeoNames (decision 114). All were looked up
  with every list of the Place filter and for the globe: 8,835 values, which would be 13
  requests now.
- **Which have a record is read from the index, not written in the file.** The plan was to let
  `places:build` write it into `geonamesPlaces.json`. But the records name their address at
  GeoNames as an `identifier`, so one request without values lists them all (1,518 addresses,
  7 ms): `getPlacesWithoutRecord` (`places/geonamesRecords.server.ts`), kept for an hour. That
  follows a new index by itself; the file would be wrong until someone runs the script with
  the 1.8 GB of GeoNames again, and a place that got a record would be shown without it.
- The Place filter of the persons now asks for the records of 645 values in one request of
  6,043 bytes. A list that is not whole (cut off, stopped, a shard that failed) is no list:
  then every value is looked up, as before.

### 343. A request that is still too large is not sent, and says so

- **One search can't be made smaller**: the top group of the occupations, *occupations by
  activity group*, on the Documents tab. The documents are searched for every occupation below
  it in their text (`personId:<id>`): 610 occupations, of which 535 are in the text of a
  document. An id is 16 bytes however it is zipped, so 535 of them are 12,018 bytes. The group
  below it in size (222 concepts, 5,044 bytes) fits. Tried and dropped: only the concepts that
  the text has (535 of 610, still too large), and the ways of the documents alone
  (`professionIdPaths` finds 313,218 documents, but 817 others have such an occupation in their
  text only, and `status:` has no such field).
- **The client does not send it.** `SizedConnection` (`sizedConnection.server.ts`), the
  connection of the Elasticsearch client, fails a request with a body of more than 10,000
  bytes with `RequestTooLargeError`. Its message is one of the messages for the user
  (`searchMessages.ts`): "This search is too large for the search server. Pick a narrower
  concept, or search with fewer words or spelling variants." So the result list and the
  filters say that, where they showed the HTML of nginx. It also holds for what nobody
  measured: a request that grows over the size later fails with a sentence.
- **The counts go on without it.** `searchTogether` gives a search that is too large by itself
  no answer: its tab has "?" as its count (as for a count that failed, decision 79),
  and the suggestion of the group says its persons only, because a count of 0 documents
  is not shown next to a number of persons. That suggestion is the first one after
  `profession:`, so the test for it now takes "documents" or "persons".
- **What this gives up**: the documents of the one group can't be searched until the server
  takes more. It finds 313,218 of the 337,817 documents, so it narrows little. The persons and
  the other tabs search the group as one value, and the groups below it work on every tab.
- **When the server takes 1 MB again**: `maxRequestBytes` is the one number to change. The last
  test of `requests.e2e.ts` ("are not sent for the one search that can't be made smaller")
  then fails and can go, and the test of the suggestion can ask for "documents" again.

### 344. The new file is loaded in the browser too

The first version made every page fail with "Class extends value undefined": the browser was
loading the Elasticsearch client. The indexes that the pages use (`indices/index.ts`) load
`resolveQuery.server.ts`, which loads `describeValues.ts` and `findLabels.ts`, and so whatever
those load, `.server` in the name or not. Until now that was types only. So
`requestSize.server.ts` has nothing of Node alone (it zips with `CompressionStream`, which Node
and the browsers have; the result differs from the client's by a few bytes of header) and loads
no client; the connection, which extends a class of the client, is a file of its own that only
`client.server.ts` loads. The built page for the browser has no client in it (checked in
`dist/client`). Type-check, lint and the unit tests did not see this; the end-to-end tests did.

### 345. The script for the names of GeoNames reads the ways of the index

`places:build` asked for the values of `place`, which is text since the new indexes of
6 December (decision 259): Elasticsearch refused, and the script stopped. It now lists
`place.tree` (and `.tree` of the departure and arrival of a voyage), and takes the last level
of a way, so a place of GeoNames below another place is found too (there is none now). Run
with a stand-in for the file of GeoNames, made from the names we have: 8,275 addresses in the
records, 8,266 with a name, and the same file as before, so the file is not made again.

### 346. Checks, and what is left

- `pnpm build`: 1,553 unit tests (25 new: the sizes and the parts, the connection, the searches
  that are sent together, the places without a record, the counts with a search that is too
  large); type-check; lint with the same 16 warnings; the app builds.
- End-to-end against the live index, with the server as it is. Before, on search-vibe: 57 of
  477 failed. After, three full runs of the 482 tests: 479, 477 and 481 passed. No test failed
  twice: the eight that failed in one run (one of them a mistake in a new test, corrected
  after the first run) each passed three times in a row when run by themselves, and one more
  passed at its second try within the first run. They were
  about other things (the card of a place, a snippet in the viewer, a translation, the
  suggestions of `hendrick swaa`) and failed on a wait: other sessions were running their
  tests on the same machine (a load of 13 to 16). The run of 481 had three tests at a time in
  place of eight. So no run was clean, and none failed on this task.
- Five tests are new, in `requests.e2e.ts`: the filters of the persons and of the polities
  without a search, the globe of the persons, the message for the search that is too large with
  the other tabs counted, and the documents of a group below the top.
- No request of these runs was sent with more than 8,934 bytes (the log of decision 340, on
  again). The larger ones, of 14,068 to 14,200 bytes, were the searches of the documents for
  the one group, which are not sent.
- **For the server's keeper**, to pass on: decision 340 has the measurements and the guess. A
  body of 11 kB to any path of `search.globalise.nl` shows it:
  `curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' --data-binary @body.json https://search.globalise.nl/place-objects/_search`
  gives 500 where it gave 200.
- **Known, and left**: the toast of the dev team shows every failed request, so the message of
  decision 343 is there four times on the Documents tab (the results and three filters), on top
  of the same message in the page; #376 is about that. The content page "Searching" does not
  say this: it is of the server as it is now, not of the search.


## Upstream into search-vibe (9 December 2026)

Lodewijk asked to test upstream #335 and #369 (and later #389) on search-vibe, and then: "turn it
into the merge main PR". By then upstream had merged #369 too. The two PR route of decision 323:
PR #58 brings upstream `main` up to `3218fa1f` into the fork's `main`, and this PR brings that
branch into search-vibe.

### 347. Upstream main up to 3218fa1f: entity previews, the viewer at the hit's scan, page metadata

- New from upstream: #335 and #362 (entity and event previews, labels of classifications from the
  linked records, a link to copy for a single mention; the preview moves to `object-card`), #372
  (the viewer loads the manifest once the hit's canvas is known), #381 (the first scan fits the
  width), #364, #363, #371, #388 (viewer details), #376 (a toast that is already shown is not
  shown again; a failed fetch of results says so), #379 (the document results of upstream's own
  list without the TODOs), #320 (footer links) and #369 (titles, descriptions and a share image
  of every page; the search page is "Search the VOC archives · Globalise").
- **`packages/search`: search-vibe's side kept**, in all nine files that conflicted. #379 fills
  in upstream's older result list with the dates, the scans, the settlement, the archive levels
  and three snippets, which search-vibe shows in its own list already (with "1 scan", the card
  of the settlement and its own snippet sizes). From #376 the wrapper of `searchQueryOptions` is
  left out: it puts "Could not load new results: " before the message of a failed search, and
  `RequestErrorBoundary` recognises the search's own messages by their exact text
  (`isSearchMessage`), so the page would say something more general. #376's other change, no
  second toast with the same text, comes in, so the message of decision 343 should be shown
  once and not four times on the Documents tab. That was not seen while testing, as the search
  server did not answer (below).
- **Our fix of decision 325 goes.** #372 does the same in `ManifestPage`: the spinner until the
  hits are in, then the loader at the hit's canvas. Only our comment differed; `ManifestPage` and
  `ManifestLoader` are now as upstream has them.
- `packages/object-card/src/index.ts`: both kept, our `RelationValue` and upstream's
  `EntityCategoryPreview` and `getPreferredEntityLabel`. The content stays at `4fefe37`
  (decision 324); upstream did not move its pin this time.
- #389 (draft, still open) links the catalogue tiles to the tabs of the search with `?tab=`. It
  was tested on top of this merge: every tile goes to a tab that exists and opens it. Its
  Thesaurus tile goes to `/search?tab=concepts`, where issue #387 asks for `/thesaurus`; for its
  author to choose. Not in this merge, as it is not merged upstream.
- Open upstream PRs near this code: #389, #390, #392, #384 and #383 (object cards), #391
  (plainer wording in the viewer), #395 and #394 (viewer sidebar and highlight controls), #393,
  and on `packages/search` still #340, #289, #282, #281 (decision 332).
- Checks: `pnpm build` (1,582 unit tests, type-check, lint with 0 errors and the same 16
  warnings, the app build) and `pnpm content:build` (77 of 77 pages). The end-to-end tests could
  not be judged today. A test merge of upstream main, #369 and #389 that morning had 55 of 477
  failing, and search-vibe alone failed the same tests (57) in the same way: nginx of
  `search.globalise.nl` answered 500, or did not answer within ten seconds. Of the two that failed
  only on the merge, both passed six times out of six once the server answered again. At noon the
  server took no connections at all (DNS answers, port 443 does not). To be run when it is back.

### 348. The footer on the search page: the filters end above it, and a test counts only the search's requests

- With #320 the site shows a compact footer (copyright and the links to contact, privacy,
  cookies, the accessibility statement and the colophon) on every page but the viewer, so on
  the search page too, under the results. The end-to-end tests, run once the server answered
  again (478 of 482), showed two things that it changes for the search:
- **The filters were pushed up under the tabs at the end of the results.** The panel sticks in
  its place next to the results and is as high as the view under the tabs. When the footer comes
  into view the place ends 36 pixels above the end of the view, and the sticky panel moved up by
  that much: the heading "Filter persons" and part of its search field went under the row of the
  tabs (`searchLayout`, "keeps the search bar at the top…", failed every time). Fixed as the top
  already is: `useTopInView` also sets `--panel-bottom`, how much of the view is under the end of
  the place, and the panel is that much shorter. The footer stays on the search page: it holds
  the accessibility statement and the privacy page, which ought to be reachable from every page;
  hiding it there, as on the viewer, would have been the other way.
- **The footer asks the server for the index of the content pages**, so the test that a query
  with a mistake asks the server nothing saw one request. That test now counts only the server
  functions of the search package (`isSearchServerFunction` in `searchPage.ts`, next to
  `isServerFunction`, which shares the decoding of the id).
- The other two failures of that run were the Lighthouse tests (`NO_FCP`, decision 332).
- Checks after the fix: `pnpm build` (1,582 unit tests, type-check, lint with the same 16
  warnings), `pnpm content:build` (77 of 77). End-to-end against the live index, with the search
  server answering: 480 of 482 pass, both Lighthouse scores included. One was flaky (a snippet to
  the viewer, `snippets` 159, known from decision 332) and one failed
  (`suggestions` 374, "keeps narrowing over a space"); repeated three times, 77 of 78 pass and
  the one flaky run passes on its retry.

## Upstream #389 into search-vibe: the catalogue links to the tabs (9 December 2026)

### 351. The catalogue's tiles open the tabs of the search, with Jona's draft #389 merged as it is

- Lodewijk, 9 December: take #389 now, before upstream merges it. Upstream main has no `tab`
  parameter, so its author could not try it there (its description says so); search-vibe has.
- **Merged, not cherry-picked**: Jona's branch `fix/catalogue-links-387` (`8951d7bb`,
  `31d61e0f`) is merged as it is. Its base is already in search-vibe, so it merges without a
  conflict, and the commits keep their ids: when #389 comes through upstream main later, git
  sees them as merged already. If #389 changes before it is merged upstream, the next merge of
  main brings the changes.
- **Every link goes to a tab that exists** (`fields/tabs.ts`): `persons`, `places`,
  `organisations`, `polities`, `ships`, `conversions`, and `concepts` for the Thesaurus tile.
  Documents goes to `/search`, whose first tab is Documents.
- **The Thesaurus tile goes to `/search?tab=concepts`**, where issue #387 asks for `/thesaurus`.
  Left as #389 has it, for Jona and Lodewijk to choose; issue #311 keeps the Thesaurus as a page
  of its own, in the nav bar. The test names both links, so a change shows there.
- New end-to-end test `catalog.e2e.ts`: the tiles and their links, and that the Ships tile opens
  the Ships tab. Screenshots in `docs/screenshots/catalogue-links/`.
- Open upstream PRs near this code: the nav bar of #311 is #382 (Jona, 8–9 December, not a
  draft, review required; `SiteNavbar.tsx` and `.css` only). It is the final spec of #311
  (8 December): Search, Catalogue, Thesaurus | Learn & get started, Research responsibly, About
  Globalise, "Learn" and "About" when narrow, a tooltip on the site search, no viewer or map
  link. Sam van Daalen asked for a fix between 639 and 960 px, which Jona pushed on 9 December.
  Nobody else works on the nav bar; it comes to search-vibe with the next merge of main.
- Checks: `pnpm build` (1,582 unit tests, type-check, lint with 0 errors and the same 16
  warnings, the app build), `pnpm content:build`. End-to-end: `catalog` and `resultTabs`, 28
  of 28.

## Upstream into search-vibe (9 December 2026, afternoon)

Lodewijk asked to pull in the upstream commits "through the usual two PRs" before the documents
index of 9 December is taken up. PR #61 brings upstream `main` up to `706b40f1` into the fork's
`main`, and this PR brings that branch into search-vibe.

### 352. Upstream main up to 706b40f1: query expansion, the launch nav bar, a guard against overload

- New from upstream: #289 (query expansion, Sebastiaan, merged after two weeks), #382 (the nav bar
  of the launch, decision 351), #391 (plainer wording in the viewer), #392 (labels of place
  relationships), #393 (an empty concept card opens the classification concept), #395 (the
  viewer's sidebar choices kept for the session), #402 (a note on disambiguating entities), #404
  (the server refuses work when busy) and two dependency updates (#229, #277).
- **Upstream `main` failed its own test and lint**, which its image build does not run. PR #61
  fixes both in commits of their own: the test of `EntityCategoryPreview` still expected
  "Appellative subject concept", which #391 renamed to "Name of", and #382 and #392 left nine
  lint errors (indentation, a needless escape, an optional chain).
- **`packages/search`: search-vibe's side kept**, in all twenty conflicting files; after the
  merge the package is unchanged from search-vibe. The three files it deleted
  (`parseQuery.server.ts`, `annotationTypeFields.ts`, `hierarchyFacetItemsQueryOptions.ts`) stay
  deleted.
  - #289 is the design that search-vibe's own query expansion follows, with the same names
    (decision 29): `queryExpansions` in the state, `getExpandableTerms`, `TermSelectionProvider`,
    each variant searched as a phrase, also inside `near`. Its one difference stays a
    difference: #289 also expands the value of `person:adriaan` and the clause of
    `containing(type:person, adriaan)`, which decision 29 leaves as written (the values of pills).
  - #404 removes the wrapper "Could not load new results: " from `searchQueryOptions`, which
    search-vibe had already left out (decision 347).
- **#404 in `server.js` comes in as it is**: when the event loop lags more than `MAX_LAG` ms
  (default 70), a server function gets a 503 with "The server is busy, please try again later."
  Every search request is a server function. The search page should show its general message
  for it, not this text, as `RequestErrorBoundary` shows only the search's own messages
  (`isSearchMessage`); not tried, as it needs a busy production server. Only the production
  server (`node server.js`) has the guard, not the dev server of the end-to-end tests. To watch
  on search-vibe's server: the snippets and the highlights read the offset database
  synchronously.
- **The content stays at `4fefe37`** (decision 324). Upstream moved its pin to `4c1fec5`, which
  is 85 commits behind `4fefe37` with nothing of its own; in it the front matter of the blog post
  "Echoes of genocidal erasure" misses a quote, so `content:build` fails without `--force` on
  upstream main. The content repo's `main` has it fixed.
- `packages/design/src/components/icons/index.ts`: both kept, our `IconArrowUpward` and upstream's
  `IconQuestionMark`.
- Open upstream PRs on `packages/search`: #403 (facet tree performance, BasLee, a draft of
  9 December, in `hierarchyFacetItems.server.ts`, which search-vibe has rewritten), #340, #282,
  #281 (decision 332), and the dependency update #349.
- Checks: `pnpm build` (1,583 unit tests, type-check, lint with 0 errors and the same 16
  warnings, the app build) and `pnpm content:build` (77 of 77 pages). End-to-end, with three
  workers at a load of 8 to 12: 481 of 484 passed. `snippets` 159 was flaky twice (known,
  decision 332). `facets` 1025 (Stockholm, a place outside the gazetteer, added from the
  filters) failed: its pill did not appear within 20 seconds. Repeated three times it passed
  twice, and on plain search-vibe (`84c277c7`) it did the same, two of three, so it is flaky on
  both, not a change of this merge.

## Task 24: the documents index of 9 December 2026 (9 December 2026)

Lodewijk, on 9 December: adapt the portal to the new document search index, which became
available that day ("still in progress, but structure is clear"), after tagging the state before
it. His indexing colleague wrote: the new document segmentation is indexed in
`annotated-documents.2026.12.09`, with a few extra fields, and `startDate`/`endDate` are now
`dateBegin`/`dateEnd`; the alias `documents` is not moved to it until the portal versions are
ready for it; and another version, with better annotations in `annotatedText`, is hoped for on
10 December. Branch `search-vibe-24-new-document-index`, built in the worktree
`../grp-experimental-new-document-index` with its own dev server (port 5195). The tag
`dec-9-old-document-index` is the state of search-vibe before this task (`b4da59db`, the merge of
PR #62); the tag also publishes an image of that state with that name.

### 353. What was there: upstream, and the new index next to the old one

- **Upstream.** `main` is at 706b40f1, which search-vibe has (decision 352). No open or merged PR
  and no branch follows the new index yet. Open PRs that touch this code: #403 (BasLee, draft:
  the speed of the facet trees, in `hierarchyFacetItems.server.ts`, where this task adds the
  labels of decision 360), #340 (BasLee, draft: the address of Elasticsearch from a config file;
  not the names of the indexes). Related issues: glob-portal-infomodel#168 (35 inventory numbers
  had documents of an older segmentation; the new index is made from the latest
  `documents.csv`) and #167 (the offset database counted per scan for inventory numbers
  1584–2041; repaired in a new `globalise.db`).
- **The indexes.** New: `annotated-documents.2026.12.09` (337,830 documents, 16.5 GB; the old
  one has 337,817 in 10.4 GB). The aliases are unchanged: `documents` is still
  `annotated-documents.2026.11.05`. The other indexes are those of decision 340, with a few
  more records (`person-objects` 729,248, `place-objects` 7,365, `ship-objects` 23,395).
- **The mapping.** Gone: `startDate`, `endDate`, `dateBucket`. New: `dateBegin`, `dateEnd`
  (dates), `language` (keyword), `translation` (text, the standard analyzer). The same:
  `annotatedText`, `title`, `settlement`, `inventoryNumber`, `id`, the three fields with ways
  (`eadIdPaths`, `documentTypeIdPaths`, `professionIdPaths`), and `name`, `identifier`,
  `scanCount`, `archiveDescription`, which are kept but not searched. The records also have
  `type` (the addresses of their document types) and `settlementId`, which the mapping does not
  have (`dynamic: false`): they can be read, not searched. `id` is now an address at
  `id.globalise.nl`; the search does not use it.
- **How far the fields are filled** (the old index between brackets):

  | Field | Documents |
  | --- | --- |
  | `dateBegin`, `dateEnd` | all, 1600 to 1806 (`startDate`, `endDate`: all) |
  | `translation` | all, of which 1,090 empty (no field) |
  | `language` | 335,838; `nld` 335,654, `fra` 1,700, `eng` 971, `lat` 789, `msa` 192, `por` 189 and 14 more; a document can have more than one (no field) |
  | `documentTypeIdPaths` | 292,250 (24) |
  | `professionIdPaths` | 0 (313,967) |
  | `settlement` | 226,263 with a value, 168 different ones (225,438, 37 different) |
  | `settlementId` | none in a sample of 500 |
- **The annotations in the text**, counted in 280 random documents (237,789 annotations):
  - A thing is `ner:<type>` and an event is `event:<type>`, where both were `type:<type>`. The
    types are the same: the 7 of things (Person, Place, Group, HumanMadeObject, PersistentItem,
    Dimension, TimeSpan) and the 28 event types of decision 186. Not the classes of the event
    ontology of today, which decision 186 expected with the new index.
  - **Every annotation is one word.** A name of two words is two annotations, each with its
    tokens (`[Andries](ner:Person) [mellingh](ner:Person)`); the old index had one annotation
    for the words together, with its tokens at the first word.
  - `placeId:` and `personId:` are as before, and one word can have more of them together
    (`ner:PersistentItem&ner:Place&placeId:GLOB2_1852&event:Voyage`).
- **The text is no longer repeated.** In five documents that both indexes have, the old text
  has the repeats that decisions 146 and 147 describe (`JndiaJndia`, the end of a document
  twice) and the new text has none; apart from those the texts are the same.

### 354. The search names the new index itself

- `documentsIndex` in `fields/tabs.ts` is `annotated-documents.2026.12.09`, and everything that
  asks the documents index reads it from there: the tab, the ways to concepts of the registry,
  and the two suggestion files that had the name written out.
- **Why not the alias**: it stays on the old index until the portal is ready, and the search
  can't serve both: the tokens of the annotations and the names of the date fields differ.
- **Why a constant, and not a setting of the server**: the file is loaded in the browser too
  (the tabs), where there is no environment, and a new index can bring a new structure, as this
  one did, which needs a change of the code anyway.
- **To do when the index moves**: change the one name, to the version of 10 December when it
  is there, and to `documents` once the alias is on an index with this structure. The alias is
  the better name in the end: a dated name breaks the search when that index is removed.

### 355. The annotations: a token per word, `ner:` and `event:`

- `toAnnotationToken` (`fields/annotationTypes.ts`) writes the token of a type, `ner:Place` or
  `event:Payment`, and is the one place that knows it; the compiler had `type:` written out
  three times. `voyage:` is an event (`event:Voyage`), as it was a type among the others before.
- The earlier `type:place` still works (`ner:Place`), and so does `type:payment` (`event:Payment`).
- **A token per word finds more of what is inside an annotation, and less of what is outside.**
  The compiler asks for words that overlap a token of the type. With the token at the first
  word only, the second word of a name was outside its annotation. On the new index
  `person:adriaan` finds 36,636 documents (32,876 before) and `batavia NOT IN place` 15,739
  (45,712): *batavia* in *casteel Batavia* is now inside the place.
- **What a token per word loses**: where a name starts and ends. Two names next to each other
  are four tagged words. `person:"jan pietersz"` asks for the words next to each other, of
  which at least one is tagged, as before.
- The annotations change again with the next index (10 December). The types and the way they
  are written are in `annotationTypes.ts`.

### 356. The dates have the names of the object indexes

`dateBegin` and `dateEnd`, in the tab (the dates of a result, the orders by date), the date
filter and `year:`. Every document has both, so the documents still don't count a single date for
both, as the records do (`orOneDate`).

### 357. The translations are searched (overwrites decisions 38 and 148 where they wait for the index)

- **Switched on** with the name of the field in the registry. What decision 148 built for it
  works as it is: `translation:((pepper cloves)~5) place:Batavia` finds 2,192 documents; a
  document lists the snippets of its translation first, each with its scan; the scan is the
  page of the record whose translation has the text of the snippet; a click opens the viewer
  on that scan with the translation next to it. Checked by hand on inventory 1077, scan 292,
  and in the end-to-end tests.
- **The assumptions of decision 148 hold**: the translation is one text of a document, with
  the translations of its pages after each other.
- **What is gone**: the switch `available` of the registry, the message "Translations are not
  searchable yet.", the greyed item of the + menu with its style, and the option `findField`
  of the compiler, which only stood in for the field in a test.
- **The standard analyzer, not an English one** (task 3 asked for English). The words of a
  translation are searched as written: `translation:(pepper)` does not find *peppers*. The
  manual says so, with the wildcard as the way around it. A question for the indexing: an
  English analyzer on `translation`.
- **`translation:*` is a document with words in its translation**, not one that has the field:
  1,090 documents have an empty translation, which Elasticsearch counts as a value. It is a
  wildcard that every word fits (336,740 documents, 0.2 s).
- **A translation of more than a million characters broke the search.** Elasticsearch reads a
  text again to mark the hits in it, up to a million characters
  (`index.highlight.max_analyzed_offset`), and fails for a longer one; the text of a document
  itself is not read again (its places are in the index). One document among the hits with
  such a translation (2,129,534 characters) made its part of the index fail, and Elasticsearch
  answered with the results of the other two parts: the page showed 4 results of 2,192 as its
  first ten. `maxMarkedTranslation` (`indices/documents/snippets.ts`) asks to mark the first
  999,999 characters only. What that gives up: a hit further on in such a translation finds
  the document, but is not among its snippets.
- **The viewer does not mark the hit in the translation** (decision 148): unchanged.

### 358. An answer that a part of the index did not give is a failure

The fault of decision 357 was silent: Elasticsearch gives the results of the parts that did
answer, with the failure in `_shards`. `failIfNotWhole` (`elasticsearch/searchMessages.ts`)
makes the result list and the snippets of a document fail for such an answer, with the general
message and "Try again", in place of a list that looks whole. The counts of the tabs and the
filters are left as they are: they don't mark text, and have not failed in part.

### 359. The occupations below an occupation, without `professionIdPaths`

- The new index has no ways to the occupations of a document. `profession:` found the
  occupations below one through those ways (decision 30), so *military occupations* would have
  found the documents with that one concept only.
- **Read from the persons too** (`personOccupation.tree` of `person-objects`), as the statuses
  and the identities are. The field of the documents is still asked, in the query and for the
  concepts below: an index that fills it again is used without a change.
- **Numbers**, for *military occupations* on the new index: 201,619 documents (208,875 on the
  old index). The difference is the thesaurus, not the documents: the ways of the old index
  had *matroos*, *kapitein* and *scheepsjongen* below the military occupations; the thesaurus
  and the persons now have them with the maritime ones.
- **Not chosen: the thesaurus itself** (`conceptPath.tree` of `thesaurus-objects`), which has
  every concept: 305 concepts below *military occupations*, where the persons have 121, and
  205,680 documents. But the search server takes small requests (decision 343), and the
  thesaurus has 967 concepts below a group that the persons name 222 of: more groups would be
  too large to search. When the server takes large requests again, the thesaurus is the
  better source, for the statuses and the identities too.
- **A question for the indexing**: is `professionIdPaths` to be filled in the next version?

### 360. The document types have the labels of the thesaurus

- With 292,250 documents the Document type filter is a real filter, and it read badly: its top
  level as a bare id (`540e828e-…`), and the levels below it in Dutch. The labels of the trees
  of the documents come from the file of the archive (`labels.server.ts`), which has a Dutch
  label for some document types and none for others.
- **The levels are concepts**, so they get the label of their record in the thesaurus
  (`describeConcepts`, with the lookup that the filters of the records use, kept ten minutes):
  *document*, *documents by function*, *documents by form*. Their other labels are the names
  that the search field of the filters finds them by (*brief* for *letter*). The chip of a
  selected type has the same label. A concept without a record keeps the label of the file.
- The archive keeps its labels: its levels are no records.

### 361. Not done, and for the next index

- **The code that repairs repeated text stays** (`repeatedText.ts`, `textOffsets.server.ts`,
  `findCopyAtEnd`; decisions 146, 147, 173). The new text needs none of it in the documents
  that were compared, and the repair only acts when the lines of the offset database don't fit.
  To take out when the index is final and a larger sample fits.
- **A Language filter and a field `language:`** are possible now (`language`, a keyword). Not
  built: it is a new feature, and a question for Lodewijk.
- **`settlementId`** is in the records but empty; when it is filled, the settlement of a result
  can link to its place without reading the record of the document (`SettlementPreview`).
- **The numbers in MANUAL.md**: those under "Query language" are counted again on the new index
  (a script, not kept); those of the other sections are of the index before.
- **The MCP server** (`globalise-mcp`, another repository) searches the same alias and needs the
  same changes before the alias moves.
- **The live specs** (`LIVE_INDEX=true`) run on the new index. Four of their checks failed
  before this task, on the old index too, and are corrected: the examples of the + menu for
  fields that the documents don't search (`country:`, `scheme:`, `collection:`), and the
  number of event categories, which is six since decision 186.

### 362. The largest documents: their snippets and their hits in the viewer get no answer in time

- **What a user sees**: in the result list, "The snippets of this document could not be
  loaded." under a document of some 900 scans or more, with a toast "No answer within ten
  seconds" (which also shows when the viewer was opened meanwhile); in the viewer, no marked
  hits for such a document. Seen with `translation:((pepper cloves)~5) place:Batavia`, whose
  third and fifth results are documents of 916 and 1,009 scans. The translation is not the
  cause: any search does this for these documents.
- **Why**: the snippets and the viewer ask the index for the whole text of a document with
  every hit marked (decision 243). For the largest documents that takes longer on the new
  index than the ten seconds that the page waits:

  | Document | Scans | Text with annotations | Old index | New index |
  | --- | --- | --- | --- | --- |
  | `NL-HaNA_1.04.02_7619_0023-0938` | 916 | 4.1 → 4.8 million characters; 68,122 → 90,353 annotations | 6.6–7.3 s | 14.2–14.9 s |
  | `NL-HaNA_1.04.02_1111_0393-1401` | 1,009 | 4.3 → 4.7 million | 7.4–8.1 s | 11.3–12.9 s |
  | `NL-HaNA_1.04.02_1190_0011-0509` | 499 | 1.6 → 1.9 million | 0.9–1.0 s | 1.6 s |

  The time is the same for a word, a pill and "any place", so it is spent on writing the text
  with its annotations, not on finding the hits: a third more annotations (one per word), twice
  the time. Three snippets of the same document, as the result list counts them, take 0.2 s,
  and the text without marks 0.03 s. On the old index these documents were just within the
  limit.
- **Left as it is**, and said in MANUAL.md ("What the search does not do yet"): it is a few
  documents, the index is not final, and the next version changes the annotations again.
- **A question for the indexing**: can the next version be checked for this (the request is
  `highlight: { fields: { annotatedText: { type: 'annotated', number_of_fragments: 0 } } }` on
  one of the documents above)? The new index also has 24,024 deleted documents: it may be
  faster once it is merged.
- **A way out in the app, if the index stays this slow**: ask for the passages around the hits
  (`number_of_fragments` at its highest, which is fast) and place each in the text, which the
  request without marks gives. Not built: decision 243 moved away from the passages of the
  index because they are cut before the hit, and placing them is new code for a few documents.

### 363. Checks, and the tests that the new index changed

- `pnpm build`: 1,592 unit tests, type-check, lint with 0 errors and the same 16 warnings, the
  app build.
- The live specs (`LIVE_INDEX=true`): 68 of 68 on the new index.
- **End-to-end**, the complete run with three workers at a load of 10 to 25 (other sessions):
  481 of 485. The four:
  - `snippets` 255, twice ("the viewer with a search that it can not show", for `"unclosed`
    and `place:* NOT IN place:*`): the scan label was not there within 20 seconds. Repeated
    three times by themselves, all seven queries of that test passed each time. Load.
  - `suggestions` 271 ("shows each path of a concept with more than one"): it asked for the
    three ways to *captain*, of which two were ways of the old documents index alone
    (decision 359); in the thesaurus a captain is a rank. The test now asks for the ways to
    *sailor* (a maritime occupation and a rank) and *junior sailor* (three ways).
  - `resultList` 455 at 768 px ("keeps the room of the snippets"): the first result for
    *batavia* is another document, whose three snippets are each a line shorter than the room
    kept for them (60 px), where the test allowed 45. The room is the same estimate as before
    (decision 248: "a line shorter or longer now and then"), and on a server with the old
    index the snippets have the same heights (116 or 136 px). The test now allows a line per
    snippet (65 px).
  After these changes the two tests pass, repeated twice.
- **Tests rewritten for what is searched now**: the translation (`documentsQuery`,
  `snippets`, `queryBuilder`: the menu item is no longer greyed), and the letters from Ternate
  of #122 (`workedExamples`: the query found nothing on 24 typed documents, and finds 1,373).
- By hand, in a browser script against the dev server: the counts of twenty example queries
  of the manual; a translation snippet to its scan in the viewer with the translation next to
  it (inventory 1077, scan 292); the labels of the Document type filter.
- Not done: the code review in a fresh session (`/code-review`, the definition of done of
  TASKS.md), and the screenshots are of the dev server, not of the built app.

## Task 25: filters of the documents: settlement, language, and the settlements on the globe (9 December 2026)

Lodewijk, on the evening of 9 December, after trying task 24 on the dev server: build the
Language filter (the question of decision 361), add a filter for the settlement that a document
was sent from, split the settlements that the index joins and count their parts, and show a globe
on the Documents tab with circles sized by the number of documents. He also asked for the
settlements in the hierarchy of the places, and took that back when he saw it (decision 366).
Branch `search-vibe-25-document-filters`, on top of the branch of task 24 (PR #63 is not merged
yet: this task needs the new index), in the same worktree.

### 364. The Language filter, and `language:`

- The index has the languages of a document as codes of ISO 639-3 (`nld` 335,654, `fra` 1,700,
  `eng` 971, `lat` 789, `msa` 192, `por` 189 and 14 more; 1,992 documents have none). The filter
  is a list of them by their English names, from the runtime (`Intl.DisplayNames`), so no table
  of names: `fields/languages.ts`.
- `language:French` and `language:fra` both search the code. The names that are read are those
  of the twenty codes that the index has now; a language that the index gets later is shown by
  its name, found by its code, and added to the search by its code.
- No suggestions after `language:` yet: the filter lists the languages there are.

### 365. The Settlement filter: a list, with the joined settlements split

- **What the index has**: 35 settlements, and 132 values that join two or three of them with a
  comma (`Batavia,Surat`), for 733 documents sent from more than one settlement. `settlementId`
  is empty.
- **A settlement is found in the joined values too.** `settlement:Jambi` found 1,880 documents
  and finds 1,894: Jambi alone, or first, last or in between (`hasPart`, four patterns on the
  field, which is fast: it has 167 values). The filter lists the 35 settlements, each counted
  with every value it is a part of (`countParts`), and filters the same way. The suggestions
  after `settlement:` offered the joined values, and offer the settlements now.
- **In the app, not in the index** (his preference): no field with the parts was asked for.

### 366. The settlements as a tree of places: built, and undone at his word

Built as he asked: each settlement under the places that the hierarchy of the Places tab has
above its place. In that hierarchy 19 settlements have a place of today above them (Jakarta ›
Batavia, Western Cape › Kaap de Goede Hoop, Kerala › Malabar) and 16 have none, and no two
settlements are below the same place. The tree only added a level with other names. Lodewijk,
on seeing it: "place hierarchy doesn't make sense for the settlements, since they're not grouped
by it"; undo. The filter is the list of decision 365.

### 367. The globe of the Documents tab: the settlements, sized by their documents

- **The place of a settlement** is not in the index. It is in the record of a document: where
  it was made (`produced_by.took_place_at`), which is what the settlement of a result already
  reads for its card (`SettlementPreview`). `settlements:build` reads three documents of each
  settlement and writes the place that they name to `src/data/settlementPlaces.json`: 35 of 35
  have one. A file and not a lookup while searching: 35 names that change with a new index, read
  from another server. To run again for a new index; to drop when `settlementId` is filled.
- **The dots are sized**: the area of a circle is its share of the documents of the largest
  one, between 3 and 16 pixels of radius. For that `WorldMap` of `@globalise/map` takes
  `placeRadius` as a function of the place; with a number it draws as before, so the globes of
  the other tabs are unchanged. Sized dots are drawn largest first, see-through with a rim, and
  the smallest dot under the pointer is the one that is clicked.
- A click on a circle sets the Settlement filter, as a dot sets the Place filter on the other
  tabs.
- A settlement that the file does not have is in the list and not on the globe.

### 368. No suggestions inside `translation:( … )`

Lodewijk: the translation has no annotations, so what are suggestions for there? Inside the
brackets the bar offered persons and fields, of which a pick is an error (decision 357), and
said that the word is searched "in the text of the documents". `getTyping` of the search bar
now has nothing to suggest for inside a search in the translation; after the closing bracket it
suggests again. What can be written inside is in the manual: words, phrases, `OR`, `NOT`,
wildcards and `( … )~N`, also `amsterdam translation:(amsterdam)` for a word in both texts.

### 369. The events and the typology: what the data says, and a proposal (not built)

Lodewijk asked whether the suggestions and the + menu can follow the event typology: its seven
categories with the events below them. They have the seven categories since decision 186. What
is below them is not the typology: the index has 28 older event types, the typology 75 classes.

- **Every event annotation has all three**: the type of the index (`Voyage`), its class of the
  typology (`Arriving`) and its category, in the annotation pages of the scans
  (`annotations:events:<scan>`; 5,929 annotations of 691 scans were counted). The index has the
  type alone, also the index of 9 December.
- **A type is a group of classes**, mostly of one category: `Voyage` is Translocation, Arriving,
  Leaving and Voyage; `Purchase` is Buying and Selling; `Move` is Transportation; `Payment` is
  Financial transaction; `CorrespondenceEvent` is Communication and Request.
- **Five types are in the wrong category in the search**, by this count: `ExerciseOfAuthority`
  (Taking under control) and `ActOfAuthority` (Force to act) are Coercion, control, punishment,
  which the search shows as a category without events; `IntentionalDestruction` is Killing and
  `SymbolicAct` is Unrest and Uprising, both Conflict & violence; `Event` is Change of
  possession. And two are of more than one category: `SocialRelationStatus` (being employed, in
  a relationship, in conflict, leader) and `SpeechAct`, which is no speech at all: replacing
  someone, altering a relationship, starting a war, ending a conflict.
- **Proposal**: keep what is searched (a type of the index), and name and place it by what it
  is in the typology: each type in the category of its events, labelled by its classes
  ("Buying and selling"), found by the name of each class in English and Dutch (typing
  *aankomst* offers the type that Arriving is in), and saying which classes it covers. Not a row
  per class: Arriving and Leaving would be the same search with the same number. When the index
  has the classes themselves, the tree is the typology as it is.
- Not built: it renames what users write (`event:"Speech act"`) and the next index may bring
  the classes. For Lodewijk to decide.

### 370. Long documents: the hits from the passages around them (overwrites "left as it is" of decision 362)

Lodewijk, after decision 362: build the snippets for the very large documents.

- **Not a fallback of three snippets: all of them.** The index gives the passages around the
  hits of a document (`number_of_fragments: 10000`) in 0.04 to 0.2 seconds, also of a document
  of 2,826 scans, and they have every hit; all of the text with its hits marked takes 1 to 15
  seconds for the same documents. The text without marks comes with the request, as before.
- **Each passage is found in the text** (`findHitsInPassages`): its words in the text of the
  document, after the passage before it, and its hits counted from there. Compared with the
  hits of the whole marked text in four documents, for a word, a phrase, a wildcard,
  `place:Batavia`, any ship and two words near each other: 19 comparisons, up to 6,256 hits in
  4,413 passages, the same places every time, and no passage that the text did not have.
- **From 400 scans on** (`longDocumentScans`), read from the name of a document, which has its
  first and its last scan: 885 of the 337,830 documents (413 have 600 scans or more, the
  longest 2,826). How long the marking takes follows the length of the text and its
  annotations, not the scans alone (916 scans: 14 seconds; 2,826 scans: 7), so the number is
  low: a document of 499 scans takes 1.6 seconds the old way. Below it nothing changes.
- **What it gives**: the document of 916 scans that got no answer lists its 663 snippets for
  *batavia* with their scans in 3.4 seconds, and the viewer opens a snippet of it with its hits
  marked. The time that is left is reading a text of five million characters and its lines in
  the offset database.
- **Not for every document**, though the result is the same and it is faster: asked was the
  large ones, and the way of decision 243 is the tested one. A candidate for later.
- More than 10,000 passages of one document, for a search that marks nearly every word, are
  not all given: the list has 10,000 snippets at most as it is.

### 371. The event classes are not approximated (answers decision 369)

Lodewijk: people must be able to search by the 75 classes of the typology below its seven
categories; is there a workaround while the index has the 28 types? And, on the one that was
measured: "event classes should not be approximated."

- **There is no exact way in the app.** A class is in the annotation pages of the scans, 4.8
  million files, and not in the index: nothing that is searched knows whether a tagged word is
  an Arriving or a Leaving.
- **Measured and not built**: the class by the word that is tagged, inside its type. From
  54,324 annotations of 5,035 scans, a list of words made from half of the scans and tried on
  the other half: 54% of the annotations get their class, 4% a wrong one, and 42% have a word
  that the list does not know. The spellings are too many.
- **So it waits for the index**, and is a request for the indexing: the class of an event as a
  token of its own in `annotatedText`, next to the type (`event:Voyage`), for instance
  `eventClass:Arriving`, and its category if that is cheap. The annotation pages have both for
  every event (`classified_as`). With it the search can show the typology as it is: seven
  categories, their classes below them, each searched as itself; `annotationTypes.ts` and
  `toAnnotationToken` are where it goes.
- Until then the search has the seven categories with the types of the index below them. The
  five types in the wrong category (decision 369) can be moved by themselves; not done without
  his word, as it changes what `event:"Relations, employment, leadership"` finds.

### 372. What the annotation pages have and the index does not: the classes, and the links

Lodewijk asked whether the index has links between the annotations and the reference data,
then how commodities and the other entities are tagged in the annotation pages. Counted in the
entity annotations of 1,500 random scans (`annotations:entities:<scan>`, 58,643 annotations).

- **The index** (9 December) has per tagged word a type (7 of things, 28 of events), `placeId`
  for a place that is linked (84% of the place words), and `personId`, which is the id of a
  thesaurus concept on a person word (a quarter of them: the occupations, statuses and
  identities). Nothing else: a commodity is a `Dimension` without an id, a ship type, a ship
  name and a document are a `HumanMadeObject` without one.
- **The annotation pages** have 15 classes and a link for most of them
  (`ascribes_similarity_target`):

  | Class | Mentions | Linked to | Linked |
  | --- | --- | --- | --- |
  | `prf` profession, title | 8,443 | thesaurus concept | 84% |
  | `cmty_quant` quantity | 7,567 | – | – |
  | `per_name` name of a person | 6,794 | person record | 16% |
  | `loc_name` name of a location | 6,466 | place record | 72% |
  | `cmty_name` name of a commodity | 5,187 | thesaurus concept | 63% |
  | `date` | 4,625 | – (resolved to a date) | – |
  | `per_attr` other person attributes | 3,844 | thesaurus concept | 72% |
  | `loc_adj` word derived from a place name | 3,812 | place record 27%, thesaurus concept 19% | 46% |
  | `doc` document | 3,707 | thesaurus concept | 78% |
  | `org` organisation | 2,753 | thesaurus concept (its type) | 35% |
  | `ship_type` | 2,233 | thesaurus concept | 93% |
  | `ship` ship name | 1,565 | ship record | 12% |
  | `cmty_qual` commodity qualifier | 929 | thesaurus concept | 5% |
  | `status` civic status | 413 | thesaurus concept | 70% |
  | `eth_rel` ethno-religious appellation | 279 | thesaurus concept | 78% |

  An event annotation has its class of the typology and its category (decision 369), and no
  link to a record.
- **The request for the indexing** (Lodewijk passes it on, 9 December): per tagged word, next
  to the tokens that are there, the class of the entity (for instance `nerClass:cmty_name`),
  the class of the event (`eventClass:Arriving`), and the id of what the annotation is linked
  to (`conceptId:` for a thesaurus concept, the record of a person and of a ship). The names
  of the tokens are a suggestion; `personId` holds a concept id now, which `conceptId` would
  say better. Also asked: whether `professionIdPaths` comes back, and an English analyzer on
  `translation`.
- **What the search does with them, when they are there**: fields for a commodity, a ship
  type and a document as mentions, each found by its concept with what is below it; a linked
  person and ship by their record; the events as the typology has them (decision 371). Each
  is an entry of the field registry and a line of `annotationTypes.ts`.

### 373. Checks of task 25

- `pnpm build`: 1,616 unit tests, type-check, lint with 0 errors and the same 16 warnings, the
  app build.
- **End-to-end**, the complete run with three workers: 485 of 487, one of them after a retry
  (`snippets` 159 for `"prins eugenius"`, known: decision 332). The one that failed is `facets`
  1061 (Stockholm, a place outside the gazetteer, added from the filters): repeated three
  times by itself it passed once. It is the test that failed two of three times on plain
  search-vibe too (decision 352), on the Persons tab, which this task does not touch.
- A run before it is void: the dev server it used was of the session before the computer
  crashed, and was stopped during the run (119 of its 123 failures were a refused connection).
  The four failures before that were looked at: two were the + menu, which did not know
  `language:` yet (corrected), one was `facets` 1061, one passed in the run above.
- By hand, in a browser script: the settlements and the languages in the filters; the globe
  of the Documents tab; `settlement:Jambi` 1,894; the snippets of the document of 916 scans
  and its hits in the viewer; no suggestions inside `translation:( … )`.
- Not done: the code review in a fresh session.

## Task 24: after the code review of PRs #63 and #65 (9 December 2026)

The review (`/code-review` on PR #65, which has the commits of #63 too) found two things in the
code of task 24. The numbers 364 to 373 are those of task 25, on its own branch.

### 374. `translation:*` marks no word of the translation

- **What went wrong**: `translation:*` was a wildcard `*` on the translation, and the index
  marks every word that fits a wildcard as a hit. For `translation:* place:Batavia` (a query of
  the manual and of the end-to-end tests) a result showed three snippets of the translation with
  every word marked, the hits of Batavia were not among them, and the number of snippets counted
  every passage of the translation. Seen on the index: the marks of the translation were
  `<<Register>> <<Year>> <<Adij>> …`.
- **The fix**: the wildcard is excluded twice (`unmarked` in `indices/queryParts.ts`:
  `must_not` of a `must_not`). The index marks what a query asks for and not what it excludes,
  so it finds the same documents (194,598 for the query above, before and after) and marks
  nothing in the translation. The search is also faster without the marks (0.27 s, was 0.63 s).
- **Not chosen**: a `highlight_query` for the translation without this part. It needs a second
  compiled query, for the result list and for the snippets, where this is one line.
- Tests: the compiled form (`compileQuery.server.spec.ts`), on the index that
  `translation:(pepper)` is marked and `translation:*` is not (`documentsQuery.live.spec.ts`),
  and on the page that the snippets are not of the translation (`documentsQuery.e2e.ts`).

### 375. The tree of a filter is kept for an hour, and not without its labels

- **What could go wrong**: the tree of a filter without a search (Archive, Document type) was
  kept for as long as the server ran. Since decision 360 the Document type tree has its labels
  from the thesaurus, and the lookup answers without them when `thesaurus-objects` is being
  built again (`ignore_unavailable`) or stops at its time limit. A first request at such a
  moment would have kept the bare ids and Dutch labels for every visitor until a restart. And a
  lookup that failed, failed the filter.
- **Now** (`hierarchyFacetItems.server.ts`): the tree is kept for an hour (`createTimedCache`,
  as the other lookups), so a new index or a new label shows without a restart. A tree of
  concepts that did not all get the label of their record is given, but not kept: the next
  request asks again (`isKept`, new in `timedCache.ts`). When the lookup fails the tree is shown
  with the labels of the file, and a warning is logged.
- All 66 document types of the index have a record in the thesaurus today, so the tree is kept.
  A type without a record would make every visit ask for the tree (one count and a lookup that
  is itself kept ten minutes): it shows as a bare id in the filter, which is a reason to add it
  to the thesaurus.
- Not tested against a thesaurus that is away: the cache has a unit test (`timedCache.spec.ts`).

## Task 25: after the code review of PRs #63 and #65 (9 December 2026)

The same review (`/code-review` on PR #65) found five things in the code of task 25, and two in
how the task was done. Decisions 374 and 375 are the fixes in the code of task 24, on its branch,
which is merged into this one.

### 376. Long documents: a passage is placed after the one before it, where its tags are (adds to decision 370)

- **What went wrong**: `findHitsInPassages` looked for a passage from one character after the
  start of the passage before it. A short passage, a line of one word, was then found inside
  that passage. Seen on the index, in the document of 916 scans
  (`NL-HaNA_1.04.02_7619_0023-0938`): for the word *den*, 1 of the 5,943 hits landed on a hit
  that was already there, and the real one was lost.
- **Now**: a passage is looked for after all of the passage before it (the passages of the index
  do not overlap), and at the first place where the text also has the annotations of the passage
  (`findPassage`, at most 50 places tried). The second is for a search by a tag: a text has the
  same line more than once, tagged in one place and not in another, and the hit belongs on the
  tagged one. Without a place where the annotations agree, the words alone decide, as before.
- **Compared with the whole marked text** of that document, for seven kinds of search:

  | Search | Passages | Hits | Before | Now |
  | --- | --- | --- | --- | --- |
  | the word *den* | 5,108 | 5,943 | 1 hit twice, 1 missing | the same hits |
  | the word *a* | 346 | 352 | the same | the same |
  | any place | 6,879 | 10,392 | the same | the same |
  | Batavia as a place | 640 | 650 | the same | the same |
  | any person | 7,853 | 24,586 | 1 more | 1 more |
  | *batavia* near *casteel* | 525 | 611 | the same | the same |
  | `s*` | 10,000 (the most) | 26,775 | 400 missing | 400 missing |

  The review named "any place" as the search that failed: that one was right, the common word
  was not. The one hit more for "any person" is no wrong place: in `maij:t` the index marks
  `:t` in the passage and not in the whole text. It does that for a word that is written
  against the word before it (also `gouvern„r` in another document: there the passage marks
  `„` and the whole text `r`). The 400 of `s*` are the passages over the 10,000 that the index
  gives (decision 370).
- **Faster too**: the hits of 6,879 passages in 0.13 seconds, was 1.2. Every passage was also
  looked for from the start of the text, which was only needed when it was not found.
- Tests: the two cases in `findHitsInText.spec.ts` (both fail on the code before), and a live
  spec that compares a document of 499 scans for four searches (`findHitsInText.live.spec.ts`).
  The document of 916 scans can't be in that spec: its whole text takes 14 seconds and the
  client waits ten.

### 377. A wildcard of `settlement:` stays within one settlement, one of `language:` fits the name

- **Settlement**: a wildcard was matched against the joined value of the index, so `*` passed
  the comma. `settlement:b*n` found 11,635 documents, with `Batavia,Ceylon` (40), `Batavia,Japan`
  (39) and more among them; Bengalen and Banjarmasin have 11,518, which is what it finds now.
  `hasPart` is one regular expression, `(.*,)?part(,.*)?`, in which `*` is `[^,]*` and `?` is
  `[^,]`. A value without a wildcard is found by the same expression: `settlement:Batavia`
  finds 28,621 documents before and after. The filter and the suggestions use `hasPart` too.
  The separator has to be one character, which the comma is.
- **Language**: a wildcard was matched against the codes of the index (`fra`), while the field
  is written by the English names: `language:Fren*` found nothing, `language:p*` Portuguese and
  not Persian (`fas`). A wildcard now finds the languages whose name or code fits it
  (`findLanguageCodes`), and still the codes that fit the wildcard itself, for a language that
  is not in the list of the search. So `language:f*` is French and also Persian, by its code:
  the field takes both, and the manual says so.
- The index has two languages that the list did not have, Hebrew and Tamil (a document each):
  added, so that `language:Hebrew` finds its document.
- `utils/wildcards.ts` (new) reads a wildcard pattern for both: into a regular expression of
  Elasticsearch for the settlements, and into one of the browser for the names of the languages.

### 378. The globe: a place on the far side takes no pointer (with upstream #192)

- The pointer near the edge of the globe showed the card of a place that was behind it, and a
  click set the filter to it: the projection has a position for every place. This was so before
  task 25, for the dots of 5 pixels; the sized dots of the settlements made the area up to 16.
- **Upstream has the fix in a draft**: PR #192 (jonaschlegel, "Show person places on a globe",
  open since 3 November) has `projectPlace` in `drawMap.ts`, which gives no position for a place
  more than a quarter turn from the middle of the view. Taken as it is, with the same name, and
  used where the pointer is read. When #192 is merged the two changes meet in the same function.
  The rest of #192 (pins for dots, a toolbar, the keyboard) is not taken: it is a draft, and
  another design of the globe.
- The voyages (`overVoyage`) have the same fault and are left as they are: the search draws no
  voyages, and #192 does not change them either.
- Test: half a turn of the globe in three drags, and the pointer over its middle, where the
  places of Ambon are then behind it (`facets.e2e.ts`). It fails on the code before.

### 379. A result shows each settlement of its document, with the card of its own place

- The line of a result showed the joined value of the index, `Batavia,Surat`, as one place with
  one card: that of Batavia, since the record of a document names the first settlement only as
  the place where it was made. 733 documents have a joined value.
- **Now** a tag per settlement. The place of a settlement comes from `settlementPlaces.json`,
  the file that puts the settlements on the globe (decision 367), so the line, the filter and
  the globe agree, and a card needs one request, was two. A settlement that the file does not
  have has a card with its name alone: the file is made for the index that the search names.

### 380. Upstream, for the code of task 25 (the log that the task did not have)

CLAUDE.md asks for this before a task; decisions 364 to 373 do not have it. Checked now, on
9 December 2026 in the evening, against the 56 files that task 25 changes and the open PRs of
globalise-huygens/globalise-research-portal:

- **#192** (jonaschlegel, draft): `packages/map/src/drawMap.ts` and `WorldMap.tsx`. It draws
  pins, adds a toolbar and the keyboard, and skips places on the far side. Task 25 added a
  radius per place to the same two files (decision 367): another change, in other lines, but
  the two will conflict when #192 is merged. Its `projectPlace` is taken (decision 378).
- **#349** (Dependabot): `packages/search/package.json`, versions only.
- **#296** (BasLee, draft, "Draft of vibe branch setup"): the three documents of this branch.
- No open PR touches `packages/router/src/params/facetDefinitions.ts` or
  `packages/searchfield/src/typing.ts`, the other files outside `packages/search` that the task
  changes. #399 is in `router.ts`, #282 and #281 in `SearchField.ts` and `react.tsx`.
- For the code of task 24: #403 (BasLee, draft, decision 353) builds the tree of a filter with
  a map, in the middle of `getHierarchyFacetItems`. Decision 375 changes how that tree is kept
  and labelled, around it. They can be merged by hand; nothing is done twice.
- Nothing upstream does what task 25 does: no settlement or language filter, no passages.

### 381. The branch of task 25 is on that of task 24, and stays there

- The rule is a branch from search-vibe per task. Task 25 was built on the branch of task 24
  because it needs the new index and PR #63 was not merged (decision 364 and the text above it).
  So PR #65 shows the files of both tasks.
- **Left as it is.** The way to undo it is to merge #63 first: then #65 shows task 25 alone.
  That is for a reviewer; a PR is not merged from here. Pointing #65 at the branch of task 24
  was considered and not done: merged there after #63 is in, its commits would not reach
  search-vibe. A rebase is not allowed on a branch with a PR.
- The description of PR #65 says that #63 goes first.

### 382. Checks of the fixes after the review

- `pnpm build` on both branches: on that of task 24, 1,594 unit tests; on that of task 25,
  1,631. Type-check, lint with 0 errors and the same 16 warnings, the app build.
- The live specs (`LIVE_INDEX=true`): 72 of 72 of the documents and the suggestions, and the 4
  of the new `findHitsInText.live.spec.ts`.
- **End-to-end**, the complete run on the branch of task 25 (which has the fixes of task 24),
  three workers, a load of 3: 489 of 489, in 11 minutes. Three tests are new: the snippets of
  `translation:* place:Batavia` (in an existing test), a place on the far side of the globe,
  and a result with two settlements. Each of the three fails on the code before its fix.
- By hand: the result line of a document from Batavia and Surat, with the card of Surat, in a
  screenshot of the dev server.
- Not done: a second review of these fixes in a fresh session, and the screenshots of the PRs
  are those of before.

### 383. Upstream main up to cbd56ad4, the content at af8848e, and the research guides page

- New from upstream: #383 (references on occurrence cards, aligned reference previews on object
  cards, fixed on mobile), only in `packages/object-card` and `ReferencePanel`. PR #66 brings it
  into `main`, this PR into search-vibe; no conflicts, `packages/search` unchanged.
- **The content moves from `4fefe37` to the content repo's `main`, `af8848e`** (14 commits): the
  privacy and MCP pages on the logs of tasks 20 and 20b (#81), edits to bias and limitations and
  the data pages (#82), and nine research guides with an index page (#83). `content:build`: 86
  of 86 pages; its two link warnings (`/thesaurus`, `technical_documentation.md`) were there at
  `4fefe37` too.
- **A broken page found on the way**: the content repo deleted `pages/explore/index.md` on
  8 December (`d9074eb`, Explore out of the navigation), so since decision 324 `/content/explore`
  gave a 404 on search-vibe, and `/content/research-guides` redirected to it. Upstream's own pin
  (`4c1fec5`) still has the page, so upstream main does not have the problem.
- Upstream draft #406 (featured-guides, Jona) makes the app use the new index page. This PR takes
  its hunks of `routeLoaders.ts`, `ContentPageView.tsx`, `ContentHome.tsx`, `siteMap.ts` and
  `SiteFooter.tsx` line for line, so that #406 merges without conflicts later: a page of type
  `guide-index` lists the guides, `explore` shows that page, and the research guides are in the
  footer under "Learn & get started". Its rewrite of `GuideOverview`, the legacy paths in
  `researchGuide.ts` and its tests stay with #406. Upstream #405 (blog in the footer) also
  changes `siteMap.ts` and `SiteFooter.tsx`, and moves its content pin back to `5370295`; that
  pin will be kept at ours when it comes in.
- Other open upstream PRs: #408 (a CI check of test, type-check and lint, which would have caught
  the lint errors of decision 352), #398, #399, #396, #390, and the drafts #403, #394, #389
  (decision 351), #340, #282, #281.
- Checks: `pnpm build` (1,631 unit tests, type-check, lint with 0 errors and the same 16
  warnings, the app build); on `main`'s branch 443 unit tests. End-to-end before the guides fix,
  three workers at a load of 18–26: 488 of 489. The failure, `facets` 95 (Settlement and
  Language, task 25), is flaky on plain search-vibe as well: in rounds of three it failed 2, 1,
  0 and 0 times on this branch and 0, 0, 2 times on search-vibe. After the fix: accessibility,
  catalogue and layout 42 of 42, and by hand `/content/explore` and `/content/research-guides`
  give the index with the nine guides, and a guide links back to it.

### 384. Upstream main up to 48baa36e, and the content at 9887664

- PR #68 brings upstream main into `main` without conflicts: #409 (the documents tab on
  `dateBegin`/`dateEnd`, with a fallback to `startDate`/`endDate`), #403 (the facet tree finds
  its items in a map, with a bench test), #399 (page styles in the initial HTML, record cards
  kept current while loading), #405 (no blog in the footer), #407 (video design), and #410
  (upstream's content pin at `af8848e`, which search-vibe already had).
- **#390 (merged upstream at 11:28 today) was added to both PRs afterwards**: object cards and
  `fetchEntityResource` no longer fetch URIs outside Globalise (Getty and others). search-vibe
  passes its own `enabled` to `entityResourceQueryOptions` in `PillCard`, `RecordPreview`,
  `SettlementPreview` and `ResultsGlobe`, which replaces upstream's new `isInternalUri` check
  there; that is harmless, because `fetchEntityResource` itself returns nothing for an external
  URI without fetching, so nothing was changed.
- **#409 and task 24 do the same thing.** search-vibe already searches the dated index
  (`documentsIndex` in `fields/tabs.ts`) with `dateBegin`/`dateEnd` (decision 353 and after),
  so search-vibe's `documentsTypes.ts`, `index.ts` and `toResult.ts` are kept. Upstream's
  `facets.ts` stays deleted, because the filters of the documents tab are in `fields/facets.ts`.
  Upstream's fallback to `startDate` is not needed: the dated index has no such fields.
- **#403 was taken into search-vibe's own tree code.** `hierarchyFacetItems.server.ts` on
  search-vibe labels a level by its path (`getPathLabel`) and labels concepts from the
  thesaurus afterwards. Upstream's `toHierarchyFacetTree` with its map was taken over with that
  label function, `(path) => string`, so the bench passes `() => ''` instead of `() => []`.
- #405 dropped the blog link from the footer. The research guides index from upstream draft
  #406 (decision 383) stays in the footer. #406 was closed today without being merged, so
  those hunks are now only on search-vibe.
- **The content moves from `af8848e` to the content repo's `main`, `9887664`**: a new
  ontology page (`/content/ontology`), longer data model, access and overview pages, research
  guides updated to the new globalise.nl search, the Visser and Maluku themes on the home page,
  and the new introduction video. No pages were removed.
- Checks: `pnpm build` (1,641 unit tests, type-check, lint with 0 errors and the same 16
  warnings, the app build); on `main`'s branch 453 unit tests. `content:build` builds every page,
  with five warnings (an empty hero in the Twente guide, the links `/search`, `/catalog`,
  `/thesaurus` and `technical_documentation.md`), the same five as at `af8848e`. End-to-end
  before #390, three workers at a load of 20–29: 489 of 489. After #390: pill cards, catalogue,
  opened result, facets, accessibility and result list 195 of 195. By hand, `/content/ontology`,
  `/content/research-guides` and `/content/explore` load.

### 395. Upstream main up to a5f6dfe1

- PR #72 brings upstream main into `main` without conflicts: #396 (documents in the manifest
  viewer's table of contents handled better, no pointer cursor on a document header that can't
  be clicked, no footer on any record page), #418 (upstream's documents tab on
  `annotated-documents.2026.12.09`), #412 (the catalogue footer in place) and #419 (*next*
  within the pane-sync threshold now goes to the hit: a canvas chosen from outside the panes,
  `source === 'external'`, is no longer held back by the guard against update loops).
- **#418 conflicts with task 24, which did the same.** search-vibe names its dated index once,
  `documentsIndex` in `fields/tabs.ts`, already `annotated-documents.2026.12.09`; search-vibe's
  `indices/documents/index.ts` is kept. Task 26 (PR #71, open) moves that name to the index of
  10 December; this merge does not touch it.
- #419 also helps search-vibe's own way from a snippet to its hit in the viewer (tasks 8 and
  21), which goes through `selectSearchHit`; nothing was changed for it.
- Checks: `pnpm build` (1,642 unit tests, type-check, lint with 0 errors and the same 16
  warnings, the app build); on `main`'s branch 454 unit tests. End-to-end, three workers at a
  load of 16–26: 487 of 489, two flaky that passed on a retry, both in `snippets` "opens the scan
  of a snippet with its hit highlighted" (`"prins eugenius"`, `"slaven Batavia"~5`).
- **`"slaven Batavia"~5` is flaky on plain search-vibe too** (3 of 12, then 0 of 12, against
  5 of 12 and 2 of 12 on this merge, back to back). The test opens the first snippet that has
  loaded. When that is inventory 3970, scan 2383, the snippet marks `Batavia „tantie aan hunne
  slaven` as one passage, but the viewer makes two hits of it (`Batavia`, then `tantie aan
  hunne slaven`, "1 of 2"). The viewer does this on both branches, after a click or with the
  link loaded directly, so #419 does not cause it. Left as it is here; it belongs to a
  task on the snippets.
- Open upstream PRs that touch the same code: #422 (scrolling to a hit undone by Virtuoso's
  retry scroll) is the next fix after #419 and comes in with a later merge of main; the old
  drafts #161 (document start markers, `TocDocument.tsx`) and #168 (entity panel,
  `metadata.css`) will meet #396 when they are revived. Nothing to build on now.

### 396. The content at 07881a8

- The content moves from `9887664` to the content repo's `main`, `07881a8` (its PRs #95–#99,
  Stella Verkijk's pages on events). The event ontology page gets a "Figures" section with
  three figures (the taxonomy of the dynamic events, the 20 event classes recognised most
  often, the annotations per category). The technical documentation gets its event
  detection method, the training data (280 scans annotated by hand, 18 for testing),
  GloBERTise, ROBE and two tables of scores. "How the data was produced" and "Bias &
  limitations" change a few lines. No pages were added or removed.
- The figures are on `id.globalise.nl/…/static/media/`, which redirects to the object store
  like the other content images; all three load (PNG, 83–306 kB).
- The anchor `#eventportalcategories` on the event ontology page stays; nothing in the search
  links into these pages by an anchor.
- Checks: `content:build` builds all 87 pages with four warnings (the Twente hero, `/search`,
  `/catalog`, `/thesaurus`). That is one fewer than at `9887664`: the link to
  `technical_documentation.md` is fixed. On the dev server, the event ontology page shows its
  three figures, the technical documentation its 18 tables, and the production and bias pages
  load.

### 401. Upstream main up to 68c075e2

- PR #76 brings upstream main into `main`: #422 (scrolling to a hit in the transcription is
  no longer undone by Virtuoso's retry scroll: the viewer waits until Virtuoso has measured
  the page, then scrolls the hit to the middle) and #397 (the image runs `pnpm build`, so
  tests, type-check and lint, not only the app build; small test and lint fixes with it).
- Two conflicts on `main`, both taken from upstream: it fixed the same things as the fork's
  own commits `b218647f` (Node types for the e2e package) and `67be1c58` (the old-host test
  of `findTranslation`). `main` now differs from upstream only in the fork's own files. Into
  search-vibe it merges without conflicts; nothing of search-vibe touches these files.
- **Since #397 the image build runs search-vibe's unit tests as well**, in `node:26-alpine`
  without the offset database. No unit test reads that database, and the three `*.live.spec.ts`
  files that ask the live index (76 tests) are skipped unless `LIVE_INDEX=true`, so the image
  runs the same 1,643 tests as a dev machine.
- #422 helps search-vibe's way from a snippet to its hit in the viewer (tasks 8 and 21): the
  viewer no longer jumps back above the hit after the first scroll.
- Open upstream PRs that touch the same code: #340 (draft: `config.json` makes Elasticsearch
  and Kweepeer configurable) changes the Dockerfile too, and #161 (document start markers)
  the transcription; nothing to build on now.
- Checks: `pnpm build` (1,643 unit tests, type-check, lint with 0 errors and 15 warnings, one
  fewer, the app build); on `main`'s branch 455 unit tests, and its image build, which now runs
  them, passed. End-to-end, three workers at a load of 22–26: 487 of 489, two flaky that passed
  on a retry, the same two as at decision 395 (`snippets` "opens the scan of a snippet with its
  hit highlighted", `"prins eugenius"` and `"slaven Batavia"~5`).
- **#422 does not make those two worse.** Repeated against plain search-vibe on its own dev
  server, back to back, four rounds of 12 each: 10 failures on this merge, 9 on search-vibe.
  `"slaven Batavia"~5` fails as at decision 395 (the viewer makes two hits of the passage);
  `"prins eugenius"` sometimes finds the highlight still empty, on both branches.

## Task 27: the thesaurus of the Concepts tab as one filter (11 December 2026)

Lodewijk, on 11 December: what is the difference between the filters "Concept scheme" and
"Broader concept" of the Concepts tab, and can they not be one hierarchical filter? After the
answer: build it, and call it "Concept scheme". Branch `search-vibe-27-concept-scheme-filter`,
from search-vibe, in the worktree `../grp-experimental-concept-scheme`. It does not need the
index of 10 December, so it is not on the branch of task 26 (PR #71, which waits for that
index); the decisions of task 26 are 385 to 394, and 395 and 396 are a merge of upstream main.

### 397. One tree: the schemes, their top concepts, and the concepts below them (overwrites decision 104)

- **What was there.** Two filters of the same thesaurus: "Concept scheme", a list of the 17
  schemes (`conceptScheme`), and "Broader concept", the tree of the ways (`conceptPath`), which
  starts at the 98 top concepts. They were apart because a scheme is no concept and no way
  starts at one (decision 104, from before the index had the ways).
- **Upstream.** No open PR touches the filters of the records; #414 (BasLee) moves
  `toHierarchyFacetTree`, the tree of the archive and the document types, which is another
  component.
- **The data fits one tree** (counted in the 9,335 concepts): every concept has a scheme and a
  way; the top of every way is in a scheme that the concept itself is in; 93 of the 98 top
  concepts are in one scheme, 5 in two (*built environment* and *natural landscapes* in Place
  types and in Necessary Reunions Places, and three others).
- **The tree**: a scheme, with the number of results that are in it; below it the top concepts
  that are in that scheme themselves, each with the tree that it had. A top in two schemes is
  under both, with the same numbers, and ticked in both, as a concept with two broader concepts
  already was.
- **A scheme with one top concept skips it**: Commodities opens to *food and live animals*, not
  to a row *commodities* that says the same. Decided by the tops of a scheme in the index as a
  whole, not by those of a search, so that the tree has the same shape for every search.
- **What a tick is**: a scheme is the concepts in that scheme; a level is the concepts below
  it, whatever their scheme. So a level under two schemes is one set, and the two rows say the
  same.
- **No change of the index, and no list of schemes in the filter** (`toGroupedTreeQuery`): a
  scheme is in no way and a concept in no scheme field, so the filter asks for a value in both
  readings, and the wrong one finds nothing.
- **The + of a row** writes what it wrote: a scheme as a `scheme:` pill, a concept as a
  `concept:` pill.
- **Addresses from before** keep working: `concepts.scheme=<scheme>` is the same value, and
  `concepts.broader=<way>` is read as a value of the tree (`formerKeys`); the address is
  written with the new key at the next change of a filter.
- **Collection stays a filter of its own**: 56 concepts in three collections, across the
  schemes.
- **The label** is "Concept scheme", as he asked.

### 398. Checks of task 27

- `pnpm build`: the unit tests, type-check, lint (0 errors) and the build of the app.
- End-to-end, on the dev server of the branch (port 5200), three workers: the filters, the
  addresses and the pill cards, 119 of 119. New there: the one tree (a scheme, its top
  concepts, a level, the value in the address), Commodities without its one top, and an
  address of "Broader concept".
- By hand: ticking *Place types* gives 384 concepts and *military occupations* 306, as their
  rows say; the + of *Occupations* writes the scheme pill (2,402 concepts).

## Task 28: a button back to the search results in the viewer (11 December 2026)

Lodewijk, on 11 December: "can we implement the back to search button? I'd like it to appear in
the viewer, in the footer bar, left of the scan picker. I know that this is outside of our remit
according to the instructions in this portal, but I'd like it anyway. Use a Google material
button like all the other buttons in this portal. First show me a mockup; build it after I
approve." And a mockup for the phone. Branch `search-vibe-28-back-to-search`, from search-vibe,
in the worktree `../grp-experimental-back-to-search`. The decisions of task 26 are 385 to 394
and those of task 27 are 397 and 398, on their own branches (PRs #71 and #74).

### 399. The button: an arrow with "Search results", before the scan navigation (overwrites "not built" of decision 337)

- **In the viewer, at his word.** Decision 337 left the button to the dev team, with what it
  needs (`getOpenedSearchHref`), because the viewer is theirs. He asked for it here, knowing
  that. The change in the viewer is kept small and general: a place at the start of the bottom
  bar (`bottomStart`), and a button for a way back (`ManifestBackButton`) that knows nothing of
  the search.
- **Upstream.** No issue or PR builds a way back. Open PRs in the same folder, none in the
  bottom bar: #161 (document start markers; `ManifestViewer.tsx`, the layouts), #168 (the entity
  panel; `ManifestLayout.css`), #394 (the highlight menu). #161 changes the lines around the
  parts of `ManifestViewer` and will need a merge by hand there.
- **The mockups**: three for the desktop (an arrow with a label; a "manage search" icon alone;
  an arrow alone) and three for a phone (the arrow at the start of the scan row; the same with
  a divider; a row of its own with the label), drawn into the viewer as it runs. He chose the
  arrow with the label for the desktop and the arrow with a divider for the phone.
- **The label** is "Search results", and the tooltip and the name of the button "Back to search
  results". The other buttons of the bar are arrows between scans and hits: an arrow alone
  would read as one more of those.
- **The icon** is the back arrow of the Material icons that the portal has (`IconArrowLeftAlt`
  of `@globalise/design`), in the button of the bar (`ToolButton`, with its tooltip), as the
  other buttons are.
- **On a phone** it is in the row of the scan navigation, at its start, as large as a finger
  needs, with a divider; a row of its own would take a third row of the screen.
- **When it is there**: when a result was opened from a search in this tab of the browser
  (decision 339), wherever the reader went from there. Not in a viewer that was opened by its
  address.
- **Where it leads**: to the address of that search, where the page comes back to the result
  that was opened (decision 335). With the router, so the page is not loaded anew: 0.2 to 0.7
  seconds in a script.
- **Inside the group of the scan navigation**, not next to it: on a phone the group is the row,
  and one place serves both layouts.
- **Not on the object cards**: not asked.

### 400. Checks of task 28, and a test that fails without this change

- `pnpm build`: the unit tests, type-check, lint (0 errors) and the build of the app.
- End-to-end on the dev server of the branch (port 5201), three workers: the way back, from
  the search to the viewer, the phone, accessibility and the snippets, 80 of 81. New: the
  button is in the bar before the scan navigation with its label and tooltip, leads back to
  the snippet after other scans without loading the page anew, is not there in a viewer opened
  by its address, and on a phone is the arrow alone and leads back.
- **The one that fails** is of task 21 and not of this change: "comes back to it from a link
  to the address of the search" finds the snippet at 0.228 of the height of the page, where it
  expects more than 0.25. The same on the branch of task 27, which has nothing of this task, 3
  times of 3. It is the page that is loaded anew by its address; the button does not load the
  page anew, and its own test finds the snippet in the middle. To look at: whether the room that
  the snippets above keep changed with a merge of upstream main.


## Task 26: the documents index of 10 December 2026, the + menu by thing, and sized dots (10 December 2026)

Lodewijk, on 10 December: a new index is being built, `annotated-documents.2026.12.10`, whose
`annotatedText` has the classes of the entities and the events and links to the reference data;
confirm, and make the search work with it, so that it can go live when the index is complete. The
+ menu is to follow it: its Mentions as the entity tabs are (Person, Place, Ship, Organisation and
polity, Concept, Event), with at the second level what the texts tag of each; Event as the seven
categories with their events, dynamic and static; Concept as the thesaurus to explore, from the
top entries that are tagged, not split into too many. Not in the text: country, voyages, "active
as". An end-to-end check that every item of the + menu finds something. And two smaller things:
advice on a better name for "Map" in the filters of the documents, and the circles of the globes
of the other tabs sized by their number, as on the Documents tab. Branch
`search-vibe-26-annotation-tokens`, in the worktree `../grp-experimental-annotation-tokens`.

### 385. What was there: upstream, and the index of 10 December

- **Upstream.** `main` is at 34a3c0c4: four commits ahead of what search-vibe has (#396, the
  navigation of the table of contents of the viewer; nothing of the search). To merge through a
  PR of its own. No open or merged PR follows the new index: #409 (merged, in search-vibe since
  decision 384) is the date fields of the index of 9 December. Open PRs near this code: #414
  (BasLee: `toHierarchyFacetTree` in a file of its own; the facet trees, not touched here),
  #192 (draft: the globe of the places of a person, in `@globalise/map`, which this task does
  not change), #394 (draft: the highlighting of events in the viewer, by category), #281 and
  #282 (drafts: the query guide).
- **The index** was created at 10:59 UTC and is being filled: 880 documents at 11:08, 3,877 at
  12:50 (of 51 inventory numbers, up to 1689), of the 337,830 of the index of 9 December. At
  that pace it takes days; whether this is a first part or the whole run is a question for the
  indexing. Everything below was counted in the 929 documents of 11:10 (506,313 tagged words).
- **The mapping** is that of 9 December, with `settlementId` (keyword; empty in every document)
  and `translation` now with the analyzer of the text, offsets and a word count
  (`translation.tokenCount`). `professionIdPaths` is still empty.
- **The tokens of a tagged word**, as before one word per annotation:

  | Token | What | Words |
  | --- | --- | --- |
  | `ner:<Type>` | the seven types of 9 December | 360,970 |
  | `nerClass:<class>` | 15 classes: `per_name`, `loc_name`, `cmty_quant`, `prf`, `cmty_name`, `date`, `ship_type`, `per_attr`, `ship`, `doc`, `loc_adj`, `org`, `cmty_qual`, `eth_rel`, `status` | 348,540 |
  | `events:<Class>` | a class of the event ontology; 74 of the 75 occur (not `Mutiny`) | 161,712 |
  | `eventClass:thesaurus:<id>` | the category of that class: one of seven concepts of the thesaurus | 161,712 |
  | `thesaurus:<id>` | the concept that the word is linked to | 98,917 |
  | `place:<id>` | the place | 27,476 |
  | `person:<id>` | the person | 1,202 |
  | `ship:<id>` | the ship | 227 |
  | `group:<id>` | the organisation (only `ORG_1`, the Company) | 44 |
  | `polity:<id>` | the polity | 3 |

  The 28 event types of decision 186 are gone, and so are `placeId:` and `personId:`. The names
  are not those that decision 372 suggested (`events:` holds the class, `eventClass:` the
  category); Lodewijk: they are final.
- **Every class of an event is in one category**, and the seven concepts have the labels that the
  search had for the categories; their records list the classes of each (`identifier`).
- **How much is linked**, per class: ship types 93%, occupations 71%, person attributes 69%,
  documents 66%, ethno-religious appellations 61%, commodities 57%, place names 53%,
  organisations 42% (to the type of organisation), words derived from a place name 27%, names of
  persons 2%, names of ships 2%. A word can have more than one link of a kind (3,458 words two
  concepts, 22 two places).
- **Whether the links lead to a record**: 1,052 of 1,053 concepts, 364 of 368 places, both
  polities and the organisation; 32 of 45 persons (not `GM_Femke_…` and `Madison_persons_…`,
  27 of 1,202 mentions) and 10 of 29 ships (not 19 of the 20 `leenstra_ship…`, 175 of 227
  mentions). For the indexing or the reference data.

### 386. A field of what is tagged is a class of mentions

- The registry said for a field in which type of annotation its words are (`ner:Person` for
  `person:`, `profession:` and `role:` alike). It now says in which classes
  (`by: 'mention'`, `classes`): `person:` is the names of persons, `place:` the names of places,
  `ship:` the names of ships, `organisation:` what is tagged as an organisation, `origin:` the
  words that are derived from the name of a place (labelled "Associated place", as Lodewijk
  calls it; also written `associated:`).
- **New fields** for the classes that had none: `attribute:` (`per_attr`), `shiptype:`
  (`ship_type`), `commodity:` (`cmty_name` and `cmty_qual` together, as he asked) and
  `document:` (`doc`: a document that a text mentions; labelled "Document reference", next to
  `doctype:` for the type of a document itself). `profession:`, `status:` and `identity:` are
  the classes `prf`, `status` and `eth_rel`.
- **Gone**: `role:` (the words inside anything of a person; `profession:` and `attribute:` now
  have those) and `voyage:` (he: the texts have no voyages; `Voyage` is an event class). A query
  with one of them says that it is no field.
- **"Any …" is a class**: `profession:*` is every tagged occupation, where it was every tagged
  person. The line under the bar reads it so ("any occupation"), and every such field can follow
  `NOT IN`.
- **A typed value of a kind of concepts is two things**: the concepts with that label, with what
  is below them, and the word itself inside a mention of the class, linked or not. Between a
  third and nearly all of a class is not linked (commodity qualities 97%), and those words were
  out of reach. A wildcard is about the words alone (`profession:*coopm*`): looked up as labels,
  it named too many concepts for one request. A picked concept is its concept alone.
- **The earlier fields** still work where they can: `type:place` is every word of the type
  (`ner:Place`: names and derived words), `placeId:` the links to places, `personId:` those to
  concepts.
- **Not built, and a question**: fields for the two classes that are left, `cmty_quant`
  (quantities) and `date`. And `org` is linked to the type of the organisation (a concept, 42%),
  which no field searches by itself; `concept:` finds it.

### 387. A picked record: where the text is linked to it, and for most kinds by its spellings too

- **A place** is found where a place name is linked to it (`place:<id>` inside `loc_name`), as it
  was by `placeId:`. The link is also on the words that are derived from the name, which
  `origin:` finds; `place:` no longer finds those.
- **A person, a ship and an organisation** are found where a name is linked to them and by every
  spelling of their record inside a name of their kind, as before. 2% of the names of persons
  and ships are linked: the link alone would find next to nothing, and it finds the mentions in
  another spelling than the record has.
- **A polity** was "place mentions with its names". It is now the organisations and the places
  (`org`, `loc_name`, `loc_adj`) with its names, and where a word is linked to a picked polity.
  The notice above the results says so.
- **Not chosen**: the spellings for a place too. More than half of the place names are linked,
  and a name without a link is as often another place with that name.

### 388. The events are the event ontology (overwrites decision 186 where it has the 28 types, and answers 369 and 371)

- `fields/annotationTypes.ts` has the 75 classes with their English and Dutch label, their
  category and whether they are static, from the content page `event-ontology` (57 dynamic, 18
  static). The English label is the name of the class in words ("Being at a place").
- **A category is one token** (`eventClass:thesaurus:<id>`), so `event:"Movement & transport"`
  is exact and small, and "any event" is the seven of them.
- **Two classes have a sign in their name** (`HavingInternalState+`, `-`), which the query
  language does not take in a word: they are labelled "Improved state" and "Deteriorated
  state", after their Dutch labels, and written by that label.
- **The line under the bar** reads a class by its label: "the event “Arriving”". "A payment"
  read well for the old types; "an arriving" does not.
- `event:Payment` and the other old types are no events now: the bar says so. A payment is
  `event:"Financial transaction"` or `event:betaling`.

### 389. The concepts below a concept come from the thesaurus, and only those that are tagged

- **The problem.** The text has a token for a concept and none for what is above it, so a group
  is searched by naming every concept in it. The search server takes requests of 10,000 bytes
  (decision 343): some 400 concepts. The search read the concepts below a concept from the ways
  of the persons (decision 359), which have no commodities, ship types or documents. The
  thesaurus has all of them: 9,335 concepts, with 4,099 below *commodities* and 2,314 below
  *occupations by activity group*.
- **What did not work.** A pattern over the first letters of the ids, in place of a list:
  `index.max_regex_length` is 1,000 characters. Asking the index which tokens it has:
  `_terms_enum` is closed by the server in front of it, and the field can't be aggregated.
- **What does**: the search keeps the thesaurus (`elasticsearch/thesaurus.server.ts`): every
  concept with its label and the ways to it, read in two requests, and for each the number of
  documents that are tagged with it, which is 9,335 small searches sent together, in under a
  second on the full index (300 of them take 0.05 s). Kept for an hour. A search for a concept
  names it and the concepts below it that a text is tagged with: 1,478 of the 9,335 in the
  first 3,166 documents.
- **What it replaces**: the ways of the documents and the persons as the source of the
  hierarchy (the aggregations with patterns in `conceptSuggestions.server.ts` and
  `resolveQuery.server.ts`). The suggestions read where a concept sits from the same thesaurus.
- **What is left**: a group that names more tagged concepts than a request takes. Today that
  is *commodities* as a whole. Such a group has no number in the tree and no "All of …"; it is
  opened, and "any commodity" (`commodity:*`) is one level up. As the index fills, more groups
  may get there; when the server takes large requests again (decision 343), none.
- The first search for a concept after an hour waits a second for the thesaurus. Not warmed up
  at the start of the server: a failure there would stop it.

### 390. The + menu: the mentions as the tabs, and the thesaurus from the kinds that are tagged

- **The things** are Person, Place, Ship, Organisation / polity, Concept, Event
  (`mentionThings`), and a field says which it is listed with (`listedWith`, in place of
  `partOf`): `origin:` with Person and Place, `organisation:` and `polity:` with Place and with
  Organisation / polity, as he listed them.

  | Thing | Fields |
  | --- | --- |
  | Person | `person:` `profession:` `attribute:` `identity:` `status:` `origin:` |
  | Place | `place:` `origin:` `organisation:` `polity:` |
  | Ship | `ship:` `shiptype:` |
  | Organisation / polity | `organisation:` `polity:` |
  | Concept | `concept:` `commodity:` `document:` |
  | Event | `event:` |

- **Concept** opens the thesaurus from seven kinds: Occupations, Person attributes, Ethnic,
  religious and caste categories, Statuses, Ship types, Commodities, Documents. A kind is a
  field with `roots` in the registry, the concepts at the top of what it is about:

  | Kind | Tops of the thesaurus |
  | --- | --- |
  | Occupations | occupations by activity group, occupations by context, rank, professions [South Asia Glossary], occupations [Japan Glossary] |
  | Person attributes | form of address, human being, identity, people by relationship |
  | Ethnic, religious and caste categories | religious group, ethnicity, demonym, caste, and those of the two glossaries |
  | Statuses | status |
  | Ship types | watercraft |
  | Commodities | commodities, commodity [South Asia Glossary], commodities [Japan Glossary] |
  | Documents | document |

  A kind with one top starts right below it. What is picked below a kind is a pill of its
  field, and the kind itself is `field:*`. The tops are named by id in the registry: the
  thesaurus has more at its top than the texts are tagged with (*active as*, *relationship*,
  *unclassified*), and a class is spread over several.
- **Person attributes is a kind that he did not name.** He listed `per_attr` among the classes
  of the concepts, and its words are linked to tops that none of the six kinds has. To take out
  if seven is one too many.
- **Only what is tagged is in the tree**, at most sixty of a level, the most tagged first
  (the list of the bar keeps eight).
- **A row "Reference data"** has `country:`, `scheme:` and `collection:`: no text is tagged with
  them, so they left the mentions, and they are not about a document. The menu still has
  everything that one can search with (task 9).
- "Active as" is a top of the thesaurus that the tree no longer has; `voyage:` is gone (386).

### 391. The dots of the globe are sized on every tab (adds to decision 367)

- Every place of the globe comes with its number of results, and its dot is sized by it; a place
  with two ways to it has the most of the two.
- **The size**: the area of a dot is as many times that of the smallest as its place has
  results, up to 16 pixels for the place with the most; when that does not fit, the share of the
  most, as on the Documents tab. So two persons are not a dot of 16 pixels. The smallest dot is
  2 to 4 pixels by the number of places, as the dots were.
- A region is a large dot: it has everything within it, as its row in the filter does.
- **The name "Map"** (advice, nothing changed): on the Documents tab the dots are the
  settlements that the documents were sent from, not the places in them, which "Map" does not
  say. "Settlement map" there, next to the Settlement filter, and "Place map" on the other
  tabs, next to their Place filter.

### 392. The end-to-end check of the + menu, and what it found

- `queryBuilderFinds.e2e.ts` clicks through the menu and searches: the example of every item
  and of every field of a thing, every way to search a mention (any of the kind, a word in the
  mentions, a known record), every
  event class under each category with all of the category, the seven kinds of concepts with
  the concepts right below them, and the first value of the tree of every field with one. Each
  has to list a result: on the Documents tab, or for the three fields of reference data on the
  tab of their records. A page starts from a phrase that finds nothing, so that a result is one
  of what the menu wrote. 18 tests, three minutes with four workers.
- **Not all of the tree**: below the first level under a kind the tree is as deep as the
  thesaurus.
- **Found**: a wildcard of one letter in a mention (`person:*e*`) is answered by the search
  server with an error of its own ("expanded to too many terms"), which the page shows as it
  is. It was so before this task. Not changed here; to do: the message of a wildcard that is too
  broad.
- **The examples of the menu** find something in the first documents of the index too:
  `"schepen ende jachten"`, `p?per`, `peper AND nagelen`, `place:Bantam`, `year:1610-1620`,
  `settlement:Bantam`.

### 393. Not done, and what waits for the complete index

- **The numbers in MANUAL.md** for what is tagged have "–": they are counted when the index is
  complete (the queries are in the tables).
- **The end-to-end tests as a whole** expect documents of every period (Batavia in 1680–1690,
  Hendrick Swaardecroon), and the live specs too. On the index as far as it is filled: the new
  test 18 of 18; the menu and the suggestions 84 of 89, the five on documents that are not
  there yet (a second "Jakarta" without documents among ten suggestions, the documents of a
  picked person, a list of ten); the live specs 74 of 81, the seven for the same reason. To
  run in full before the search goes live.
- **`settlementPlaces.json`** is that of 9 December: the 26 settlements that the new index has
  so far are in it. To make again when the index is complete (`settlements:build`).
- **The code that repairs repeated text** stays (decision 361).
- **The MCP server** (`globalise-mcp`) needs the same tokens before the alias moves.
- **Upstream main** is four commits ahead (385): a merge of its own.

### 394. Checks of task 26

- `pnpm build`: the unit tests, type-check, lint (0 errors) and the build of the app.
- By hand on the dev server (port 5199): the + menu with each thing open, the tree of the
  concepts and of the events, `(place:Bantam event:Arriving)~5` with both sides marked in the
  snippets, a picked commodity, and the globes of the Persons, Places, Ships and Documents tabs.

## Task 12, second run: everything as one branch, and a search that says what it does (11 December 2026)

Lodewijk, on 11 December: run task 12 ("Hardening and the user guide") again, on `search-vibe`
together with every open pull request into it, so that all of it is tested and reviewed as one
before anything is merged. The focus: the search used shortcuts to find some entities (names as
text, word lists, variants, approximations); the index of 10 December has the data itself, so
every field, filter, suggestion, pill and + menu entry is checked for whether what the user is
offered is what is sent to Elasticsearch. A search for an identified entity is to find what the
references on its object card list. No more filling of index gaps in the app: this index is
final. Two rounds of adversarial review by independent agents, in which the scope of a task is
no criterion. Branch `search-vibe-12-hardening-2`, in the worktree
`../grp-experimental-hardening-2` (dev server on port 5202; a second worktree,
`../grp-experimental-hardening-2-e2e`, to run the end-to-end tests while the code changes).

### 402. One branch with seven pull requests

- **Merged, each with a merge commit**, in this order: #77 (main with upstream up to 68c075e2),
  #74 (task 27), #75 (task 28), #71 (task 26, the index of 10 December), and the Dependabot
  branches #46 (38 minor and patch updates), #47 (`@stylistic/eslint-plugin` 5 → 6) and #48
  (versor 0.2 → 1.0). #45 targets `main` and is left out. Only `DECISIONS.md` conflicted (three
  times, at its end): every side is kept, so the numbers are not in order there (395, 396, 401,
  397–400, 385–394). #47 also conflicted with #46 in `package.json` and the lock file: both
  versions taken, the lock file made again with `pnpm install`.
- **`pnpm build` after every merge**: 1,643 unit tests after #77, 1,659 after #74 and #75, 1,683
  after #71, and the same after the three Dependabot branches, once the following was fixed.
- **#46** (typescript-eslint 8.74, eslint 10.16): ten lint errors. An unused default import of
  React in four files (three of the viewer's, one of the search bar: the JSX runtime needs
  none), an object cast straight to the Elasticsearch client in one spec, and Playwright's
  `noWaitAfter`, which is marked as deprecated because it becomes the default: still needed
  until then, kept with a note. Playwright 1.65 needs a newer Chromium (`playwright install
  chromium`).
- **#47**: lint passes on `@stylistic` 6 with 0 errors. It prints once that
  `object-curly-spacing` is replaced by `list-style`. That rule also checks the line breaks
  inside every pair of brackets: 951 places in all packages, most of them the dev team's. The
  rule stays as it is, with a note in `eslint.config.mjs`: a choice of style for the dev team.
- **#48**: versor 1.0.1 has the same functions as 0.2 (`versor()`, `cartesian`, `delta`,
  `multiply`, `rotation`) and now its own types, so the hand-written `versor.d.ts` of
  `packages/map` is removed (it named a type that did not exist). `handleDrag.ts` needed no
  change. In the library `rotation()` is computed in another way near the poles. The package
  moved from `Fil/versor` to `d3/versor`; its built file was read: quaternion arithmetic only.
- **From here on every fix is on this branch**, also those in the code of tasks 26–28. The pull
  requests #71, #74, #75, #77 and #46–#48 get no more commits: GitHub marks them as merged when
  this branch is.

### 403. What was there: upstream, the indexes, and a search server that takes 1 MB again

- **Upstream** (`globalise-huygens/globalise-research-portal`), open pull requests near this
  code: #414 (BasLee: `toHierarchyFacetTree` in a file of its own; the facet trees of the
  documents, not changed here), #394 (Jona: one control for the highlighting of entities and
  events in the viewer, with the event categories), #408 (Jona: CI checks and mocked e2e tests;
  conflicts with upstream main itself), #416 (duplicate React keys in the viewer), #349 (the
  same 38 updates as #46 here), #192 (draft: the globe of a person's places), #281/#282
  (drafts: the query guide), #340 (draft: the addresses of Elasticsearch and kweepeer from a
  config file). None changes how a query is compiled, read or suggested: nothing to build on.
- **The documents index** `annotated-documents.2026.12.10` is still being filled: 255,584
  documents at 20:45, 268,629 at 21:29 (of 337,830), about 300 a minute. Its mapping is that of
  decision 385. In what is there:
  - `settlementId` is in every document and empty in every document; `professionIdPaths` is
    empty; `language` is filled for 254,664 of 256,287.
  - Documents with a link of each kind: a place 250,484 (of 252,763 with a place name), a
    person 189,810 (of 250,460 with a name of a person), a ship 65,100 (of 172,381), an
    organisation 8,212 (of 232,967), a polity 1,673. Far more than the first 929 documents
    suggested (decision 385: 2% of the names of persons).
- **The object cards** list the corpus mentions of a person, a place and a ship
  (`<id>.annotations`, the "References" of the card): Jakarta 1,104,086, Hendrick Swaardecroon
  13,193. A concept, a polity and an organisation have no such list.
- **The search server takes requests of 1 MiB again** (decision 409).
- **The other indexes** are as on 10 December; `ship-objects` has a first or a last date for
  some 22,500 of its 23,395 ships (decision 410).

### 404. By identity or by name: a picked record is the words that are linked to it (overwrites decision 387)

- **What was offered and what was searched.** A suggestion that was picked is a pill with the
  icon of a person, and its card said "Only this record, however it is written in a text". The
  query was: a name of a person that is linked to the record, *or* any spelling of the record
  as words inside a tagged name. The second half is a search by name, of whoever has the name:
  the shortcut of the indexes without links (#122: "by every spelling of its record, because
  the current documents index links only places").
- **Now**: a picked person, place, ship, organisation or polity is the words that the index
  links to it (`person:<id>`, `place:<id>`, `ship:<id>`, `group:<id>`, `polity:<id>`), and
  nothing else. No class is asked with it: these are the mentions that the object card lists,
  so the search and the card agree. Swaardecroon: 4,862 → 4,852 documents (the card: 13,193
  mentions in the complete data).
- **A picked place** was its links inside a place name only (decision 387). It is now every
  word that is linked to it, the derived words too (*Bataviase*): Jakarta 144,455 → 149,755.
  `origin:` with a picked place keeps to the derived words (`linkedInClasses` in the registry).
- **A name that is typed** (`person:"Hendrick Swaardecroon"`) is as it was: the words inside a
  mention of the class, linked or not. The card of a pill offers it as the second way, and
  says of each way what it finds in the documents.
- **Removed**: `names: true` and the `by: 'names'` of the documents in the registry,
  `namesInterval` and `names` in the compiler, the lookup of the spellings of a picked record
  (`resolveQuery`), the names that the suggestions handed to their counts (`known` of
  `countDocuments`). A picked record needs no lookup at all in the documents.
- **A place without a record of its own** (a place of GeoNames, from the Place filter of
  another tab) was searched by its name inside a place name. It is linked to no text: the
  Documents tab finds nothing for it, and a line says so and offers the name as words.
- **The earlier `placeId:`** finds what a picked place finds. **`personId:`** searched the
  links to concepts under the name of a person (the index before had the concepts of a person
  so): it now finds the links to a person or to a concept with the id. Both stay for old
  links, and are in no menu.
- **A pill of a type that is no field** (`@{voyage|…|retour}`, only from an old or hand-made
  link) is searched as its label, as words, as before; a line now says so, as the bar does for
  a field that is none.
- **A question for Lodewijk**: a name that the data has not linked is no longer found by
  picking the record. The other way is one click in the card of the pill. Should a picked
  record offer both at once ("and the name where it is not linked")? Not built: it is the
  expansion that this task takes out, and it would need a visible control.

### 405. A polity is found where a word is linked to it (overwrites decision 387 and the notice of #122)

- The texts have no class for polities. `polity:` searched the names of the polity records
  inside what is tagged as an organisation or a place, with a line above the results ("Few
  polities are linked in the text; also showing …"): a search by name under the pill of a
  polity. 32 of the 277 polities are linked in the texts, in some 1,700 documents (Mataram 791,
  Buton 351, Palembang 314).
- **Now** (`by: 'link'`): a picked polity is the words that are linked to it. A name that is
  typed is every polity with that name, or with a dynasty or ruler of that name, each by its
  links; it reads "a polity named “Mataram” (linked mentions)". The name as words is
  `organisation:` or `place:`, and the + menu says so. `polity:Siam`: 1,671 → 5 documents;
  `polity:Mataram` 791. The notice is gone: nothing is searched in another way than it reads.
- **On the Places tab** `polity:` found the places with a name of the polity (Tidore: the
  sultanate, the island and the town). The record of a polity names its place (271 of 277):
  the tab now shows that place, by its id (`by: 'namedBy'`, looked up in `resolveQuery`).
- **On the Persons tab** `polity:` is the persons whose record names the polity, which the
  index has as a name and not as an id (`personPolity.tree`): still matched by the names of
  the polity as whole values. The one place left where a record is found by a name; a gap of
  the index (decision 412).

### 406. A concept says what is searched with it; `concept:` no longer finds a document by its type

- **Kept, and said**: a concept is searched with the concepts below it that the texts are
  tagged with (#122: "includes its narrower concepts"), and a value that is typed in a field
  with a class of its own (`profession:koopman`) is the concepts with that label *and* the word
  inside a tagged occupation (decision 386). The worked example
  `profession:"Military occupations"` of #122 needs the first. Neither was in the line under
  the bar, which read "the occupation “koopman”" for both a picked and a typed one.
- **The line now reads** "(linked mentions, with narrower concepts)" for a picked concept and
  for `concept:`, "(as a word or a concept, with narrower concepts)" for a typed value in a
  field with a class, and "a concept named “koopman”" where a typed label is looked up.
  `doctype:` reads "(with narrower ones)". The explanations of the + menu and the card of a
  pill say the same.
- **`concept:` searched the type of the document too** (`documentTypeIdPaths`): a picked
  concept *letter* found every letter, with no word marked in it. That is `doctype:`.
  `concept:` in the documents is the words that are linked to the concept, which the snippets
  mark.
- **`professionIdPaths`**, which the index leaves empty, is no longer asked.
- **Questions for Lodewijk**: (1) should the concepts below a concept be searched by default?
  Kept on, as #122 has it, and said; a way to search one concept alone would be a new control
  (the earlier `personId:<id>` does it). (2) Should a typed value in a field with a class stop
  looking up concepts by their label, so that typing is by name and picking by identity, as
  for persons? Kept as it is: the worked example is written so.

### 407. The line under the bar counts the spelling variants

- A plain word is searched with its selected spelling variants (the dev team's query
  expansion, on by default). The line next to the reading said so ("Also searching variants of
  peper +12"); the reading itself read "“peper”".
- The reading now says "“peper” (+12 spelling variants)", for the words that the search
  expands and for the search that was run: `readQuery` takes the counts, `QueryReading` gives
  them from the selection. A word in quotes, in a field, with a wildcard or next to `NOT IN`
  has none, as in the search (`mapExpandableTerms`, next to `getExpandableTerms`).
- **A question for Lodewijk**: "Expand words" is on by default. Left so: it is the dev team's
  feature, and both lines say what it adds.

### 408. "Any person whose name contains …" searched a whole word

- The suggestion under the persons read "Any person whose name contains “swaard”" and wrote
  `person:swaard`: the word *swaard* alone inside a tagged name. 44 documents, none of them
  Swaardecroon.
- It now reads "Any person whose name has a word starting with “swaard”" and writes
  `person:swaard*` (1,040 documents): what the letters that are typed stand for, as the names
  of the suggestions themselves are matched. Not `*swaard*`: with two letters that pattern gets
  no answer in ten seconds, the prefix does. More words are searched as written
  (`person:"hendrick swaa"`, "Any person with “hendrick swaa” in the name").
- After `person:` the first line of the list, which Enter searches, said the same "name
  contains": it now reads "Any person with the word “swaard” in the name", with the line for
  the start of a word below the names.
- In the card of a pill "Any person whose name contains “Hendrick Swaardecroon”" stays: there
  the words are whole.

### 409. The search server takes 1 MB again (overwrites "what is left" of decision 389, and the size of decision 343)

- From 9 to 11 December the server in front of the index refused a body of more than 10,000
  bytes (task 22). Measured on 11 December: it takes 1,035,053 bytes and answers 413 to
  1,048,853: 1 MiB, as before. `maxRequestBytes` is 1,000,000, in `requestLimit.ts`, a file of
  its own so that the tests of what keeps a request under the limit run with the small number
  they were written for. What task 22 built stays: it is what makes any limit safe.
- **A new limit behind the old one**: with requests that large, the highlighter of the
  annotated text fails where one `terms` query has more than 32,766 bytes of values (some 700
  concepts): the documents are found, and their snippets get "bytes can be at most 32766 in
  length". `anyTerm` (`indices/queryParts.ts`) divides the concepts of a group over `terms`
  queries of at most 30,000 bytes.
- **The largest groups are one search**: all commodities 214,051 documents, *occupations by
  activity group* 253,988. Both failed before; no group is known to be too large now.

### 410. The years of a ship are those of the index (overwrites decision 215)

- On 4 December the Ships tab read the years of each ship from its record and the records of
  its voyages (a server function, 16 records at a time), because the index had a date for
  1,425 of 23,388 ships. The index has the dates of the voyages since 6 December: of 72 ships
  taken at random on 11 December, 68 have the same first and last year in the index as in
  their records, and 4 differ, mostly by one year (the *Naaldwijk*, the known example: 1680–1681
  in the index, 1680–1688 by its records).
- The list showed the years of the records while "Oldest first", the Date filter and `year:`
  went by the index: a ship could be missing from a period that its own row showed. The rows
  now show the dates of the index, so what is shown is what is filtered and sorted by. The
  object card has every date.
- **Removed**: `activeYears.server.ts`, `activeYearsQueryOptions.ts`, `records/activeYears.ts`
  with its tests, `yearsFromRecords` of a tab, and the room that a row kept for years that
  came after the list.
- For the indexing: the last years of about one ship in twenty.

### 411. The audit: what is offered against what is sent, part by part

Read from the code and checked against the live index. "As it reads" means that nothing was
changed: the suggestion, the pill, the line under the bar, the help text and MANUAL.md say what
the query does.

| What | Offered as | Sent to Elasticsearch | Result |
| --- | --- | --- | --- |
| A plain word | the word, with its spelling variants | `match_phrase` of the word or of any selected variant | The reading now counts the variants (407) |
| `"phrase"`, `word*`, `w?rd`, `word~1`, `/regex/` | as written, without variants | phrase, prefix, wildcard, fuzzy, regexp on `annotatedText` | As it reads |
| `( … )~N`, `NOT IN` | within N words; not tagged as | `intervals` with `max_gaps`, `not_overlapping` the class tokens | As it reads |
| `person:` `place:` `ship:` `organisation:` typed | words in a tagged name | words inside `nerClass:<class>` | As it reads: by name |
| the same, picked | one record | was: the link, or any spelling inside a tagged name | Changed: the link alone (404) |
| `origin:` typed, picked | a derived word; the derived words of a place | words inside `loc_adj`; `place:<id>` inside `loc_adj` | As it reads |
| `polity:` | a polity | was: its names inside organisations and places | Changed: the links (405) |
| `profession:` `attribute:` `identity:` `status:` `shiptype:` `commodity:` `document:` | a concept, or a word of the class | the concepts with the label and those below them, and the word inside the class; picked: the concept and those below it | Kept, and now said in the reading (406) |
| `concept:` | a concept of the thesaurus | the links to it and to those below it; was: also the type of the document | Changed (406) |
| `event:` | a class or a category of the event ontology | `events:<Class>` or `eventClass:thesaurus:<id>` | As it reads; no approximation |
| `field:*` | any mention of the class | the class tokens; for `event:*` the seven category tokens | As it reads |
| `title:` `archive:` `inventory:` `settlement:` `language:` `year:` `doctype:` | the metadata of a document | text in `title`; a part of `archiveDescription`; exact values; overlap of `dateBegin`/`dateEnd`; the type with those below it by `documentTypeIdPaths` | As it reads; `doctype:` now reads "(with narrower ones)" |
| `translation:( … )` | words in the English translation | the same query on `translation`, without variants | As it reads |
| `type:` `placeId:` `personId:` | the earlier way of writing, in no menu | `ner:<Type>`; the link to a place; was: the link to a concept | `personId:` also finds a person (404) |
| Suggestions of records | a name with a number of documents | the count of the compiled pill | The number is that of the links now (404) |
| "Any person whose name contains …" | names that contain the letters | `person:word`: a whole word | Changed: `person:word*` (408) |
| Suggestions of concepts, events, titles, settlements | a value with a number of documents | the count of what picking writes | As it reads |
| The card of a pill | "this record" or "any … with its name" | the pill, or `field:"label"` | The texts now say by identity and by name (404) |
| The + menu | a line and an example per item | what the item writes | The lines follow 404–406; the example of `polity:` finds documents |
| Filters of the documents | Date, Archive, Document type, Settlement, Language | the dates, `eadIdPaths.tree`, `documentTypeIdPaths.tree`, a part of `settlement`, `language` | As they read |
| The globe of the documents | the settlements that documents were sent from | the names of `settlement`, placed by `settlementPlaces.json` | As it reads; `settlementId` is empty (412) |
| Filters of the tabs with records | the fields of the records | the ways and values of the object indexes | As they read |
| The years of a ship | the years of the row | was: read from its records; the filter and the order by the index | Changed: the index (410) |
| `polity:` on the Places tab | the places of a polity | was: the places with a name of the polity | Changed: the place that its record names (405) |
| `polity:` on the Persons tab | the persons of a polity | the names of the polity as whole values of `personPolity.tree` | Kept: the index has no id there (412) |
| The number of hits under the snippets | "hits", with a hint | the marked words of all snippets | As it reads: the hint says that a hit is a marked word |
| A group of concepts too large for a request | no number, no "All of …" | not sent | No group is that large any more (409) |

### 412. What the index does not have: gaps, logged and not filled

This index is final, so these are for the indexing or the reference data, and the search does
not approximate them:

- **`settlementId` is empty** in every document. The Settlement filter and `settlement:` go by
  the name (`settlement`), which is what they say. The globe of the Documents tab places each
  name with `settlementPlaces.json`, made from the names by `settlements:build`: kept, because
  it shows the settlements and filters on their names.
- **A document that was sent from more than one settlement** has their names joined
  (`Batavia,Surat`); the search splits them (decision 365).
- **`professionIdPaths` is empty**: no longer asked (406).
- **No token for what is above a concept**: a group is searched by naming the concepts below
  it that are tagged, from the thesaurus that the server keeps (decision 389). Kept: it is the
  hierarchy of #122, and the reading says "with narrower concepts".
- **The persons of a polity** are named by the name of the polity, not by its id
  (`personPolity`): matched by its names (405).
- **Ids in the text that are not the ids of the records** (corrected after review round 1,
  decision 414): the texts are linked to `ship:leenstra_ship989`, the record is
  `leenstra_ship0989`. 481 of the 891 ships of that data, in 8,515 documents: their pills find
  nothing. And persons without a record at all (`GM_Femke_…`, `Madison_persons_…`).
- **Polities**: 32 of 277 are linked in a text, and the texts have no class for them.
- **Organisations**: two records are linked (`group:ORG_1`, the Company, and `group:ORG_90`,
  the Heren XVII), in some 8,900 documents; the other mentions are linked to the type of
  organisation, a concept.
- **The last years of about one ship in twenty** are in its records and not in the index (410).
- **Classes without a field**: `cmty_quant` (quantities) and `date`. Not built: a new field is
  a new entry of the + menu, a question for Lodewijk (decision 386).
- **`translation.tokenCount`** and the offsets of the translation are in the index and not
  used: the search needs neither.

### 413. The criteria of task 12, again on all of it

- **One end-to-end test per worked example of #122, section 4** (`workedExamples.e2e.ts`, six
  tests; the two examples with a region are out of scope). "A specific person and everything
  about him" now picks the person, as #122 means it ("pick it from the autocomplete"), and then
  searches the name as it is written. The example with a payment is the event class *Arriving*
  since decision 388.
- **Ten seconds, and "Try again"** (`requests.e2e.ts`). The test of the one search that was too
  large for the search server is replaced: that search is sent now (decision 409).
- **Lighthouse accessibility**: 100 on a desktop and 100 with the phone emulation, on
  `/search?q=batavia` (Lighthouse 12.8.2, 11 December). The criterion is 90
  (`accessibility.e2e.ts`).
- **390 px** (`phone.e2e.ts`, and the phone tests of each part). The line under the bar is
  longer now: the longest that was tried ("“peper” (+12 spelling variants), the person … (linked
  mentions) and the occupation … (as a word or a concept, with narrower concepts)") wraps over
  four lines, and nothing scrolls sideways.
- **MANUAL.md**: "Fields" has the two searches, by name and by identity, and what is searched
  with a concept and a polity; "The query in a sentence", "The card of a pill", "Suggestions",
  "The + menu", "Tabs", "The result list", "When something goes wrong" and "What the search does
  not do yet" follow the code. `manual.spec.ts` reads it (128 checks). Its numbers are those of
  the index of 9 December and "–" for what is tagged: `manual.live.spec.ts` counts them and
  writes them with one command, once the index is complete (decision 416).
- **Dead code, TODOs, ARCHITECTURE.md**: every export, file and CSS class of `packages/search`
  and `packages/searchfield` was checked against its uses with a script: four names lost their
  `export`, nothing else was unused. Removed with the shortcuts of this task: see decisions 404
  and 410. The TODOs in the code are the dev team's, each older than the search tasks and each
  left: `labels.server.ts` (the labels of the archive from SQLite), the route of the viewer
  (render on the server), `pnpm-workspace.yaml` (three packages), `eslint.config.mjs` (five
  rules to enable) and `facsimile/fetchPatchManifest.ts` (ranges with the same id).
  ARCHITECTURE.md has the two searches, the registry as it is now, the request size, the years
  of a record, and its status.
- **Comments**: the new and changed functions say why they are as they are (`recordInterval`,
  `readHow`, `anyTerm`, `requestLimit.ts`, `toNameSearch`).

### 414. Review round 1: three independent agents, on the search logic, the code and the accessibility

Lodewijk asked for two rounds of adversarial review, each by an independent agent with a fresh
context, on everything that has had none since the rounds of 5 December (`git diff 686c4568`:
tasks 13 to 28, the merges of upstream, the updates of Dependabot, and this task), and said that
the scope of a task is no criterion. A round was three agents, one for each thing to look for,
so that each could read all of it: the search logic (what is offered against what is sent,
leftover shortcuts, unused data of the index), the code (edge cases, test coverage, complexity,
duplication, architecture) and the accessibility. They read commit ef2c7e55 in a checkout of
their own and only reported. Round 1: 45 findings (15, 14 and 16). Fixed unless it says "left".

**The search logic** (compiled about 250 queries with the code of the search and counted each on
the live index)

1. **A name or label that is typed was looked up in the first 20 records or concepts, without a
   word** (high). `polity:b*` found 14 documents where the 60 polities with a b find 1,051;
   `person:pieter` on the Ships tab read "No ships found", with 46,373 persons of that name and
   20 looked up. Now every match is looked up, up to 300 records or 1,000 concepts (every
   polity fits), and a name that more records have fails with a message that says so and what
   to do, in place of the results of a part: "“pieter” is the name of 46,373 records: more than
   the 300 that a search looks up. Write more of it, or pick one from the suggestions."
   `place:fort` on the Ships tab: 0 → 340 ships.
2. **`person:(jan batavia)` read "(“jan” and “batavia”) (as a person)" and found the two words
   anywhere, with any name between them** (high; 59,878 documents, against 60,964 for the two
   words untagged). The index tags word by word and does not say where a mention starts and
   ends. Words in the brackets of a field of mentions are now a mention each (`person:jan AND
   person:batavia`), and the line reads so. A phrase needed one tagged word (`place:"van
   batavia"`: 45,357, with the untagged *van* marked): its words now follow each other and are
   each tagged (441).
3. **A label that is typed in a field of one kind of concepts found concepts of any kind**:
   `commodity:koopman` found the mentions of the merchant (130,719 documents), `identity:moor`
   also a coin. The label is looked up among the concepts of the kind of the field, the tops
   that its suggestions have (`commodity:koopman`: 662, the word in a tagged commodity).
4. **481 ships of the Leenstra data can't be found by picking them**: their records have
   `leenstra_ship0989`, the texts are linked to `leenstra_ship989` (8,515 documents). Decision
   412 had this as ids without a record, which is wrong for these. **Left, as a gap of the
   data**: searching the id without its zeros too is filling a gap in the app. For the
   indexing; MANUAL.md and decision 412 are corrected (below).
5. **The + of a value of the Polity filter of the persons found more than the value counted**
   (Bone 23 → 54): the name went to every polity with that word among its names, and from
   there to all their names. On the Persons tab a name that is typed is now the name as the
   record of a person has it, which is what a row counts; a picked polity is still any of its
   names. The + of a Dynasty on the Polities tab can still find more (5 of 400 rows): it writes
   `polity:"…"`, the names of the polities. MANUAL.md says so.
6. **A pill of `event`, `title`, `type` or `placeId`** (only from a link made by hand) read as
   its field and searched its label as a word (`@{event|Arriving|Arriving}`: 7 documents). It
   is searched as the field with its label now. A pill of `year` finds nothing and has no
   sentence.
7. **MANUAL.md said ten things that were no longer so** (the index of 9 December, `polity:Siam`
   with 11,170 documents, a place outside the gazetteer searched by its name, the list after
   `NOT IN`, "0 documents: no name the search knows"): each corrected, and the table of example
   queries counted again on 11 December.
8. **"Every polity, dynasty or ruler of that name" was not so for a ruler in the documents**:
   the lookup read the names of the polities, not those of their rulers. It reads both, as the
   Polities tab does (`polity:Agung`: 0 → 1,187 documents).
9. **The Status filter of the persons is mostly occupations**: the index gives every occupation
   as a status too. **Left**: the filter shows the field as the index has it (decision 88);
   keeping only what is below *status* is a choice about the data. MANUAL.md says it under
   "Filters". A typed `status:` on the Persons tab is now a concept below *status* (3).
10. **A picked `origin:` read as a picked place.** It reads "(linked derived words)", its card
    says "the words derived from its name that are linked to it", and after `origin:` the list
    does not call the words names.
11. **The card of a pill said "as its object card lists them" where that is not so.** The text
    follows what the documents search: a polity has no such list, a document type is "the
    documents of such a type", and a place adds "On the other tabs: with the places within it".
12. **Two organisations are linked in the texts, and nothing said so** (the Company and the
    Heren XVII). The line of the + menu and MANUAL.md say "which few are"; decision 412 said one.
13. **The viewer marks every variant, also one that was unticked.** **Left**: MANUAL.md says
    it, and the viewer is given the query alone.
14. **"Spelling variants" has other words among them** (*comen* for *koopman*, the service's
    data). The line under the bar says "(+12 variants)", as the line next to it does, and
    MANUAL.md says what they can be.
15. Smaller: `archive:` finds letters inside a word (`archive:dam` is *Amsterdam*): its line
    said "words", now "these letters, anywhere in it". `polity:(a AND b)` is searched and read
    as either: **left**, the line says "or". The tabs with records have no line of their own
    that says how they searched: **left, a question for Lodewijk** (a new line on those tabs).

**The code**

16. The same as 2 (high).
17. **A test that could not pass**: the search that was too large for the search server is sent
    since decision 409. Replaced by a test that it finds documents; the tests next to it no
    longer say "sent in parts".
18. **Three checks of a query disagreed, so the compiler failed on what the bar took**:
    `person:(year:1680)` gave "An error occurred: 'year' is not supported…" and six filters
    that failed. A value of a field of words that is no word (a field, a year, `NOT IN`, and
    in a title a pill) is an error in the bar now, and so is a year or a NOT in the earlier
    `containing( … )`. A test goes through 180 ways of putting one thing inside another: each
    is reported by the bar, or has a query.
19. **`title:(batavia NOT IN place:*)` read "in the title" and searched the text**: an error in
    the bar (18).
20. **An answer that a part of the index did not give was kept as whole** outside the result
    list and the snippets: the counts of the tabs and of the suggestions, the counts of the
    thesaurus (for an hour), the filters, the globe, the hits of the viewer. Each fails for
    such an answer now (`failIfNotWhole`, `toTotal`).
21. **The browser loads the compilers and the lookups**, through the list of indexes that the
    server functions validate with. **Left**: it is how the dev team's indexes are set up
    (upstream #265), ARCHITECTURE.md has it as a rule ("nothing it imports may import the
    client"), and moving the validation is a change of that setup. For the dev team.
22. **A pill whose id ends in `/`** broke the tabs with records ("Ids can't be empty"), also
    for a record of ours: an id without a record in it asks for no record (`toDocumentIds`).
23. The same as 6.
24. **The MCP log read a body of any length** when the request did not say its length. It
    reads no further than its limit.
25. **The server takes any object as a query.** **Left**, but for the error of a type that is
    none, which sent the whole object back and now names the type. A schema of the sixteen
    kinds of nodes, with the limits of the parser, is the next step; logged here.
26. A path in `package.json` to a file that is not there: removed.
27. Comments and ARCHITECTURE.md that no longer held (the years of the ships, "a small request",
    what counts as 0): corrected.
28. **Duplication.** Taken: the index of the thesaurus is named once in `resolveQuery`. **Left**:
    one walk over the query tree in place of seven (they differ in what they do at a node, and
    the two that had drifted are 18 and 19; a shared `childrenOf` is a refactor of the parser
    package too), `countPersons` next to `countDocuments`, `cachePromise` with one user, and
    what was built for the limit of 10,000 bytes, which is the safety of any limit.
29. **Tests that were missing**: added for 1, 2, 3, 5, 6, 18, 20, 22 and 24, and for what the
    globe asks of versor 1.0 (`handleDrag.spec.ts`: the place under the pointer stays under
    it, over a pole too). Two tests of this task could hardly fail (the number of a suggestion
    against a search while the index fills; a pattern that any short word fits): tightened.
    **Left**: specs for the handlers of the filters, the globe and the hits of the viewer, which
    the end-to-end tests cover.

**The accessibility** (the page at 1400 and 390 px with the keyboard, the accessibility tree,
Lighthouse: 100 and 100)

30. **A result that was opened with Enter was not remembered** (high): no "Search results" in
    the viewer and no way back to it. The link is followed when the key goes down, and what
    was remembered on the press came when the key went up, on a link that was gone. The tests
    passed because they press a key without holding it. It is remembered on the keydown too
    (`whenOpened`), with a test that holds Enter for 120 ms.
31. **Going back with Shift+Tab, what had the focus was behind the bars that stick to the top**
    (high; 11 of 28 stops wholly). What takes the focus in the results comes into view under
    them (`scroll-margin-top`).
32. **The focus fell to the body** after the chip of a filter was removed, "Clear filters",
    "Show fewer", "Try again" and the + in the Archive tree; the next Tab started at the top
    of the site. Before that Tab the focus goes to the status right before the results
    (`useFocusFallback`), so Tab goes on in the results.
33. **The settlement of a result did nothing on Enter, and Space scrolled the page.** Enter
    opens its card; Space does not scroll.
34. **The name of a tab was in a tooltip of the pointer alone**: a tab that is not open is an
    icon and a rounded number. The tooltip opens for a tab that the keyboard has brought the
    focus to.
35. **The number of a value of a filter was not in its row for a screen reader** (a label on a
    span). The number is text again, with " results" for a screen reader. **Left**: the number
    in the name of the row itself, which the tree announces while arrowing: the name is what
    its tests and its typeahead find a row by.
36. **The globe gave a screen reader nothing.** It is a picture with a name that says what it
    shows and where the same choice is: "Globe with the 25 places of these results. The filter
    next to it lists them." **Left**: using the globe with the keyboard (decision 286).
37. The lines above the tabs came onto the page with their role: the part that is always
    there is the status now.
38. A suggestion did not say what kind of thing it is: its icon has a name.
39. The box of a value that is not ticked had 2.1 to 1 against the panel: 3 to 1.
40. **Tooltips that the keyboard does not get.** The hint of the number of hits is text for a
    screen reader. **Left**: the tooltip of the + when it is reached with the arrow keys, and
    the order that a button will take when pressed again (its name says the order it has).
41. The line about the + in the filters had no subject for a screen reader: "The plus of a value".
42. The globe turned for a second also for who asked for less motion: not any more.
43. **Left**: the status keeps the number of the search before when a search fails; the error
    is an alert of its own.
44. The number of a variant in its list had 4.24 to 1: 5 to 1.
45. **Left**: "Search results" is late in the order of the viewer's page, after the list of
    the documents. The order of that page is the viewer's.

### 415. Review round 2: the fixes of round 1, and what round 1 did not read

Three new agents, each with a fresh context, on commit 8cacc433: first whether each fix of
round 1 holds and whether a "left" is justified, then what round 1 did not get to. 10 findings
on the search logic, 10 on the code and 14 on the accessibility. Most fixes of round
1 held; four of them had broken or left something. Fixed unless it says "left".

**The search logic** (about 330 queries compiled and counted on the live index; 408 rows of 28
filters against what their + finds; 43 documents for the number of hits)

1. **A picked organisation finds a fraction of what its object card lists** (high). The Company
   (`group:ORG_1`): 5,100 documents with the link, 2,389,174 mentions on its card; of its first
   656 scans with a mention, 4 are in a document with the link. The Heren XVII: 4,855 documents,
   102,985 mentions. For a ship, a place, a person and a concept the same check agrees (Witte
   Beer 55 of 55 scans, Texel 1,488 of 1,492). The card of the pill and MANUAL.md said that
   the search finds what the card lists, for an organisation too, and decision 403 said that an
   organisation has no such list: both wrong. The card of the pill now says "the few mentions
   that the index links to it; its object card lists more. For its name, use the other way",
   and MANUAL.md says it under "Fields". **The gap is the index's, and it is not a small one:
   for the indexing** (decision 412).
2. **Inside `( … )~N` the words of a name were still one stretch** (the fix of round 1 was for
   the top of a query): `(person:(jan pietersz) batavia)~10` found 5,038 documents, 132 when
   each word is near the rest. Each is near the rest now, and the line reads "“jan” (as a
   person), “pietersz” (as a person) and “batavia” within 10 words of each other". Next to
   `NOT IN` such a value is an error in the bar: it is no one place in the text.
3. **"Any person with “hendrick swaa” in the name" found nothing**: a phrase of whole words, of
   which the last was still being typed (decision 408 had it as meant). No such line for more
   than one word: the names are listed above it.
4. **The + of a row finds more than the row counted in seven filters** (Voyage departure place:
   Enkhuizen 1 → 120; Unit: commodities 569 → 1,210; Place on the Places tab 8 of 18 rows by a
   few): the pill is a field, which is about more than the filter is (`place:` on the ships
   is a place in any role). MANUAL.md explained it for the voyages and for `concept:`, and had
   two sentences that said otherwise: corrected. The tooltip of every + now says "It then
   searches every tab, which can find more than this value counts." The other 20 filters find
   what their row counts. **A question for Lodewijk**: should Voyage departure place, Voyage
   arrival place, Unit and Commodity keep their +, while no field asks for that one role?
5. **"N hits" is not always the number of the viewer**: the same in 33 of 43 documents; the
   viewer counts a hit that runs over the end of a line twice (58 against 65), and it has no
   hits of the translation, which the number under the snippets includes (145 against 77).
   **Left as it counts**; the hint next to the number and MANUAL.md say where the two differ.
6. **The message of a name with too many records is on the page eight times**, each with "Try
   again", which can't help, and the other tabs have "?" without the reason. **Left**: it is
   how every failure of a search shows (the list, each filter, the globe); one line above the
   results for a failure of the query itself is a change of that, logged here.
7. **A typed polity read "a polity named “Agung”"** while it is found by the names of its
   rulers and dynasties too: "a polity with “Agung” among its names or rulers".
8. **A label that no concept has exactly is every concept with the word in a label**
   (`concept:van`: 168 concepts). **Left**: MANUAL.md says that a concept with exactly the label
   goes first; the line under the bar can't know what the lookup found.
9. **A word with a hyphen in a field of names needed one tagged part** (`person:jan-pietersz`):
   the value is split as the index splits it, and each part is tagged.
10. **A pill of another field between the brackets of a field of names** was searched in two
    ways: an error in the bar.

**The code**

11. **A typed place on the Places tab failed with "too many records"** for a lookup that the tab
    does not use (`place:ba*`: 704), new with fix 1 of round 1. Only a picked place is looked up.
12. **The thesaurus was read with one concept missing** (9,335 of 9,336): it was read in pages
    in the order of the index, and a page ended inside the documents of one number, which each
    of the three parts of the index has. Which concept was lost would change with every
    reindex. It is read in the order of the addresses of the concepts, and fails when it has
    not read them all.
13. **A lookup that is kept for an hour took an answer of a part of the index as whole** (the
    fix of round 1 was for the counts and the filters): the names of a pill, the thesaurus, the
    tops of a tree, the suggestions of concepts. Each fails now, with a test for the lookups.
    **Left**: a test per handler of the filters (no index of the tests can fail in part).
14. **`person:(- -)` found every document**, new with fix 2 of round 1: nothing, as for the
    same words without a field; a part without a letter is not read either.
15. **A concept pill whose id has no id in it found half of the persons** (`@{profession|/|x}`,
    a link made by hand): no concept.
16. **The spec next to `handleDrag.ts` could not fail when that file is wrong**: it checks what
    the drag asks of versor. It is named for that (`versor.spec.ts`); the drag has its tests in
    the browser.
17. **A pill of `type:` was read by its label and searched by its id**: by its label. **Left**:
    a pill of `placeId:` reads its label and searches its id (a link made by hand).
18. **A test of round 1 that was called tightened was not**: that what is marked for a picked
    person is linked to him. In the browser the test now asks for a marked word that the name
    of the pill does not have; that every marked word is linked is checked on the index
    (`documentsQuery.live.spec.ts`).
19. **The Archive tree was asked for 10,000 levels** (it has 8,451): for all of them.
20. **Duplication**: the filter for the kind of a concept is one function for the suggestions
    and the search, and the thesaurus index is named once (round 1 said so, and it was not).

**The accessibility** (everything measured in the browser with the keyboard, at 1400 and 390
px wide and at 320 by 256; Lighthouse 100 on a desktop and on a phone, which sees none of the
below; 14 findings)

21. **Leaving the field of the page number sent the list to its top** (high): the page browser
    of the viewer selects its page whenever the focus leaves the field, and the search then
    went to the top of the list. "Next page", "Last page" and "Results per page" were not
    reached with Tab, and a click on "Next page" from the field was lost. The page that is
    shown is not opened again.
22. **Fix 31 of round 1 was for the result list only**: the chips of the filters, and on a
    phone "Show variants" and "Expand words", still took the focus behind the bars. One
    measure for all of them (`--under-sticky`): the results, the chips and the variants.
23. **At 400% (320 by 256) the bar and the tabs filled the view**, and the margin of fix 31
    pushed what had the focus to the bottom edge. In a view lower than 20rem they are at the
    top of the page and do not stick.
24. **In the viewer "Search results" is not reached with Tab going forward**: it is after the
    217 word polygons of the scan, on which the focus falls to the body (the viewer's).
    Shift+Tab reaches it in 18 presses, and the Back of the browser returns to the marked
    result with the focus on it. Decision 414 (45) called it "late in the order", which
    understates it. **Left, with a question for Lodewijk**: a link at the start of the viewer
    that shows on focus ("Back to search results") would be a new control, so it waits for his
    yes. **For the dev team**: the focus that is lost on the word polygons.
25. **The two ends of the date slider showed no focus**: the ring of the bars of the histogram.
26. **After "Show fewer", Tab went to the first result**, and after one of two chips was
    removed it passed over the other (fix 32 of round 1 sent the focus to one place). The
    focus now goes to the nearest part of the page around what had it that is still there: the
    row of the chips, the line under the snippets. Tab goes on from where the reader was.
    While that part has nothing to go on to (the results of the search without the filter
    are on their way), the focus waits there: Tab went past it to the footer of the site.
27. **The tooltip of a tab stayed over the results of the tab that was opened**, and Escape
    did not close it (new with fix 34). None on the open tab, which shows its name and number;
    Escape closes it.
28. **The second level of the + menu had no stop for Tab while the menu was folded**: its
    first button is the stop then.
29. **The fallback of fix 32 overruled a click**: after a click on the page, Tab goes on from
    the click.
30. **After the card of a settlement, Tab can land just outside the view** (the card's focus
    code in the design package keeps the page from scrolling). **Left, for the dev team.**
31. **The status said "391 of 25 places" for a page beyond the last**: "There is no page 40 of
    these results."
32. **Texts for a screen reader**: what a hit is was read with every result, up to ten times a
    page; it is said once, before the list. "1 results" is "1 result". The icon of a
    suggestion is named as its field is ("Document type", not "doctype"). **Left**: a
    suggestion of a document title has no icon and so no kind.
33. **The explanation in the card of a pill changed without being said**: it is said.
34. **In forced colours the fields of the years, the line of the slider and the box of the
    legend had no outline**: each has a line.

And one "left" of round 1 that the reviewer did not accept: **the number of a filter value is
in the name of its row** (35 of decision 414 left it out "for typeahead", which goes by the
label, not by the name). A row is "Dutch, 92,780 results", so arrowing through a filter says
the numbers. **Left**: the bar is not marked invalid while its query has an error; the message
under it is read out and is its description.

A note of the code reviewer: `pnpm exec vitest run` in the checkout that was reviewed made pnpm
take 26 packages out of its `node_modules` (ones that the lock file does not name). The dev
server kept answering; the end-to-end run that shared the checkout finished with the same
results as the run before it. `pnpm install` put them back.

### 416. The index of 10 December is complete; the checks of the second run of task 12

**The index.** `annotated-documents.2026.12.10` stopped growing on 12 December at 01:21, at
337,872 documents: 42 more than the index of 9 December, in the same 6,906 inventories. What
waited for it (decision 393) is done on it:

- **Both live specs**: 83 of 83 (`documentsQuery.live.spec.ts`, `suggestions.live.spec.ts`).
- **The numbers of MANUAL.md**: every example under "Query language" counted and written with
  `manual.live.spec.ts`; no "–" is left. The totals in its text follow (292,284 documents with
  a type, 335,695 Dutch).
- **`settlementPlaces.json`** made again with `settlements:build`: the same 35 settlements,
  each with its place. `settlementId` is an empty string in every document (decision 412).
- **Groups of concepts that are too large** (decision 389): none. The largest request is all
  commodities, 121,196 bytes of the 1,000,000 that the search server takes (269,399
  documents); all occupations 48,197 bytes (318,046 documents).
- **The numbers of this task on the complete index** (decisions 404–415 have those of the
  index as far as it was filled): the picked Hendrick Swaardecroon 8,466 documents, his name
  as it is typed 132; the picked Jakarta 199,762; `polity:Mataram` 1,081, `polity:Siam` 6,
  `polity:b*` 1,177; `person:swaard*` 1,254 and `person:swaard` 52; the picked Company 5,393
  and the Heren XVII 5,126 (still a fraction of their cards, decision 415).
- **Still open for the index, not for this branch**: the MCP server (`globalise-mcp`) needs
  the same tokens before the alias `annotated-documents` moves; the search names the dated
  index itself (`documentsIndex` in `fields/tabs.ts`). And the gaps of decision 412, with the
  organisations and the Leenstra ships first.

**The checks.**

- **`pnpm build`** (lint, types, unit tests, build) after every commit; 1,890 unit tests, the
  88 skipped are the live specs.
- **End-to-end, complete, three workers, each on a dev server of its own checkout**, after
  `curl https://search.globalise.nl/` answered and the load of the machine was looked at:

  | Run | Commit | Index | Passed | Failed | Flaky |
  | --- | --- | --- | --- | --- | --- |
  | 3 | d00a361d (before the reviews) | filling | 521 | 5 | 0 |
  | 4 | 8cacc433 (after round 1) | filling | 528 | 8 | 0 |
  | 5 | b0df4222 (after round 2) | filling | 542 | 5 | 1 |
  | 6 | 7cb77b8f | complete | 544 | 1 | 3 |

- **What failed in run 5**, each rerun alone: two tests that count the same search twice,
  seconds apart, while the index grew (`facets` "adds a document type below another",
  `searchLogic` "for a place, every mention that is linked to it"); the new test of the chip,
  whose Tab came before the results (fixed: the focus waits, decision 415, 26); `snippets`
  "marks every word of a query", which asked for both words among the snippets in view (with
  the new documents the first result has *nagelen* in its first three passages: the test
  looks at every result of the page); `queryBuilderFinds` "every way to search a mention",
  one search that took over 30 seconds under the load of the run (5 of 5 alone). Flaky as
  before this task: `snippets` "opens the scan of a snippet with its hit highlighted", for
  `"prins eugenius"` and `"slaven Batavia"~5` (each 4 of 5 alone).
- **What failed in run 6**: `phone` "searches, opens a tab, filters … and opens a document"
  asked for the query in the address of the viewer. The viewer reads the search from its
  address and then takes it out (`useResolveManifestRoute`, the dev team's, the same on
  `search-vibe`), so the address has it for a moment only: 3 of 15 failed under load, on any
  branch. That test and the same line in `resultList` now ask for the search in the link, and
  for the viewer after it (20 of 20 under load). The two tests that counted a search twice
  pass on the index that stands still.
- **Flaky in run 6, compared with plain `origin/search-vibe`** (de45043f, on a dev server of its
  own, port 5204, back to back): `snippets` "opens the scan of a snippet with its hit
  highlighted", for `"prins eugenius"`, `"slaven Batavia"~5` and `person:"Hendrick
  Swaardecroon"`. The 25 tests of that name, five times each: on `search-vibe` 5 first
  attempts of 125 failed, in those same three; on this branch 0 of 125 in that run, 2 of 135
  in the one before, and 3 in the complete run. Not from this branch.
- **Lighthouse accessibility** (12.8.2, 12 December, commit c0db58ee): 100 on a desktop and
  100 with the phone emulation, on `/search?q=batavia`.
- **390 px**: `phone.e2e.ts` and the phone tests of each part pass; the longest line under the
  bar that was tried wraps over four lines and nothing scrolls sideways (the screenshot in
  `docs/screenshots/task-12b`).
- **The open pull requests** were looked at again before the pull request of this branch was
  opened: #71, #74, #75, #77 and #46–#48 are where they were when they were merged in, and
  `search-vibe` has not moved (de45043f).
- **The pull request is #78**, from `search-vibe-12-hardening-2` into `search-vibe`. Merging it
  merges the seven above; Lodewijk merges it, once.

### 417. Why a picked organisation finds so little: the id is missing in the annotations, not in the index (adds to decisions 412 and 415)

Lodewijk asked whether the organisations were not indexed properly, whether a path of the
indexing missed something, or whether they are elsewhere in the index. Looked up on 12 December
in the annotations of the scans (`annotations:entities:<scan>`), the list of the object card
(`group:ORG_1.annotations`) and the documents index of 10 December.

- **The index is a true copy of the annotations of the scans.** A mention of an organisation
  has its link under `ascribes_classification.is_similarity_subject_of[].ascribes_similarity_target.id`.
  Where that id is `group:ORG_1`, the index has `group:ORG_1` at the same words; where it is the
  type of organisation, the index has `thesaurus:<id>`; where there is none, the index has
  `ner:Group` and `nerClass:org` alone (document `NL-HaNA_1.04.02_1763_1044-1046`, word for
  word). No path is missed, and the links are nowhere else in the index: the mapping has no
  other field for them.
- **The mentions that the object card lists have a link without an id.** Of 366 mentions of
  the Company on its card (225 scans, drawn from 9 of its 2,390 pages), 343 have a statement of
  the link with no target at all and 23 a target with an empty id (`"id": ""`); none has
  `group:ORG_1`. What they have is the description of the match: "mgenre_label=The Dutch East
  India Company" (270) or "mgenre_label=Voc" (73), made by "Manual linking (Fuzzy Cluster)"
  (6 and 9 November) or "nlp-entity-linking" (29 November). The same for the Heren XVII
  (`group:ORG_90`, 102,985 mentions on its card): 74 statements of a link on 60 scans, none with the id.
- **The mentions that do have the id are not on the card.** The two of scan
  `NL-HaNA_1.04.02_1763_1044` (*oost Jndische Comp:*, target `group:ORG_1` with the label
  "Verenigde Oostindische Compagnie", manual linking of 16 November) are in the index and not
  in the list of the card. So the 5,393 documents of the pill and the 2.4 million mentions of
  the card are two sets that hardly meet, which is what decision 415 measured (4 of 656 scans).
- **What it means.** The list of the card is made from data that knows which organisation a
  mention is; the annotation of the scan is written without that id, and the index can only
  copy what the annotation has. Why the id is not written is not to be seen from here (a guess,
  not checked: the id is looked up by one of the names of the record, and the labels of the
  match, "The Dutch East India Company" and "Voc", are other ones). **For the team that makes
  the annotations**, not for the indexing: decisions 412 and 415 and the pull request called it
  a gap of the index, which is one step too late.
- **The search stays as it is**: the pill finds the mentions with the id, its card says that
  they are few and points to the search by name. When the annotations have the id, the next
  index has it and the pill finds them without a change here.

### 418. Lodewijk's points of 12 December: the globe that moved, the way back for the keyboard, the + menu

Lodewijk read the pull request (#78) and came back with points. What was changed, on the same
branch; his questions that are still his are in decision 419.

**Open upstream PRs** that touch what changed (looked up on 12 December): none touches
`ManifestPage.tsx` or the focus of the preview cards of the viewer. #161 (document start markers
in the viewer) and #192 (person places on a globe) change `PopoverCard.tsx` of the design
package, which is not touched here. #161 is about where a document starts on a scan: see 419.

- **The filters jumped after a click on the globe** (his report: "on the ships and organisations
  tab, when clicking a place on the map, the filter bar jumps up to the top"; and again after
  my first fix: "on my side it still jumps"). After a click on a dot the filters above the
  globe get other values and other heights. While they are drawn anew the list is for a moment
  much shorter, the browser pulls the scroll position back to what fits, and the list grows
  again. Chromium then puts back what was in view (scroll anchoring), so there the globe moved
  by 64 to 120 px only; Safari does not, so there the list stayed scrolled up and the globe was
  out of view: on Ships from 492 to 980 px in a window of 800 high, on Organisations 88 px down
  (measured in WebKit, which Playwright has; it reproduces his report).
  - **Fixed for every click in the list of the filters**, not for the globe alone
    (`utils/useHeldInPlace.ts`): the list scrolls by as much as what was clicked has moved,
    each time one of its parts changes height, until the list is at rest and no search is on
    its way, the reader scrolls or presses another key, or ten seconds have passed. At either
    end of the list there is nothing to scroll by: there the clicked part moves with the list.
  - The list has `overflow-anchor: none`: the browser's own anchoring keeps the first filter in
    view in place, against this, and with it off Chromium behaves as Safari, so the test in
    Chromium tests what Safari does.
  - **Two versions that did not hold**, for the record: the first let the browser's anchoring
    on, and was not tested in WebKit; the second let go at any scroll event that it had not
    made itself, and the pull-back of the browser is such an event, which comes before the
    resize is told.
  - Checked: Ships, Organisations and Persons at 800, 1000, 1200 and 1440 px high in Chromium
    and at 800, 1000 and 1440 in WebKit: the globe within 1 px of where it was, in all 21. With
    requests that take 2.5 seconds it holds until they are back. Tests: `facets.e2e.ts`, "stays
    where it is on the screen when a click on it changes the filters above it", for the
    organisations and the ships (64 px and out of view without the fix).
- **"Back to search results" for the keyboard** (his yes to question 3 of the pull request;
  decision 415, 24). A link at the start of the viewer, the first stop of Tab there, seen only
  while it has the focus, in the white round look of a selected button
  (`openedResult/SkipToSearchResults.tsx`, placed by `ManifestPage`). Under the same condition
  as the button of the bottom bar: a result was opened from a search in this tab of the
  browser. Test: `openedResult.e2e.ts`.
- **The other controls of the bottom bar are not reached with Tab either** (his question).
  Measured on inventory 1389, opened from a result, going forward: the focus is lost at a
  preview card, twice. In the sidebar, after the 436 stops of the table of contents before the
  open document (two per document): the tag in the details of that document opens its card,
  Tab goes to the link of the card, and after it the focus is on the body, so the next Tab
  starts at the top of the site. And past the sidebar the same at the first tagged word of the
  scan: its card opens, Tab goes through the links of the card, and after the last one the
  focus is on the body. So nothing after that word is reached going forward: the rest of the
  words, the text, and the whole bottom bar (the scan navigation, the search hits, "Search
  results"). Decision 415 (24) had the place right and the cause half: it is the card, not the
  polygon. With Shift+Tab from the top of the page "Next search hit" is the 10th stop, "Last
  scan" the 13th, "Previous scan" the 16th and "Search results" the 18th.
  **Left: the viewer's.** Asked in 419.
- **The + menu has no row "Reference data"** (his instruction: "These 3 do not have to be
  searchable"). `country:`, `scheme:` and `collection:` are out of the menu. They still work:
  typed, and as what the + of the filters *Country*, *Concept scheme* and *Collection* writes.
  Taking the fields away altogether would take those three + away and break links with them:
  asked in 419, not done.
- **The lines of the mentions say that the reference data is searched too, in the same words**
  (his instruction). Each is: what it is and where ("…, in the texts and in the reference
  data", or "in the texts only" for `origin:` and `event:`), "Picked: …", "Typed: …". The hint
  of the row and the line of the open menu say it as well ("A mention is a person, a place or
  another thing that the texts are tagged with: it is searched in the texts, and in the
  reference data on the other tabs"). No line names the object card, and the card of a pill
  does not either ("as its object card lists them" is gone; for an organisation: "the few
  mentions that are linked to it; most mentions of an organisation are not"). A line is 220
  characters at most (was 200): two lines under the menu from 1024 px. `menu.spec.ts` holds
  the lines to the pattern, and to the registry: the words about the reference data are there
  when a tab with records searches the field, and only then.
- **Voyage departure place and Voyage arrival place have no + any more** (question 4 of the
  pull request; his answer: "I see the point; there is no way to integrate this properly in
  the + menu, I guess?"). There is none: a field for the place where a voyage starts would be
  searched by the Ships tab alone, as `country:` is by the Places tab, which is what he takes
  out of the menu above; the texts have nothing tagged as the departure of a voyage, and an
  event near a place would be the approximation that decision 388 ruled out. So the + that
  found 120 ships where its row counted 1 is gone, and the tick filters as before. **My
  reading of his answer as a yes**; it is one line in `fields/facets.ts` to bring back. Unit and
  Commodity keep their +, with the tooltip of decision 415.

Checked: `pnpm build` (1,891 unit tests). End to end, not the complete run but the ten files of
what changed (facets, queryBuilder, queryBuilderFinds, openedResult, pillCard, accessibility,
searchLogic, phone, searchLayout, requests), 3 workers, on the dev server of the branch:

- with the second version of the globe fix: 264 passed, 2 failed. One was that version itself
  (it let go of the globe, see above; and then the test of the globe of the persons, which
  scrolled the list by script, was pulled back: it scrolls with the wheel now, as a reader
  does). The other, `queryBuilderFinds` "every way to search a mention", was one search without
  an answer in 30 seconds under the load of the run: 3 of 3 alone.
- with the final version: **279 passed, 1 failed** of 280. The one, `pillCard` "opens the card
  of the pill before the cursor, or else of the one after it", pressed an arrow key before the
  focus was back in the bar after Escape: a race of the test, which also failed 1 of 12 on the
  branch without today's changes (4 of 12 with them). It waits for the focus now: 20 of 20.

### 419. Lodewijk's questions of 12 December: what I advise, and what waits for his answer

Nothing of this is built. Each is his choice; the advice is mine.

1. **More than one place on the globe?** Now a click on a dot is that place alone: it takes
   the place of what was ticked in the Place filter, also of two ticks. The Place filter itself
   takes more than one, as alternatives. **Advice: yes, a click adds the place, and a click on
   a selected dot takes it away**, as a tick does: the globe is the Place filter drawn as a
   map, and a click that silently drops two ticks is a surprise. It needs a selected dot that
   shows (white, as what is selected elsewhere), which `WorldMap` of `@globalise/map` cannot
   draw yet (one colour for every dot): a small addition to the dev team's package. The dots
   stay those of the results, so after one place the globe shows what goes together with it.
   A mock-up of the selected dot first.
2. **A hit on a scan that two documents share is in both results: a subtle way to say so?**
   133,723 of the 4,387,349 scans are in two documents or more (the offsets database, 7
   December), up to six. Three variants in `docs/screenshots/task-12b/mockup-shared-scan.png`:
   A, a few words behind the scan number of the snippet ("Scan 179 · also in the next
   document"); B, a mark behind the number with the words in its tooltip; C, one line under the
   snippets of the result. **Advice: A**: it is where the eye is when the same passage comes
   twice, on that snippet only, and it needs no pointer. Which documents share a scan can be
   asked of the index per page of results (the documents of the same inventory whose first or
   last scan it is). Upstream #161 (open) marks where a document starts on a scan in the
   viewer: the same fact, told there.
3. **The scan navigation and the search hits of the viewer with Tab** (decision 418). Three
   ways: (a) the dev team mends the cards, so that the focus returns to the tag or word when
   the card closes: the real fix, in `@globalise/design` and the viewer; (b) a second link next
   to "Back to search results" that shows on focus, "Skip to the scan navigation", which is
   ours to add and mends nothing else; (c) leave it, with Shift+Tab. **Advice: (a), as an issue
   for the dev team, and (b) until then if he wants it.**
4. **A list right after the field, before a letter is typed?** The bar already asks for
   suggestions on an empty value, and a field with a hierarchy answers with its top (`event:`,
   `concept:`, `profession:` and the other kinds of concepts, `doctype:`). **Advice: yes for
   the fields with a short, closed list: `settlement:` (35) and `language:` (22, which has no
   suggestions at all now), each with its number of documents.** Not for the names of records
   (729,248 persons, 23,395 ships, 7,365 places, 270 organisations, 277 polities), for
   `inventory:` (6,906), `title:` or `year:`: there the line "Type a value for …" stays.
   `archive:` could start at the top of its tree, as `doctype:` does. An afternoon of work,
   with tests.
5. **`country:`, `scheme:` and `collection:`: out of the menu, or gone?** Out of the menu now
   (decision 418). Gone would mean: no + on the filters *Country*, *Concept scheme* and
   *Collection*, and an old link with `country:Indonesia` reads as a mistake. **Advice: as it
   is**, unless the rule is to be "no field that one tab alone searches": then the three + go
   the way of the two voyage filters.
6. **The + of the two voyage filters is taken away on my reading of his answer** (decision
   418). To confirm.
7. **The titles of the globe filters** (he thought a pull request had changed them, and does not
   see it). None did: the globe is "Map" on every tab, as it was. Task 26 (#71) asked for advice
   on a better name, and decision 391 gave it and changed nothing: **"Settlement map" on the
   Documents tab**, where the dots are the settlements that the documents were sent from, and
   **"Place map" on the other tabs**, next to their Place filter. Still my advice; a rename of
   one heading and its tests, on his word.

### 420. Lodewijk's answers of 12 December, and what was there upstream

His answers to decision 419 and to the advice on the Ships tab: the first filter of the Ships
tab is "Any place" and the three filters of places stand together; the globe is "Settlement
map" on the Documents tab and "Place map" on the others; "Place" on the Places tab is
"Region"; a click on the globe adds a place (2: yes); the note for a scan that two documents
share is variant A (3); a link "Skip to the scan navigation", "and also one for next search
hit" (4); lists for `settlement:` and `language:` before a letter is typed (5); `country:`,
`scheme:` and `collection:` go altogether (6). And two more: the logs keep the hour and not
the minute, and the version becomes 1.0.1-e. Decisions 421 to 428 are these, one each.

**Open upstream PRs** that touch what changes (looked up on 12 December): **#192** ("Show
person places on a globe") reworks `WorldMap.tsx` and `drawMap.ts` of `@globalise/map`: buttons
to zoom, a preview with the keyboard, a place that is "selected" for that preview. It has no
dot that is drawn as selected, which decision 427 needs: that is added here as one optional
property, next to `placeRadius`, so that it is one more thing to carry over when #192 lands.
**#161** (document start markers in the viewer) is the viewer's side of decision 429. None
touches the logs, the suggestions or the filters. #408 (CI and mocked e2e tests) and #349
(dependencies) touch `package.json`, as the version does.

### 421. The filters of places: "Any place" on the Ships tab, "Region" on the Places tab, and the globe by its dots

- **Ships: "Any place"** (was "Place"), and then at once "Voyage departure place" and "Voyage
  arrival place", before "Ship type" and "Owner". The filter is every place of the record of a
  ship, in any role (`ship.yaml` of the reference data: where it was built, rebuilt, taken out
  of use, bought or hired, the place of its owner, and where its voyages start and end; on the
  live index Enkhuizen has 120 ships, of which 1 as a departure and 2 as an arrival, and no
  ship has a voyage place that is not among its places). Next to the two filters of the voyages
  "Place" read as a third kind of place. Its + writes `place:`, which on this tab is the same:
  the label, the row and the pill agree. Its chip is "Any place: Makassar". The other tabs keep
  "Place": no other filter of places is next to it there.
- **Places: "Region"** (was "Place" since 7 December, "Part of" before; decision 290). Its key
  in the url stays `places.part_of`. The filter of the dots of the globe on that tab, which is
  not listed, is still "Place": its chip names a place.
- **The globe: "Settlement map" on the Documents tab, "Place map" on the others** (was "Map";
  the advice of decision 391). By what its dots are: the facet that the globe sets says so
  (`toGlobeLabel` in `Facets.tsx`).
- Tests: `facets.e2e.ts` has the filters of every tab in their order; the tests that tick a
  place on the Ships or the Places tab name the filter by its new label.

### 422. The logs keep the hour, not the minute (changes decisions 306 and 318 where they say "to the minute")

Lodewijk: "change the logging so that it only records the hour of the query (not the minute)".

- An entry has its time in UTC as the start of its hour: `2026-12-08T22:00` (`toHour` in
  `logStore.server.ts`). The same form as before, so that what reads the column still does;
  the minutes are always `00`.
- **Both logs**, the query log and the log of the MCP calls: they are one store, and the reason
  is the same for both. The MCP still sends its time to the minute; the portal keeps the hour.
- **The entries that are already in the logs keep their minute**: nothing rewrites them. A
  question for Lodewijk, not done: bring those back to the hour too, once, when the log is
  opened? It can't be undone.
- The order of the entries is still the order in which they were written (their `id`).
- What the site says about the logs is the content page of the usage logs (the draft
  globalise-portal-content#81): where it says "minute", it has to say "hour". Not changed from
  here.
- Tests: `queryLogStore.server.spec.ts` and `mcpLog.server.spec.ts`.

### 423. Version 1.0.1-e

`package.json`: 1.0.0-e → 1.0.1-e, as Lodewijk asked, in the pull request of this branch (#78).
The footer of the site shows it.

### 424. `country:`, `scheme:` and `collection:` are gone (overwrites decisions 301 and 418 where they keep them)

Lodewijk's answer to question 5 of decision 419: "remove them entirely". Decision 418 had taken
them out of the + menu and kept them as fields.

- **The three fields are out of the registry**, and with them the one kind of search that only
  they had (`by: 'value'` of `RecordsSearch`, with the labels of the schemes that a typed value
  was looked up in). No field is about the records of one tab alone any more.
- **The filters *Country*, *Concept scheme* (its schemes) and *Collection* have no +**: there is
  no field to write. A concept below a scheme has its +, as before (`concept:`). The filters
  themselves are as they were. With the two voyage filters of decision 418 that is one rule: a
  + where the search bar has a field for exactly what the row is.
- **An old link** with `country:Indonesia` searches those words, with the note "“country:” is
  not a field; searched as text." A pill of a scheme from an old link is its label as words,
  with its note ("“scheme” is not a field; “Commodities” is searched as text."). Both as any
  other name that is no field (`header:`).
- **What went with it**: the Documents tab can no longer be a tab that does not search a query
  ("Documents (–)" was for these three fields only), so `whyNotSearched` is no longer asked for
  the documents, in their compiler and in the line that reads the query.
- Tests: `whyNotSearched.spec.ts` (no field without a search of the documents),
  `readQuery.spec.ts`, `facets.spec.ts`, `facets.e2e.ts` ("has no + on a country, a scheme or
  a collection, and one on a concept below a scheme"), `resultTabs.e2e.ts` (the old link).

### 425. A short list is shown right after its field: `settlement:` and `language:`

Lodewijk's answer to question 4 of decision 419: yes.

- **`settlement:`** lists all 35 settlements before a letter is typed, the most used first,
  each with its number of documents; **`language:`** the 22 languages of the documents by their
  English names, which had no suggestions at all. From the first letter on the list narrows
  (the other fields ask from two letters). A short list has no "Show more suggestions": it is
  all of it.
- The registry says which fields: `listed` on a list of values, and the new source
  `languages` (`listsAll` in `fieldRegistry.ts`). A language is written as its field takes it:
  by its name, or by its code where the name does not lead back to it.
- **Not for the other fields**, as advised: the names of records are too many (729,248
  persons), `inventory:` has 6,906 values, and a field with a hierarchy already starts at its
  top. `archive:` is not done: its values are ways through the archive, which the + menu and
  the filter show as a tree; a question for later if he wants it in the bar too.
- Words without a field suggest no settlement and no language, as before.
- Tests: `findSuggestions.server.spec.ts`, `toSuggestions.spec.ts`, the live spec (35
  settlements, Batavia first), `suggestions.e2e.ts`.

### 426. Two more links at the start of the viewer: to the scan navigation and to the next search hit

Lodewijk's answer to question 3 of decision 419: yes to "Skip to the scan navigation", "and
also one for next search hit". The cards that lose the focus stay the dev team's to mend.

- After "Back to search results" (decision 418) Tab stops at **"Skip to the scan navigation"**
  and **"Skip to the next search hit"**, each seen while it has the focus, at the same place.
  Enter gives the focus to the control itself in the bottom bar: for the scans the first that
  can take it ("First scan", or on the first scan the number of the scan), for the hits "Next
  search hit", so that Enter again is the next hit and Tab goes on in the bar.
- **The link to the scans is in every viewer**, also one that was not opened from a search: the
  bar is as far for the keyboard there. The link to the hits is there while the viewer has hits
  (`useActiveHitIndex`, as the bar itself decides).
- The three are one component, `ViewerSkipLinks` (was `SkipToSearchResults`). It finds the
  controls by the names that the viewer gives them; the viewer has no handle for them, and
  none is added to the dev team's bar.
- The name of the third has the words of the button it leads to ("Next search hit"): a test
  that asks for that button by a part of its name finds two. None of ours did; the new test
  asks for the exact name.
- Tests: `openedResult.e2e.ts` ("has two more stops after it for the keyboard …", and the
  viewer that was not opened from a search).

### 427. The globe takes more than one place: a click adds, a click on a selected dot takes out (changes decisions 226 and 367 where a click is one place)

Lodewijk's answer to question 1 of decision 419: yes.

- **A click on a dot is a tick in the place filter**: it adds the place to what is selected
  there, and the results are those of any of the selected places, as two ticks are. A click on
  a selected dot takes its place out. Before, a click was that one place and dropped what was
  ticked in the filter. (`places/globeSelection.ts`, with a spec.)
- **The other places stay on the globe.** The dots were the places of the results with every
  filter, the place filter too, so after one click the globe had that place and what goes with
  it: on most tabs nothing to add. They are now counted as the rows of the place filter are:
  for the query and the other filters. The globe says where the results of the search are, and
  which of those places are selected.
- **A selected dot is white with a dark ring**, on top of the others, and no smaller than 5
  pixels: white is what "selected" is in the portal since 7 December, the dark ring shows on
  the white sea and a light rim around it on the black land. Built without a mock-up with
  variants: it is the selected look that he chose before, on another shape. A screenshot is in
  the pull request; another look is one function in `drawMap.ts`.
- **In the map package** (`@globalise/map`, the dev team's): one optional property of
  `WorldMap`, `isPlaceSelected`, and `selectPlaces` on what `drawMap` returns, which draws the
  selection on the globe as it is turned and zoomed. Upstream #192 reworks the same two files
  (decision 420): this is one property more to carry over.
- **The globe stays as it is after a click.** With no other filter, the request for the dots
  is the same as before the click (no filters at all, where it had an empty set of them), so
  the globe is not asked for again and does not turn back to the middle of its places. Found
  by the test: a second click within half a second of the first fell on a globe that was
  turning.
- **Left**: the card of the dot under the pointer lies over the dots right next to it, so a
  click on a neighbour can land on the card (as before; `MANUAL.md` says to move the pointer
  off the card). And the globe can't be used with the keyboard (decision 414): the place
  filter next to it is the same filter as a list.
- Tests: `globeSelection.spec.ts`; `facets.e2e.ts`: "adds a place with every click on a dot,
  and takes a selected place out with a click on its dot", and the settlements that stay on
  the globe with one of them selected.

### 428. The globe follows the results again (overwrites the second and the fifth point of decision 427)

Lodewijk, on what decision 427 built: "why do all places remain visible on the globe after
applying a filter? This feels counterintuitive to me. I thought selecting multiple places was
mainly for filtering e.g. organisations that have multiple places … But I would still expect
the globe to update after applying a filter."

- **What he had approved** (decision 419, 1): a click adds a place as a tick does, and "the
  dots stay those of the results". Decision 427 went further on its own: it kept every place on
  the globe after a click, because with the places of the results alone there was often no
  second dot to add. That made the globe a list of what can be selected, and no longer the map
  of where the results are. **Taken back**: the dots are the places of the results with every
  filter, the selected places too. The globe is asked for again after a click on it, and turns
  to the places that are left, as it did before 427.
- **What stays of 427**: a click adds the place of a dot to the place filter, a click on a
  selected dot takes it out, the selected dots are white with a dark ring, and what was ticked
  in the filter is kept.
- **Two selected places are alternatives**, as two ticks of every filter are (`MANUAL.md`,
  "Filters"): the records with either place. He read "more than one place" as the records with
  **both**, which narrows. That is not what the globe does, and `MANUAL.md` says so, with the
  way to ask for both: two `place:` terms in the search bar.
- **A question for Lodewijk**: should two selected places mean both? The globe and the place
  filter are one filter, so it changes what two ticks in the list of places mean too, and the
  tree of places counts on "either" (all places below a region ticked is the region ticked).
  A change of that size is not made in this pull request. The other way out is a click that
  is one place alone again, as before 427.
- Tests: `facets.e2e.ts`, "adds a place with a click on a dot, as a tick does, and takes a
  selected place out with a click on its dot" (on the Ships tab, where the globe after the
  first click has the other places of those ships), and the settlements of the documents with
  one of them selected.

### 429. A snippet on a scan that two documents share says so: "Scan 92 · also in the next document"

Lodewijk's answer to question 2 of decision 419: variant A of the mock-up.

- **What it is about.** A scan can have the end of one document and the start of the next. The
  index has all of the text of such a scan in both documents (checked in the offsets database:
  scan 92 of inventory 1763 has the same 28 lines in `…_0069-0092` and in `…_0092-0106`), so a
  hit on it is found in both, and the same passage is in two results. That is right; the list
  did not say it.
- **The note** is behind the scan of the snippet, in its label, lighter than the number: "also
  in the next document", "also in the previous document", or "also in 2 other documents" where
  a scan is in more than two (up to six in the data). On the snippets of that scan only.
- **How it is known.** Only the first and the last scan of a document can be shared: in
  inventory 1763, 48 scans are the end of one of its 105 documents and the start of another,
  and no document lies over another in any other way. The names of the documents say on which
  scans they start and end, so with the snippets of a document the server asks the index for
  the documents of the inventory that end on its first scan or start on its last (one request
  of a few milliseconds, kept for an hour per document). Which of two is "next" is their order
  in the inventory.
- **Not done**: a link to the other document from the note (the note is inside the link of the
  snippet), and the same note in the viewer, where upstream #161 marks where a document starts
  on a scan.
- Tests: `sharedScans.spec.ts`; `snippets.e2e.ts`: the two results of
  `krankbesoeker "van der Stad" inventory:1763` each say that scan 92 is in the other one, and
  a snippet of a scan of one document says nothing.

### 430. The complete run after the answers of 12 December, the translation in the + menu, and the word "Mentions"

- **The complete e2e run** on commit 782e3e10 (decisions 420 to 429), 3 workers, on the dev
  server of the branch, 12 December: **549 passed, 3 failed, 1 flaky** of 553. The three failed
  within the same half minute, each waiting for the spelling variants of a word (`queryLanguage`
  "takes a period in the address that is none …": no results listed for `batavia`;
  `queryReading` "follows the query … when the user goes back": "peper" without its variants;
  `queryLog` "gets whether a filter was on": the search of `peper` not done): the service of the
  variants gave no answer for a moment. Alone, three times each: 9 of 9. The flaky one is
  `snippets` "opens the scan of a snippet with its hit highlighted" for `"prins eugenius"`, as
  in every run (decision 416). `pnpm build`: 1,896 unit tests.
- **In WebKit** the globe is where it was after a click, with the final code: Ships,
  Organisations and Persons at 800 and 1000 px high, within 1 px in all six.
- **The translation in the + menu** (Lodewijk: "is it clear enough for users that all the
  mentions elements don't work for translations?"). It was said only after the fact: a mention
  inside `translation:( … )` is an error in the bar ("“place:” can’t be used inside
  translation:( … ), because the translation isn’t annotated."). The line of `translation:` and
  the hint of its row now say it before: "… which is not tagged: a person, place or event is
  not searched in it." `menu.spec.ts` holds it.
- **The word "Mentions"** (his question: is it clear enough for both the texts and the
  reference data?). **Not changed; advice.** The word names the half that is in the texts. The
  hint of the row says both halves, but it is a tooltip. A word for both: **"Entities &
  events"** (the viewer has "Entity highlights" and "Show events" for the same things), or as
  plain words "Persons, places & more". With "Entities & events" the row "Combine" would read
  "How keywords and entities go together". His choice.

### 431. A snippet of the translation that runs over two scans has the scan of its marked word

Lodewijk, with a screenshot: "Why do translation snippets sometimes not mention the scan
number?" The snippet in it was between one of scan 221 and one of scan 222.

- **Why**: the index has the translation of a document as one text, and cuts the snippets
  from it. The scan of a snippet is the page whose translation has its text (the record of the
  document has the translation per page). A snippet that starts at the end of a page and ends
  on the next is in the text of neither, so it had no page: `locateTranslationSnippets` said so
  in its comment, as a limit.
- **Now** such a snippet is looked for in the text of two pages after each other, and is on the
  page of its first marked word, as a snippet of the text itself is on the scan of its first
  hit. For `translation:(garden Welligoddewatte)` and `translation:(pepper cloves)`: 173
  snippets of the translation, none without a scan (his example has scan 222).
- **Still without a scan**: a snippet whose text is on no page (the record has another text
  than the index), and every snippet of the translation of a document whose record is not read
  within five seconds. `MANUAL.md` says so.
- Tests: `pageTranslations.spec.ts` ("a snippet that runs from a page into the next").

### 432. The row of the + menu is "Mentions & records" (answers the last point of decision 430)

Lodewijk, on the advice of decision 430 ("Entities & events"): "No, it's clear that they are
entities & events; I'm thinking more along the line of 'Mentions and finds' or 'Mentions in text
and data'." Of five suggestions he chose **"Mentions & records"**: a mention is what the texts
are tagged with, a record is what the reference data has, and the row searches both. "Record"
is the word of `MANUAL.md` and of the tabs for an entry of the reference data.

- The row was "Mentions" since decision 390. Its hint, the line of the open menu and the lines
  of its fields stay as decision 418 has them. The folded menu reads "Keywords · Combine ·
  **Mentions & records › Person** · …".
- It is as long as "Document metadata": one line, at 1400 px and on a phone.
- Tests: `menu.spec.ts`, `queryBuilder.e2e.ts`, `queryBuilderFinds.e2e.ts`.

### 433. Two places on the globe stay alternatives (answers the question of decision 428)

Lodewijk, 12 December: "So it now behaves like the other filters, right? Let's keep it this
way then." Two places that are selected on the globe are the records with either of them, as
two ticks of the place filter and of every other filter are. Nothing changes in the code. For
the records with both places, `MANUAL.md` has the way: two `place:` terms in the search bar.

### 434. The searches that were kept to the minute get their hour too (answers the question of decision 422)

Lodewijk, 12 December: "let's round the logs that have already been made to the hour", for
the logs of the portal, "Please do NOT delete any log entries", and "don't touch the MCP logs".

- **When the query log is opened**, by the first search a process logs, one statement brings
  every entry whose time has a minute to its hour: `2026-12-08T22:17` becomes
  `2026-12-08T22:00`, as `toHour` writes the new entries. Only the column `time` changes: no
  entry is deleted, and `id`, which keeps the order in which the searches were run, stays. Once
  done, the statement finds nothing; the four replicas may each run it, which is harmless.
- **Only the query log.** The writer is shared with the MCP log, so it is a setting of the
  table, `hourOfOlderEntries` in `logWriter.server.ts`, on for `search_queries` alone. The MCP
  log and its entries are not touched, nor the MCP server (globalise-mcp#5 stays a draft).
- **On the server it happens by itself** after the merge: no command to run. Undone it can't be.
  The deletion of entries older than twelve months (decision 330) is as it was.
- **Upstream** (`globalise-huygens/globalise-research-portal`): no open pull request touches the
  logs (they are of this fork only); #340 (a draft) touches `server.ts`, not the logs.
- Tests: `queryLogStore.server.spec.ts` (old entries get their hour, all of them are kept; the
  test fails without the setting) and `mcpLog.server.spec.ts` (an old entry of the MCP log
  keeps its minute). In `ARCHITECTURE.md` decision 421 for the hour is corrected to 422.

### 435. The content at 48c3d7c, with the search help

Lodewijk, 12 December: "pull in the latest research-portal-content commit and make sure it's
built in search-vibe so that it will be shown on the website".

- The content moves from `07881a8` to the content repo's `main`, `48c3d7c` (its PRs #68, #100
  and #101). The section *Searching & browsing* is now filled: Searching, Understanding results,
  Filters & facets and Browsing, and the section's index page. Also the release notes of
  1.0.1-e and the privacy page saying that the searches kept before 12 December got their hour
  (decision 434). No pages were added or removed.
- The 15 images and 6 screencasts of the search help are on `id.globalise.nl/…/static/media/`,
  which redirects to the object store like the other content images: all 21 load (PNG, JPEG,
  MP4). The map (`/map`) is not described: it is not linked from the website.
- The image builds the content from the submodule (`pnpm content:build` in the Dockerfile), so
  the merge into search-vibe is what puts the pages on the website.
- Upstream: no open pull request moves the submodule (#349 bumps dependencies, #340 makes the
  configuration readable); upstream `main` has the content at `af8848e`.
- Checks: `content:build --force` builds all 87 pages with the same four warnings as at
  `07881a8` (the Twente hero, `/search`, `/catalog`, `/thesaurus`). On the dev server, in
  WebKit, the five pages of the section load, their 9 images show and the 6 videos load their
  metadata and posters.

### 436. The content at a755247: the MCP server 1.0.0 and what the numbers of the search count

Lodewijk, 13 December: "pull in new commit of globalise-portal-content and make sure the new
portal content is shown on the website".

- The content moves from `48c3d7c` (decision 435) to the content repo's `main`, `a755247` (its
  PRs #102 and #103). *AI assistant* and *Accessing the data* describe the Globalise MCP server
  1.0.0, with setup steps for Claude, ChatGPT and Gemini; *Understanding results* says that a
  result is a document, what the number on the Documents tab counts and that a mention on a
  shared scan is found twice; *Bias & limitations* says that a document can be in the corpus
  more than once (the copies for Amsterdam and Zeeland) and that the assistant can read the
  viewer's translations; the release notes and the load limits in the technical documentation
  are updated, and the four search help pages lose their "What you will learn". No pages were
  added or removed.
- As in decision 435, the image builds the content from the submodule, so the merge into
  search-vibe puts the pages on the website.
- Upstream: no open pull request moves the submodule; upstream `main` has the content at
  `af8848e`.
- Checks: `content:build --force` builds all 87 pages with the same four warnings as at
  `48c3d7c`. On the dev server, in WebKit, the nine changed pages load with their new text, no
  broken images and no "What you will learn".

## Task 31: the introduction video on the home page (14 December 2026)

### 437. The video between the second search bar and the content warning, with a new poster

Lodewijk, 14 December: the video of *Videos* ("Introduction to the VOC archives and the Globalise
project") on the home page, "between the second search bar and the content warning", with a new
poster and below it a link "Read more about the VOC archives →" to `/content/voc-archives-guide`.

- `home.md` already lets through a `<video>`, but the home page shows everything above the
  first `##` as one text block before the second search bar, and the home page had no style for a
  video (it showed at its own size, 1920 pixels wide). `getHomeContent` now takes a paragraph that
  is only a `<video>` out of the text block, with the paragraph right after it if that is only a
  link; `Home.tsx` shows them after the second search bar, 42rem wide like the bar and the
  warning, the link in the style of the warning's "more" link (now one `MoreLink` for both).
  Markdown wraps a `<video>` on a line of its own in a paragraph: that is why the paragraph is
  what is looked for.
- The poster: every frame in which Manjusha speaks has a subtitle burned in, so the poster is the
  top 1600 × 900 pixels of the frame at 4:01.5 (above the subtitle), scaled to 1920 × 1080, with
  "Introduction to the VOC Archives and Globalise / in conversation with Dr. Manjusha Kuruppath"
  in white Noto Serif on the left (Lodewijk chose the frame and the text). The text keeps clear
  of the middle, where WebKit draws its play button. The poster and the text of `home.md` are in
  the content repo; the poster waits there for `scripts/media_sync.py` like the other media.
- Upstream: no open pull request touches the home page.
- Checks: unit tests for the video and its link; on the dev server with the content branch, in
  Chromium and WebKit at 1440 and 390 pixels, the video is 672 × 378 and 358 × 201 pixels, the
  page does not scroll sideways, the poster loads and the link goes to
  `/content/voc-archives-guide`.

### 438. The text of the warning lines up with the video, and the footer's last group with the right edge

Lodewijk, 14 December, on PR #84: the text under "Content warning" did not start at the x of the
video and the [!], and there was "so much space to the right of Research responsibly in the big
footer".

- The warning was a grid of two columns, the icon and the rest, so its text started next to the
  icon. Now only the heading is next to the icon (`display: contents` on the box of the text);
  the text and its link span both columns, so they start at the left edge of the video.
- The three groups of the big footer were equal thirds of the container: the third began at two
  thirds and its links are short, so it ended far from the right edge, where the row below it
  (`space-between`) ends. The groups are now as wide as their links, spread with
  `space-between`, so the last group ends at the right edge like the row below; under 768 pixels
  the two-column and one-column layouts stay as they were.
- Checked in WebKit at 1440, 800 and 390 pixels.

### 439. The content at 359d51f: the introduction video on the home page

Lodewijk, 14 December: "both merged, open the submodule bump PR" (PR #84 here and the content
repo's PR #104).

- The content moves from `a755247` (decision 436) to the content repo's `main`, `359d51f`: only
  its PR #104, which puts the introduction video in `home.md` with the new poster (on the object
  store) and the link "Read more about the VOC archives". Together with PR #84 (task 31,
  decisions 437–438), already in search-vibe, the home page shows the video between the second
  search bar and the content warning.
- As in decision 435, the image builds the content from the submodule, so the merge into
  search-vibe puts the video on the website.
- Upstream: no open pull request moves the submodule.
- Checks: `content:build --force` builds all 87 pages with the same four warnings as at
  `a755247`. On the dev server, in WebKit, the home page shows the video, loads its metadata and
  the poster from id.globalise.nl, and its link goes to `/content/voc-archives-guide`.

### 440. The content at 12ebf14: three new research guides, without "Research workflow"

Lodewijk, 15 December: "pull in updates from globalise-portal-content into this repo
(search-vibe) through a PR and make sure the new content pages are shown on the website".

- The content moves from `359d51f` (decision 439) to the content repo's `main`, `12ebf14` (its
  PRs #105–#118). Four research guides are added: *Lives Claimed, Voices Unheard*, *Terubuk*
  (Malay caviar), *Merchant, not broker* and *Searching "Sara Tielman" in the VOC Archives*
  (petitions), all with status `draft`. The bibliography and related projects are extended,
  the disclaimer gets author contributions and image rights, *AI assistant* adds Mistral Le
  Chat, and *Research workflow* is removed.
- The guides overview builds a card for every page in `research-guides/` that is not `planned`
  (`isResearchGuide`), so the new guides need no change in the app. The site map is a snapshot
  of the content's `SITEMAP.md`, so *Research workflow* is taken out of `siteMap.ts`, as the
  content repo did.
- Problem: *Searching "Sara Tielman"* has an empty `summary`, which the build requires, so the
  build skips that page (it still exits 0, so the image builds). Its placeholder summary was
  emptied on purpose in the content repo on 15 December, so writing one is left to the editors;
  the page shows once a summary is in the content and the submodule is moved again.
- Upstream: no open pull request moves the submodule past this; #432 moves it to `4c1fec5`, an
  ancestor of `12ebf14`. None changes `siteMap.ts`.
- Checks: `content:build --force` builds 89 of 90 pages with one error (the summary above) and
  three warnings (`/search`, `/catalog`, `/thesaurus`); the Twente hero warning of decision 439
  is gone. On the dev server, in WebKit, the three new guides load with their images, the
  overview shows 14 guide cards whose 13 images all load, the changed pages load, and the
  menu no longer has *Research workflow*. Lint, tests, typecheck and build pass.

### 441. The content at 0a1c7c9: the guide on Sara Tielman

Lodewijk, 15 December: "I merged #119. Can you add that as an extra commit to #86?"

- Replaces the problem of decision 440. Lodewijk asked for a draft summary for the guide
  *Searching "Sara Tielman" in the VOC Archives*; it is in the content repo's PR #119, taken from
  the guide's own text, for the author and editors to reword. The content moves from `12ebf14`
  to `0a1c7c9`, the merge of #119 and nothing else.
- Open: the guide has the caption "Fig. 1. Summary of Sara Tielman's request" but no image in
  its source, so the page shows the caption without the figure. That is for the content repo.
- Checks: `content:build --force` builds all 90 pages with the three known warnings. On the dev
  server, in WebKit, the guide loads with its summary and hero image, and the guides overview
  shows 15 cards, this guide among them.

### 442. The content at b335237: Fig. 1 in the guide on Sara Tielman

Lodewijk, 15 December: "I updated the image. Can you pull in the commit from the content repo
once again and add it to #86?"

- Replaces the open point of decision 441. The content moves from `0a1c7c9` to `b335237`, the
  merge of the content repo's PR #120 and nothing else: it adds Fig. 1 (NL-HaNA 1.04.02, inv.
  8308, scan 240, with its image metadata) above the caption "Fig. 1. Summary of Sara
  Tielman's request".
- Checks: the image on `id.globalise.nl/…/static/media/` loads (JPEG); `content:build --force`
  builds all 90 pages with the three known warnings. On the dev server, in WebKit, the guide
  shows the hero and Fig. 1, both loaded.

### 443. Upstream main up to 411c67f7

- PR #87 brings upstream main into `main`: #416 (duplicate React keys), #414
  (`toHierarchyFacetTree` in a file of its own), #426 (the documents index of 10 December), #427
  (an entity is searched by its id), #429 (tapping a highlight on a phone), #430 (the e2e tests
  of 'paard'), #431 (Dependabot updates), #394 (one menu for the annotation highlights in the
  viewer), #434 (the close button of a badge), #433 and #437 (the content in the titles of
  cards and of the viewer, `·` between the parts, "Scan" for page, "Thesaurus" for concept).
  On `main` only `pnpm-lock.yaml` conflicted, with the fork's Dependabot bump (#45); taken
  from upstream, whose #431 has the same updates.
- Conflicts into search-vibe, and how they are solved:
  - the `package.json` files: each line takes the higher version, which is upstream's except
    `@stylistic/eslint-plugin`, which search-vibe already has at ^6; the lockfile is
    search-vibe's, brought up to those versions by `pnpm install`.
  - `parseQuery.server.ts` stays deleted: what #427 fixes there (an entity found by its id and
    not by its label) is how search-vibe's `compileQuery` searches a pill (decision 3 onward).
  - `documents/index.ts` stays search-vibe's: it names the index of 10 December itself.
  - `toHierarchyFacetTree` moves out of `hierarchyFacetItems.server.ts` into
    `toHierarchyFacetTree.ts`, as #414 does, but it is search-vibe's version (labels by path,
    `FacetItem`) that moves.
  - `IconEvents.tsx` stays deleted: search-vibe draws the icon from `iconEvents.svg`, which
    now has #394's new drawing.
  - `searchToViewer.e2e.ts` stays search-vibe's: #430 pins the first hit of 'paard' to
    inventory 10962, scan 601, which is upstream's ranking; search-vibe's test reads the
    document from the link of the snippet and allows the spelling variants.
  - `SearchField.ts`: #434 and search-vibe both added `whiteSpace: 'nowrap'` to a pill; it is
    there once.
- The search's own labels do not change: #437's "Thesaurus" is for the titles of the pages
  only; the "Concept" of the + menu is the search's word for a kind of thing.
- Open upstream PRs that touch the same code: #436 (the histogram from Elasticsearch data,
  fixed bins, filter on range) touches the date filter of the search; #432 documents the query
  language. Nothing to build on in this merge; #436 is for the next merge or a task.
- Checks: `pnpm build` (1,916 unit tests, type-check, lint with 0 errors and 15 warnings, the
  app build). End-to-end, three workers at a load of 12–58: 550 of 553, two flaky that passed
  on a retry (the known `snippets` "hit highlighted" tests, `"slaven Batavia"~5` and
  `person:"Hendrick Swaardecroon"`) and one failed, `queryBuilderFinds` "with every way to
  search a mention" (30 s timeout on `attribute:*…*`), which passed three of three by itself.
  `pnpm audit --prod`: 5 findings, of which only `diff` 8.0.2 (low) comes with this merge.

## Task 32: a sitemap for search engines (16 December 2026)

### 444. A sitemap index with gzipped parts, written by a script and served from a folder

Lodewijk, 16 December: "a set of sitemap.xml files (think of a good structure; gzipped?) for the
entire app, i.e. the content pages and the portal (documents with individual scans, reference data
records, thesaurus records). Maybe a script that I can run from time to time to update (parts of)
the sitemap? The sitemap is for SEO purposes." And: "Use the new page titles that came in through
the last PR" (#433 and #437, decision 443).

- **Upstream.** No merged or open PR on a sitemap. #249 added `robots.txt` (empty since "allow
  indexing", decision 323). Open #432 rewrites the root README, whose paragraph on crawling this
  task changes (it still said that all crawling is disallowed): for the next merge of main.
- **What it holds** (ARCHITECTURE.md, "The sitemap"): the app's own pages and the approved
  content pages; every inventory; every document; every scan; every record of the seven record
  tabs. About 5.9 million urls, so it is a sitemap index (`/sitemap.xml`) with parts of at most
  50,000 urls, each gzipped (`/sitemaps/scans-0001.xml.gz`).
- **Names after the page titles.** A sitemap has no titles; the part names follow the words the
  titles now use: `scans` (not pages), `inventories`, `documents`, and `thesaurus` (not
  concepts) for the tab `concepts`, as `getRecordPageTitle` calls a concept.
- **A document is in it by its record** (`/hdl:20.500.14722/document:…`), not by the viewer: the
  server renders the record with the document's title ("[Letter, 21 June 1757] (Document) ·
  Globalise"), while the viewer is rendered in the browser only (`ssr: false`) and its server
  title is "Scan 0365-0366 · Inventory 10390". The scans are in it by the viewer: there is no
  other page of a scan. A question for Lodewijk: whether search engines should get the viewer of
  a document instead; it is one line in `sitemapParts.ts`.
- **Scans from the manifests.** The page ranges of the documents name 4,489,318 scans, but a
  sample of eight manifests has 2–31 per cent more (covers, blank scans): the manifests are what
  the viewer shows. The 6,912 inventories are those of the documents index.
- **Only approved content.** Drafts and planned pages are online, but a sitemap asks search
  engines to index them; they are left out until approved. `content/home` is left out: it is the
  home page at `/`.
- **lastmod** only where it is true: `dateUpdated` of a content page, and in the index the day a
  file was written. The records and documents have no date of change in the indexes.
- **Not in the image.** The files are some tens of MB and change with the indexes, not with the
  code, so `pnpm sitemap:build <folder> [part ...]` writes them, and the app serves the folder
  `SITEMAP_DIR` (`server.js`, a second `staticMiddleware`); `docker-compose.yaml` mounts
  `./sitemap`. Parts can be written again on their own: the index is written from the files in
  the folder.
- **`robots.txt`** names `https://globalise.nl/sitemap.xml`. Until the folder is on the server
  that url is a 404, which search engines ignore.
- **Module runner.** To use the app's url helpers and the search's tabs, the script runs under
  Vite's `runnerImport` (`packages/app/scripts/sitemap.mjs`); `@globalise/search` exports
  `./tabs` for it.
- **Checked** on 16 December: a full run writes 5,915,361 urls in 126 files (17 MB) in 5.5
  minutes: 48 pages, 6,912 inventories, 337,872 documents, 4,798,570 scans, 729,248 persons,
  7,365 places, 23,395 ships, 270 organisations, 277 polities, 2,068 conversions and 9,336
  thesaurus concepts; every manifest could be read. Every file is well-formed xml; two random
  urls of each file, 26 in all, answer 200 on globalise.nl with the new titles, also for
  inventories with a letter (1179B, 9015C). `server.js` with `SITEMAP_DIR` serves the index as
  `application/xml` and the parts as `application/gzip`. `pnpm build`: 1,922 unit tests, lint
  0 errors.
- Open: canonical urls (`<link rel="canonical">`) are not set; a scan is also reachable with
  url parameters. Not part of this task.

### 445. Every content page in the sitemap, drafts too

Lodewijk, 16 December: "include all content pages (also what is technically 'draft' but already
live on the site)". This replaces the choice of decision 444 to list only approved pages: every
page of the content index is in the part `pages`, whatever its `status` (approved, draft,
planned), as all are served; `content/home` stays out, as it is `/`. With the content at
b335237: 48 → 96 urls (7 of the app, 89 content pages); all 96 answer 200 on globalise.nl.
- The documents stay in the sitemap by their record page (decision 444); explained to Lodewijk
  as: one address per document, the record card with the document's title, rather than the
  viewer, whose page the server sends without the title of the document.

### 446. What a search engine sees of the viewer of a document

Lodewijk asked whether the viewer of a document has the meaningful title for Google too, as it
has in his browser. Checked on globalise.nl, `inventory:10390/0365-0366`:
- The html that the server sends (as Googlebot): the title "Scan 0365-0366 · Inventory 10390 ·
  Globalise", the general description, and no text but the menu (`ssr: false`).
- Rendered (headless Chromium with Googlebot's user agent): after about a second the title is
  "[Letter, 21 June 1757] · Scan 0365 · Inventory 10390 · Globalise" and the transcription is on
  the page. Google renders JavaScript, so it can see this; crawlers and link previews that don't
  run JavaScript see the server's title only. The description stays the general one.
- The viewer then replaces the address with that of the first scan
  (`inventory:10390/0365`): the document's address becomes a scan's, which is in the part
  `scans` already.
- So the documents stay in the sitemap by their record page (decision 444): its title is in the
  html from the server, and its address stays.

### 447. The documents in the sitemap by their viewer

Lodewijk, 16 December: "from the record you don't get to the viewer, which is where a user would
want to go. So no, let's include the viewer links in the sitemap." This replaces the choice of
decisions 444 and 446: the part `documents` lists the viewer of each document
(`/hdl:20.500.14722/inventory:1053/0003-0067`, `createViewerPath`), as the search does
(`toDocumentHref`). What decision 446 found still holds: the server sends the viewer with the
general title, and the viewer replaces the document's address with that of its first scan once it
has loaded.

### 448. The sitemap tries a manifest three times

The first run of `pnpm sitemap:build` after PR #90 was merged lost about half of the scans
(2,326,421 of 4,798,570, the run took 22 minutes instead of 4): many manifests answered with
"fetch failed". A run of the part `scans` alone still lost 24, inventories 8919–8942, three
batches of 8 at once; each of them reads without a problem on its own. So the network dropped
requests for a moment, and one try per manifest is not enough.
- A manifest that can't be read is now tried again after 5 and after 30 seconds
  (`manifestRetryWaits` in `sitemapParts.ts`); one that still fails is reported, as before.
- ARCHITECTURE.md, "The sitemap": check the output for "left out" before copying the folder.

### 449. Each request's router no longer stays in memory

Lodewijk, 17 December: in Portainer the 4 replicas of the app used almost 8 GB, all the server
has. Upstream PRs checked: none open touches `packages/router`, and no issue mentions it.
- The cause: `getRouter` (`packages/router/src/router.ts`, from upstream commit 66d88b47 of 9
  December) gave each route a head that wraps `route.options.head`. The routes are made once, when
  the module `routeTree.gen.ts` is loaded, and the routers of all requests share them, so each
  request wrapped the head of the request before it. Every router, with its query cache and loader
  data, stayed in memory.
- Measured locally with the production build, a headless browser opening document and search
  pages, and heap snapshots: 610 pages left exactly 610 `Router`s and `QueryClient`s behind, and
  the heap still in use after a full collection grew from 64 to 180 MB (about 180 KB a page). With
  the fix the same 610 pages grow it from 38 to 39 MB.
- The fix: each router wraps the head the route has of its own (`getOwnHead`), kept per route.
  `router.spec.ts` checks that a third request gets the same head as the first.
- The shared heads had a second problem: they used the router of the latest request. A request that
  came in while another page was loading gave that page its origin, so a page on one address could
  get an `og:image` on another (since upstream commit 0be602e8 of 8 December). A head now takes the
  origin from the context of its match (`getOrigin` in `RouterContext`), which is how TanStack
  Router passes on what belongs to one router. `router.spec.ts` has a test with two requests at a
  time.
- Why it stopped near 8 GB: the containers have no memory limit, so Node gives each replica a
  heap of a quarter of the server's memory, about 2 GB each. A memory limit per replica would
  keep one replica from taking all of it; that is a setting of the server, not of this repo.
- An issue for the dev team in upstream is drafted, to be posted after Lodewijk has read it.

### 450. A README of the app, a licence and a citation file

Lodewijk, 17 December: the README describes the app, how it is built and how to run it; the code
gets the licence of the Amsterdam Time Machine data index (EUPL v1.2) and a `CITATION.cff` like
theirs, with the Globalise project as its only author (`https://id.globalise.nl/team`), no
individual developers.
- Upstream PRs checked: #432 (BasLee, "Document setup and query language, clean up root readme",
  open) cleans up the same README. Its list of docs and its fixes are taken over here; its move of
  "Social sharing images" to `packages/e2e/README.md` is not, because that file isn't in this
  repository. None open adds a licence or a citation file; upstream has no licence.
- `CITATION.cff` names the release `v1.0.1-e` of 12 December; it is valid by `cffconvert
  --validate`. Update its `version` and `date-released` with each release.
- The licence covers the code only: the README says that the data and the editorial pages have
  their own licences.

### 451. The content at 44b39b4: the guide on the Thai kingdom, all pages published

Lodewijk, 17 December: "Pull in new content and make sure it will be pushed to the live website."

- The content moves from `b335237` to the content repo's `main`, `44b39b4` (content PRs #69,
  #121 and #122). The image builds the content from the submodule, so a merge into search-vibe
  publishes it.
- New: the research guide *Globalising a kingdom of "anti-globalism"?* (`theme-revisiting-thai-kingdom`,
  Pichayapat Naisupap). The guides overview lists it without app changes.
- Changed: every page is marked published with a publication date; the NER documentation from
  Arnoult et al. 2025 in Technical documentation; Reference data aligned with the portal and the
  search indexes; editorial changes to the ethics pages, Citation, Searching, Outputs and Team;
  two archived blog images replaced whose rights could not be cleared. No page is removed or
  renamed, so `siteMap.ts` stays as it is.
- Checks: `content:build --force` builds all 91 pages with the three known warnings (`/search`,
  `/catalog`, `/thesaurus`); the guide's hero and four figures load as JPEG from
  `id.globalise.nl`; on the dev server `/content/theme-revisiting-thai-kingdom` renders and
  `/content/research-guides` links to it. Lint, tests, typecheck and build pass.
- Upstream: the only open PR that moves the submodule, #432, pins `4c1fec5`, an ancestor.

### 452. The content at 629c82a: consistent titles of the collections

Lodewijk, 18 December: "Pull in new content from globalise-portal-content into search-vibe."

- The content moves from `44b39b4` to the content repo's `main`, `629c82a` (content PR #123,
  "Update collection titles for consistency across research guides").
- Changed: the three collections (New Netherland, religious practice, travel writing) have titles
  that start with "Collection - "; the guide *The VOC archives as travel writing* loses its
  subtitle, and its link to the travel-writing collection is now on the name of Keijser's account.
  No page is added, removed or renamed, so `siteMap.ts` stays as it is. The app names none of
  these titles itself; an empty `subtitle:` is left out of the page and no subtitle is shown.
- Checks: `content:build --force` builds all 91 pages with the three known warnings; on the dev
  server (with `GLOBALISE_CONTENT` set to the built content) the collections and
  `/content/research-guides` show the new titles and the travel-writing guide shows no subtitle.
  Lint, tests, typecheck and build pass.
- Upstream: the only open PR that moves the submodule is still #432, pinning `4c1fec5`, an ancestor.

### 453. The content at ac52b49: essays and collections link to each other

Lodewijk, 18 December: "Please pull in newest commits from the portal-content repo and add them to
the PR." Added to the PR of decision 452 (#95), which was still open.

- The content moves on from `629c82a` to `ac52b49` (content PR #124, "Add related document
  collections to research guides").
- Changed: each of the three essays (New Netherland, religious practice in Cochin, travel writing)
  now links to its collection near the top, and each collection links back to its essay; the
  travel-writing guide's closing link to the collection is removed. The introduction of
  `/content/research-guides` now explains the two kinds of guides: essays, and shorter collections
  with "Collection" in the title. The religious-practice essay and collection name each other in
  `related`. No page is added, removed or renamed.
- The new links are written as paths to the markdown files; the build turns them into
  `/content/<slug>` links, without new warnings.
- `related` on a page is only used for related blog posts (`getRelatedBlogPosts` in
  `routeLoaders.ts`), so the two new entries show nothing extra, as with the travel-writing guide
  before. The links in the text already connect the pages; no app change.
- Checks: `content:build --force` builds all 91 pages with the three known warnings; on the dev
  server the new introduction and the links in both directions render. Lint, tests, typecheck and
  build pass.

### 454. The content at f62064d: editorial changes to Bias & limitations and Technical documentation

Lodewijk, 18 December: "There's more commits in research-portal-content. Please add to the PR."
Added to #95, which was still open.

- The content moves on from `ac52b49` to `f62064d` (content PR #125, "Update bias-and-limitations.md
  and other documentation", Stella Verkijk).
- Changed: on *Bias & limitations* the section on events is reworded (no change in what it says);
  on *Technical documentation* the GloBERTise paragraph gets spelling fixes and links to its code
  repository on GitHub. No page is added, removed or renamed; no app change.
- Checks: `content:build --force` builds all 91 pages with the three known warnings, and the built
  pages carry the new text and link. Lint, tests, typecheck and build pass.

### 457. The content at 50852fd: organisations linked, release notes of portal 1.0.2-e and MCP server 1.0.1

Lodewijk, 18 December: "Pull in new commits of portal-content into search-vibe and open a PR".
Numbered 457 because #96 (still open) holds decisions 455 and 456.

- The content moves on from `f62064d` to `50852fd` (content PR #126, "Organisations are linked in
  the search index now; release notes of portal 1.0.2-e and MCP server 1.0.1").
- Changed: *Searching* and *AI assistant* no longer say that organisations are hardly linked (they
  follow decision 455); the release notes get a section on portal 1.0.2-e and MCP server 1.0.1, and
  the known limitations of 1.0.1-e point to it. No page is added, removed or renamed; no app change.
- The release notes name 1.0.2-e, which #96 brings: merge this PR together with or after #96, so
  the site does not announce a version it does not run yet.
- Checks: `content:build --force` builds all 91 pages with the three known warnings, and the built
  release notes carry 1.0.2-e. Lint (no errors), tests, typecheck and build pass.
### 455. The documents index was written again with the links to the organisations: the texts follow (overwrites decisions 412, 415 and 417 where they say that organisations are hardly linked)

Lodewijk asked on 18 December whether the documents index had been updated (links to
organisations, no `gan:` annotations, no `data.globalise.huygens.knaw.nl`), then to bring the
texts and the docs in line, and to check whether the way an organisation is found has to change:
"Didn't we currently still search for (alternative) labels when an organisation pill was used?"

**Upstream** (looked up on 18 December; main is at 411c67f7, which search-vibe has): #427
(merged 14 December) searches a picked entity by its id, `term annotatedText: <kind>:<id>`,
where it searched the label as words: the same search as decision 404 here, so both sides agree.
#426 moved upstream to the index of 10 December. Open #436 (the histogram of the dates) and #432
(a readme of the query language) touch `packages/search`, not the pills or their texts.

**What was found on the live index** (`annotated-documents.2026.12.10`, 18 December):

- **No new index, the same one written again.** Still 337,872 documents under the same name.
  340,584 documents were written since the search server started on 13 December 05:40 UTC, the
  last around 17 December 19:22 UTC. The object indexes: `ship-objects` is of 17 December, the
  others of 6 and 7 December.
- **Organisations are linked.** `group:<id>` is in 245,320 documents (73%); on 12 December two
  organisations were, in some 8,900 (decision 412). 75 of the 270 organisations are linked: the
  Company (`group:ORG_1`) in 217,937 documents (was 5,393), the Batavia High Council of Justice
  in 42,189, the Heren XVII in 41,994, the Chambers in 39,973; 15 in 1,000 or more, 28 in fewer
  than ten. In a random sample of 150 documents with an organisation, 40% of the 21,586 words
  that are tagged as one are linked to an organisation, 24% to a concept alone (the type of
  organisation), the rest to nothing. 59,973 documents have a tagged organisation and no link
  to one.
- **A picked organisation finds what its object card lists.** Of the scans that the cards of
  the Company, the Heren XVII and the Batavia High Council of Justice list (15 pages of their
  lists, spread from the first to the last: 9,558 scans, 13,596 mentions), 9,420 are in a
  document, and every one of those is in a document that the pill finds; 138 are in no document
  of the index. On 12 December that was 4 of 656 (decision 415).
- **The ships of the Leenstra data are linked by the id of their record** (`ship:leenstra_ship0989`,
  17 documents; `ship:leenstra_ship989`, none): 13,886 documents have such a link, and none of
  them only to an id without a record. The gap of decision 412 is closed.
- **`gan:` and the old host are in no document.** No token starts with `gan:` (the 38 documents
  that a prefix finds have the word, *gan:s* for *gantangs*), nor with the `placeId:`,
  `personId:`, `type:` or `event:` of the earlier indexes. Every `id` is on
  `https://id.globalise.nl/`; decision 274 found them on the old host.
- **As it was**: 32 of the 277 polities are linked (2,344 documents, were some 1,700), the
  texts are linked to persons without a record (`person:GM_Femke_…` in 28,280 documents,
  `person:Madison_persons_…` in 1,716), `settlementId` and `professionIdPaths` are empty. A
  linked person is in 75% of the documents, a place in 97%, a ship in 25%.

**The way an organisation is found does not change.** His question: no, not since 11 December.
Decision 404 took the names out: a picked organisation is `group:<id>` alone
(`recordInterval` in `compileQuery.server.ts`), with no label or other name next to it, and a
typed `organisation:compagnie` is the words inside what is tagged as an organisation. Decision
417 said that the pill would find the mentions "without a change here" once the annotations had
the id, and so it is: the pill of the Company counts 217,937 documents, on the Organisations tab
its own record, on the Ships tab the 198 ships it owned. The numbers of the suggestions are
counted with the same query, so they follow too. The search by name stays the second way of the
card of a pill: about six in ten of the tagged words are linked to no organisation.

**What changed here**: only what the page says.

- The card of the pill of an organisation said "the few mentions that are linked to it; most
  mentions of an organisation are not. For its name, use the other way". It says what it says
  for a person and a ship: "the mentions that are linked to it, in any spelling"
  (`explainSpecific`, without the case for `group`).
- The line of `organisation:` in the + menu: "Picked: only that organisation, where the texts
  are linked to it, in any spelling" (was "few mentions in the texts are linked to one"). The
  line of `polity:` keeps "few": still true.
- MANUAL.md: the References of the object card are what a picked organisation finds too; how
  much is linked, with the numbers above; the row of the Leenstra ships is out of "What the
  search does not do yet"; the numbers of the example queries are those of 18 December
  (`manual.live.spec.ts` for the tables with "Found": 7 of 50 differed, by less than 1%, and
  `polity:Mataram` 1,081 → 1,168; the table of the tabs counted with `countTabs`, which was of
  the index when it was nine tenths filled).
- ARCHITECTURE.md: the index was written again under its name.
- One end-to-end test held an assumption about the index (`searchLogic`, "a polity"): that
  `place:Mataram` finds more documents than the picked polity. The polity is now linked in
  1,168 documents and its name is tagged as a place in 1,152. The test now asks what it meant:
  the pill finds documents that the name as words does not (`… NOT place:Mataram`, 958). The
  other 552 tests of the complete run pass on the index as it is.

**Known, and left**

- `findLabels.spec.ts` keeps an id on the old host as its example of "a record under each of
  its addresses": the lookup goes by the last part of an address, whatever the host, and old
  links can still have one.
- The pages of the website say that organisations are hardly linked (Searching, the release
  notes of 1.0.1-e, the AI assistant): changed in a pull request of globalise-portal-content,
  and here with the next move of the content.
- The MCP server had the same words in nine places ("organisations and polities are hardly
  linked at all (search those by name)"). They follow the index in globalise-mcp #10, merged
  on 18 December; its choice between links and names (`match_records`) is the same for every
  kind of record and did not change. Version 1.0.1 (globalise-mcp #11) has the new words;
  mcp.globalise.nl runs it since the evening of 18 December.
- An index that is written again under the same name is not seen by the search: nothing
  compares the page's words with the index. The numbers can be counted again with
  `LIVE_INDEX=true UPDATE_MANUAL=true pnpm exec vitest run packages/search/src/manual.live.spec.ts`.

### 456. Version 1.0.2-e

Lodewijk, 18 December: this pull request (#96) makes version 1.0.2-e of the portal; he merges
it and then asks for the release. `package.json` and `CITATION.cff`: 1.0.1-e → 1.0.2-e, the
citation file with 18 December 2026 as the date of the release (to change if the tag is made on
another day). The footer of the site shows the version.

Since `v1.0.1-e` (12 December, the merge of #78): the documents index written again with the
organisations linked, and the texts that follow it (decision 455); the introduction video on the
home page (437); upstream main up to 411c67f7, with the content in the titles of the cards and
of the viewer (443); the sitemap (444–448); each request's router no longer kept in memory
(449); the README, the licence and the citation file (450); the content up to f62064d. The
release notes of the website are in globalise-portal-content #126, with those of version 1.0.1
of the MCP server.

The decision on the index, 455, is "decision 454" in the commit messages of this branch: the
number was taken by the content of #95 before this branch was merged with search-vibe.

### 458. A banner with the hours over the holidays

Lodewijk, 26 December: a banner tells visitors that the website is fully functional (all times
CET) on 24 December until 20:00, from 28 to 31 December from 08:00 to 20:00, and from 4 January;
outside these hours searching and browsing are not possible, and the MCP server is not available
either.

The banner sits under the menu bar of every page (`HolidayHoursBanner` in `packages/app`), in the
parchment of the portal on the black of the bar, one line on a wide screen. Its text is made from
the periods that are not over yet (`holidayHours.ts`, with a unit test for each change of text),
so it needs no new deploy: 24 December had passed when it was built, so it shows only 28–31
December; after 31 December, 20:00 it says that everything is available again from 4 January;
from 4 January, 00:00 CET, it is gone. The time is read on each render, on the server and in the
browser; at the moment a period ends the two can differ, which is why the text has
`suppressHydrationWarning`. Remove the component after the holidays.

Wording: "**Limited availability over the holidays.** Search, browsing and the MCP server are
available only from 28 to 31 December, daily 08:00–20:00 CET. From 4 January everything works as
usual." "Only" says that they are offline at other times without a second sentence; "daily" says
that 28–31 December is not one period from 08:00 on the 28th to 20:00 on the 31st.

No open upstream PR touches the navigation bar or has a banner. The end-to-end tests were not run:
the search server took no connections on 26 December in the morning (the holiday hours), so every
search test would fail for that reason alone. Screenshots in `docs/screenshots/holiday-hours/`.
