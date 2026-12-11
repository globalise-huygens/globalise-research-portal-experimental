import type { Client } from '@elastic/elasticsearch';
import type { QueryDslQueryContainer, SortResults } from '@elastic/elasticsearch/lib/api/types';
import { toConceptToken } from '../fields/annotationTypes';
import { documentsIndex, tabDefinitions } from '../fields/tabs';
import { toLevels, toThesaurusId } from '../hierarchy/paths';
import { searchTogether, toTotal } from './requestSize.server';
import { failIfNotWhole } from './searchMessages';
import { createTimedCache, oneHour } from './timedCache';

/** The index of the thesaurus: that of the Concepts tab */
export const thesaurusIndex = tabDefinitions.concepts.index;
// The field of the thesaurus with the ways to a concept, from broad to narrow (hierarchy/paths.ts)
const pathsField = 'conceptPath';

/** The concepts at or below one of these, by their ids: a filter on the thesaurus, for a field that is about one kind of concepts */
export function atOrBelowConcepts(roots: readonly string[]): QueryDslQueryContainer {
  return { terms: { [`${pathsField}.tree`]: roots.map((root) => `thesaurus:${root}`) } };
}
// As many concepts as one answer has; the thesaurus has some 9,000
const pageSize = 5000;

/**
 * The thesaurus as the search needs it: where every concept sits, and which concepts the texts of
 * the documents are tagged with. A concept is named by its id alone, without `thesaurus:`.
 */
export type Thesaurus = {
  // The preferred label of a concept
  labels: ReadonlyMap<string, string>;
  // The ways to a concept: the concepts above it, one list per way, the top first. A concept at
  // the top has one way, which is empty
  paths: ReadonlyMap<string, readonly string[][]>;
  // The concepts right below a concept
  children: ReadonlyMap<string, ReadonlySet<string>>;
  // In how many documents a word of the text is linked to the concept itself. A concept that is
  // not here is in no text
  tagged: ReadonlyMap<string, number>;
};

/** A concept as the thesaurus is made from it: its id, its label and the ways to it, the top first */
export type ConceptRecord = { id: string; label: string; ways: readonly string[][] };

/** The thesaurus of these concepts, of which the given ones are tagged in the texts */
export function toThesaurus(concepts: readonly ConceptRecord[], tagged: ReadonlyMap<string, number>): Thesaurus {
  const children = new Map<string, Set<string>>();
  for (const { id, ways } of concepts) {
    for (const way of ways) {
      const parent = way.at(-1);
      if (parent) {
        children.set(parent, (children.get(parent) ?? new Set()).add(id));
      }
    }
  }
  return {
    labels: new Map(concepts.map(({ id, label }) => [id, label])),
    // A concept at the top has one way, which is empty
    paths: new Map(concepts.map(({ id, ways }) => [id, ways.length > 0 ? ways.map((way) => [...way]) : [[]]])),
    children,
    tagged,
  };
}

type ConceptSource = { label?: string; [pathsField]?: string[] };

/**
 * Reads the thesaurus, and counts for each of its concepts the documents that are tagged with it.
 *
 * The text of a document has a token for a concept itself, not for what is above it, so a search
 * for a group of concepts names every concept of the group. A group of the thesaurus has up to
 * thousands of concepts; the ones that the texts are tagged with are far fewer, and a search
 * names only those. The index can't list its tokens, so each concept
 * is counted: some 9,000 small searches, sent together, in about a second.
 */
async function readThesaurus(elastic: Client): Promise<Thesaurus> {
  const concepts: ConceptRecord[] = [];
  let after: SortResults | undefined;
  let total: number;
  for (;;) {
    // In the order of the address of a concept, which each has one of: a page ends between two
    // concepts. (In the order of the index itself, `_doc`, a page ended inside the documents of
    // one number, which each part of the index has, and one concept of 9,336 was left out)
    const found = await elastic.search<ConceptSource>({
      index: thesaurusIndex, size: pageSize, _source: ['label', pathsField], sort: ['id'], search_after: after, track_total_hits: true,
    });
    failIfNotWhole(found);
    const { hits: { hits, total: all } } = found;
    total = typeof all === 'number' ? all : all?.value ?? 0;
    for (const hit of hits) {
      const id = toThesaurusId(hit._id!);
      // The last level of a way is the concept itself
      const ways = (hit._source?.[pathsField] ?? []).map((path) => toLevels(path).map(toThesaurusId).slice(0, -1));
      concepts.push({ id, label: hit._source?.label ?? id, ways });
    }
    if (hits.length < pageSize) {
      break;
    }
    after = hits.at(-1)!.sort;
  }
  // The thesaurus is kept for an hour, and a search for a group names the concepts of it: one
  // that is missing is not searched
  if (concepts.length !== total) {
    throw new Error(`The thesaurus was read in part: ${concepts.length} of ${total} concepts`);
  }

  const counts = await searchTogether(elastic, concepts.map(({ id }) => [
    { index: documentsIndex },
    { size: 0, track_total_hits: true, query: { term: { annotatedText: toConceptToken(id) } } },
  ]));
  const tagged = new Map(concepts.map(({ id }, at) => [id, toTotal(counts[at])] as const).filter(([, documents]) => documents > 0));
  return toThesaurus(concepts, tagged);
}

const kept = createTimedCache({ maxAge: oneHour, maxEntries: 1, maxKeyLength: 10 });

/** The thesaurus, kept for an hour: the thesaurus and the documents change, but not often */
export function getThesaurus(elastic: Client): Promise<Thesaurus> {
  return kept('thesaurus', () => readThesaurus(elastic));
}

/** Every concept below the given ones, at any depth */
export function findBelow({ children }: Thesaurus, ids: readonly string[]): Set<string> {
  const below = new Set<string>();
  const visit = (id: string) => {
    for (const child of children.get(id) ?? []) {
      if (!below.has(child)) {
        below.add(child);
        visit(child);
      }
    }
  };
  ids.forEach(visit);
  return below;
}

/**
 * The given concepts with the concepts below them that a text is tagged with: what a search for
 * the concepts looks for in the texts. A given concept stays, tagged or not.
 */
export function findTaggedWithBelow(thesaurus: Thesaurus, ids: readonly string[]): string[] {
  const tagged = [...findBelow(thesaurus, ids)].filter((id) => thesaurus.tagged.has(id));
  return [...new Set([...ids, ...tagged])];
}

/** Whether a text is tagged with the concept or with one below it */
export function isTagged(thesaurus: Thesaurus, id: string): boolean {
  return findTaggedWithBelow(thesaurus, [id]).some((concept) => thesaurus.tagged.has(concept));
}

/**
 * The ways to a concept that start at one of the roots, each from its root on, in the order of the
 * roots; without roots, all of its ways. A root itself has one way, which is empty; a concept that
 * is not below a root has none.
 */
export function findPathsFrom({ paths }: Thesaurus, id: string, roots?: readonly string[]): string[][] {
  const ways = paths.get(id) ?? [];
  if (!roots) {
    return ways.map((way) => [...way]);
  }
  if (roots.includes(id)) {
    return [[]];
  }
  const fromRoot = ways.flatMap((way) => {
    const start = way.findIndex((level) => roots.includes(level));
    return start < 0 ? [] : [way.slice(start)];
  });
  // Two ways can be one from their root on
  return [...new Map(fromRoot.map((way) => [way.join(), way])).values()]
    .sort((a, b) => roots.indexOf(a[0]) - roots.indexOf(b[0]));
}
