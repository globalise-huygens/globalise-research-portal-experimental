import type { QueryDiagnostic, TreeQuery } from '@knaw-huc/searchfield';
import { findAnnotationType, findEventToken } from '../../fields/annotationTypes';
import { type DocumentsSearch, findField } from '../../fields/fieldRegistry';
import { toFieldText } from '../../suggestions/pillText';
import { canSearchAny, isOwnRecord, toPillValue, type PillValue } from '../pills';

export type QueryMessages = {
  // Why the query can't be searched in the documents, and where in the query. With an error the
  // search is not run
  errors: QueryDiagnostic[];
  // What the user should know about how the query was searched
  notices: string[];
};

/**
 * What the registry knows about a query without asking the server: parts that the documents index
 * can't search, and parts that are searched in another way than they read.
 */
export function getQueryMessages(query: TreeQuery | undefined): QueryMessages {
  const errors = new Map<string, QueryDiagnostic>();
  const notices = new Set<string>();
  // Each message once, at the first place it applies to
  const error = ({ span }: TreeQuery, message: string) => {
    if (!errors.has(message)) {
      errors.set(message, { from: span.from, to: span.to, severity: 'error', message });
    }
  };

  const visitValue = (field: string, value: PillValue, node: TreeQuery) => {
    const search = findField(field)?.search.documents;
    const text = value.kind === 'record' ? value.label : value.text;
    if ((search?.by === 'mention' || search?.by === 'link') && value.kind === 'record' && !isOwnRecord(value.id)) {
      // A place of GeoNames that the gazetteer does not have, from a filter of another tab
      notices.add(`“${text}” has no record of its own, so no text is linked to it. For its name as words, write ${toFieldText(field, text)}.`);
    } else if (search?.by === 'event' && !findEventToken(text)) {
      error(node, `“${text}” is not an event class or an event category.`);
    } else if (search?.by === 'annotationType' && !findAnnotationType(text)) {
      error(node, `“${text}” is not an annotation type.`);
    }
  };

  // The values of a pill, through the brackets of `event:(Payment OR Purchase)`
  const visitValues = (field: string, clause: TreeQuery, isOuter = true) => {
    const search = findField(field)?.search.documents;
    // The value of a field of words is words: a field, a year or NOT IN between its brackets
    // has no meaning there, and the compiler has no query for it
    const foreign = isOuter && search && takesWords(search) ? findForeign(clause, search.by === 'text', field) : undefined;
    if (foreign) {
      error(foreign, `“${field}:( … )” takes words, not “${foreign.raw ?? foreign.type}”.`);
      return;
    }
    if (clause.type === 'and' || clause.type === 'or') {
      clause.clauses.forEach((part) => visitValues(field, part, false));
    } else if (clause.type === 'not') {
      // These are found as one place in the text, where "not" has no meaning
      if (search && ['mention', 'link', 'annotationType', 'token'].includes(search.by)) {
        error(clause, `NOT can’t be used inside “${field}:( … )”. Put it outside the brackets, as in ${field}:a NOT ${field}:b.`);
      }
      visitValues(field, clause.clause, false);
    } else {
      const value = toPillValue(clause);
      if (value) {
        visitValue(field, value, clause);
      } else if (search && takesValuesOnly(search)) {
        error(clause, `“${field}:” takes a word, a phrase or a word with a wildcard, not “${clause.raw ?? clause.type}”.`);
      }
    }
  };

  const visit = (node: TreeQuery) => {
    switch (node.type) {
      case 'and':
      case 'or':
      case 'proximity':
      case 'near':
        node.clauses.forEach(visit);
        break;
      case 'not':
        visit(node.clause);
        break;
      case 'not-in':
      case 'containing':
      case 'notcontaining': {
        // Both sides are places in the text. The parser says so for NOT IN; the earlier
        // `containing(type:place, …)` is checked here
        const whole = node.type === 'not-in' || node.container.type === 'term' ? undefined : findWhole(node.clause) ?? findWhole(node.container);
        if (whole) {
          error(whole, `“${whole.raw ?? whole.type}” is about a document as a whole, so it can’t be inside ${node.type}( … ).`);
        }
        // Words of a mention that all have to be found are a mention each, anywhere: that is no
        // one place in the text for a word to be in or not
        const each = [node.clause, node.container].find((side) =>
          side.type === 'field' && findField(side.field)?.search.documents?.by === 'mention' && side.clause.type === 'and');
        if (each?.type === 'field') {
          error(each, `“${each.field}:( … )” with more than one word can’t be next to NOT IN. Write ${each.field}:"…" for words that follow each other, or OR between them.`);
        }
        visit(node.clause);
        visit(node.container);
        break;
      }
      case 'field':
        visitValues(node.field, node.clause);
        break;
      case 'entity':
        if (node.field) {
          visitValue(node.field, toPillValue(node)!, node);
        } else {
          notices.add(`“${node.entityType}” is not a field; “${node.label}” is searched as text.`);
        }
        break;
      case 'any': {
        const search = findField(node.field)?.search.documents;
        if (search && !canSearchAny(search)) {
          error(node, `“${node.field}:*” can’t be searched. Give “${node.field}:” a value, as in ${node.field}:${examples[node.field] ?? 'value'}.`);
        }
        break;
      }
      default:
        break;
    }
  };

  if (query) {
    visit(query);
  }
  return { errors: [...errors.values()], notices: [...notices] };
}

