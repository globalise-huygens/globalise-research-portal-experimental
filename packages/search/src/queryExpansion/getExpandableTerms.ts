import type { TreeQuery } from '@knaw-huc/searchfield';

/**
 * The most words of a query that are searched with their spelling variants: more than a query
 * that is typed ever has. The words after these, as in a pasted sentence, are searched as written.
 */
export const maxExpandedTerms = 50;

/**
 * The plain words of a query, which get their spelling variants. Not a phrase in quotes, which is
 * searched as written, the values of pills, words with a wildcard or a `~`, numbers, or either
 * side of NOT IN.
 */
export default function getExpandableTerms(query: TreeQuery | null | undefined, terms = new Set<string>()): Set<string> {
  if (!query) {
    return terms;
  }

  switch (query.type) {
    case 'term':
      if (isWord(query.value)) {
        terms.add(query.value);
      }
      break;
    case 'and':
    case 'or':
    case 'proximity':
    case 'near':
      query.clauses.forEach((clause) => getExpandableTerms(clause, terms));
      break;
    case 'not':
      getExpandableTerms(query.clause, terms);
      break;
    case 'phrase':
    case 'field':
    case 'entity':
    case 'any':
    case 'year':
    case 'not-in':
    case 'containing':
    case 'notcontaining':
    case 'fuzzy':
    case 'prefix-wildcard':
    case 'wildcard':
    case 'regex':
      break;
    default: {
      const unhandled: never = query;
      throw new Error(`Unsupported query: ${JSON.stringify(unhandled)}`);
    }
  }

  return terms;
}

// With a letter: a number or punctuation has no spelling variants
const isWord = (value: string) => /\p{L}/u.test(value);

type TermQuery = Extract<TreeQuery, { type: 'term' }>;

/**
 * The query with each of its plain words replaced: the same words as `getExpandableTerms` gives,
 * at their place in the query. For what is said about a word where it is searched with variants.
 */
export function mapExpandableTerms(query: TreeQuery, replace: (term: TermQuery) => TreeQuery): TreeQuery {
  switch (query.type) {
    case 'term':
      return isWord(query.value) ? replace(query) : query;
    case 'and':
    case 'or':
    case 'proximity':
    case 'near':
      return { ...query, clauses: query.clauses.map((clause) => mapExpandableTerms(clause, replace)) };
    case 'not':
      return { ...query, clause: mapExpandableTerms(query.clause, replace) };
    default:
      return query;
  }
}
