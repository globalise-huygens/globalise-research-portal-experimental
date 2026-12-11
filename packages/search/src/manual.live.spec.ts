import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import elastic from './elasticsearch/client.server';
import { parseSearchQuery } from './fields/parseSearchQuery';
import compileQuery from './indices/documents/compileQuery.server';
import documents from './indices/documents';
import resolveQuery from './indices/resolveQuery.server';

// Counts the example queries of MANUAL.md on the live documents index: the tables with a column
// "Found" under "Query language". Not part of `pnpm test`. To see the numbers next to those of the
// manual:
//   LIVE_INDEX=true pnpm exec vitest run packages/search/src/manual.live.spec.ts
// and to write them into the manual, for a new index:
//   LIVE_INDEX=true UPDATE_MANUAL=true pnpm exec vitest run packages/search/src/manual.live.spec.ts
const describeLive = describe.skipIf(process.env.LIVE_INDEX !== 'true');

const manualPath = new URL('../../../MANUAL.md', import.meta.url);

// The documents that a query finds, as the search compiles it, without spelling variants
async function count(source: string): Promise<number> {
  const { query } = parseSearchQuery(source);
  if (!query) {
    throw new Error(`${source} is no query`);
  }
  const compiled = compileQuery(query, { resolved: await resolveQuery(elastic, query) });
  return (await elastic.count({ index: documents.esIndex, query: compiled })).count;
}

const toNumberText = (number: number) => number.toLocaleString('en-US');

/**
 * The rows of the tables with a column "Found", each with its queries: what is between backticks
 * in its first cell. The alternatives of a row ("`a` or `b`") find the same, and are counted once;
 * queries with " · " between them each have their number.
 */
function findCountedRows(manual: string): { line: number; queries: string[]; found: string }[] {
  const lines = manual.split('\n');
  const rows: { line: number; queries: string[]; found: string }[] = [];
  let inTable = false;
  lines.forEach((text, line) => {
    if (!text.startsWith('|')) {
      inTable = false;
      return;
    }
    const cells = text.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.at(-1) === 'Found') {
      inTable = true;
    } else if (inTable && !/^-+$/.test(cells[0])) {
      const parts = cells[0].split(' · ').map((part) => /`([^`]+)`/.exec(part)?.[1]).filter((query): query is string => query !== undefined);
      rows.push({ line, queries: parts, found: cells.at(-1)! });
    }
  });
  return rows;
}

describeLive('the numbers of MANUAL.md', () => {
  it('counts every example query with a number, and writes the numbers with UPDATE_MANUAL', async () => {
    const manual = readFileSync(manualPath, 'utf8');
    const lines = manual.split('\n');
    const rows = findCountedRows(manual);
    expect(rows.length).toBeGreaterThan(40);

    const changed: string[] = [];
    for (const row of rows) {
      // A row has a number per query, or one for all of them. "–" is still to be counted: a
      // number per query
      const isCountedEach = row.found === '–' || row.found.split(' · ').length === row.queries.length;
      const queries = isCountedEach ? row.queries : row.queries.slice(0, 1);
      const counted = (await Promise.all(queries.map(count))).map(toNumberText).join(' · ');
      if (counted !== row.found) {
        changed.push(`${row.queries.join(' · ')}: ${row.found} → ${counted}`);
        const at = lines[row.line].lastIndexOf(`| ${row.found} |`);
        lines[row.line] = `${lines[row.line].slice(0, at)}| ${counted} |`;
      }
    }

    console.log(`${changed.length} of ${rows.length} numbers differ from MANUAL.md:\n${changed.join('\n')}`);
    if (process.env.UPDATE_MANUAL === 'true') {
      writeFileSync(manualPath, lines.join('\n'));
    }
  }, 300_000);
});