// The fields whose value is words in the text or in a text of the document
function takesWords(search: DocumentsSearch): boolean {
  return search.by === 'mention' || search.by === 'text';
}

// The parts of a value: what is combined in it, or near each other
function partsOf(query: TreeQuery): TreeQuery[] {
  switch (query.type) {
    case 'and':
    case 'or':
    case 'proximity':
    case 'near':
      return query.clauses;
    case 'not':
      return [query.clause];
    default:
      return [];
  }
}

// The first part of a value that is no word: a field, a year, NOT IN, a picked suggestion of
// another field, and in a text of the document (`noPills`) any picked suggestion, which is about
// the annotated text
function findForeign(clause: TreeQuery, noPills: boolean, field: string): TreeQuery | undefined {
  const isForeign = ['field', 'any', 'year', 'not-in', 'containing', 'notcontaining'].includes(clause.type)
    || (clause.type === 'entity' && (noPills || clause.field !== field));
  if (isForeign) {
    return clause;
  }
  for (const part of partsOf(clause)) {
    const found = findForeign(part, noPills, field);
    if (found) {
      return found;
    }
  }
  return undefined;
}

// The first part that is about a document as a whole and has no place in the text: a year, a
// NOT, a field of the metadata or of the translation
function findWhole(clause: TreeQuery): TreeQuery | undefined {
  const search = clause.type === 'field' || clause.type === 'any' ? findField(clause.field)?.search.documents : undefined;
  const isOfDocument = search !== undefined && (['text', 'keyword', 'years', 'translation'].includes(search.by)
    || (search.by === 'concept' && !search.inText));
  if (clause.type === 'year' || clause.type === 'not' || isOfDocument) {
    return clause;
  }
  const parts = clause.type === 'field' ? [clause.clause] : partsOf(clause);
  for (const part of parts) {
    const found = findWhole(part);
    if (found) {
      return found;
    }
  }
  return undefined;
}

// The fields whose value is looked up or compared as a whole, so a `~` or a regular expression has no meaning
function takesValuesOnly(search: DocumentsSearch): boolean {
  return ['concept', 'event', 'keyword', 'link', 'annotationType', 'token'].includes(search.by);
}

const examples: Record<string, string> = {
  polity: 'Mataram',
  concept: 'koopman',
  type: 'place',
  placeId: 'GLOB2_894',
};
