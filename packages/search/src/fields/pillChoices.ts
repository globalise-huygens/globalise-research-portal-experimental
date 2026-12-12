import { parseObjectCardSplat, thesaurusBase } from '@globalise/common/uri';
import type { EntityToken } from '@knaw-huc/searchfield';
import { toRecordId } from '../indices/pills';
import { toFieldText, toPill } from '../suggestions/pillText';
import { findField, toFieldName, type FieldDefinition } from './fieldRegistry';

/** A way to search what a pill stands for: how the card of the pill names it, and the query text */
export type PillChoice = {
  label: string;
  explanation: string;
  text: string;
};

/**
 * What the card of a pill says and offers (glob-portal-infomodel#122, section 2.1): the kind of
 * thing it is, the record it refers to, and the two ways to search it.
 */
export type PillChoices = {
  // "Person"; for a pill of a field that the search does not know, its type as it is written
  typeLabel: string;
  // The address of the record or concept that the pill refers to, when it is one
  recordUri?: string;
  // The record or concept itself: the pill
  specific: PillChoice;
  // Everything of its kind with the label of the pill in its name: `person:"Hendrick Swaardecroon"`.
  // Not for a field that the search does not know, or whose value is no name (a year, a
  // translation), and not for a pill that is itself the value of a field
  any?: PillChoice;
};

/** How a search by name for the whole words of a label is called, in the card of a pill: `person:"Jan Coen"` */
function toNameContainsLabel(field: FieldDefinition, text: string): string {
  return `Any ${field.label.toLowerCase()} whose name contains “${text}”`;
}

/**
 * A search by name for what is typed so far, in the suggestions: its label, and the query that
 * does what the label says. A word that is still being typed is the start of a word of a name
 * (`person:swaard*` finds Swaardecroon; `person:swaard` is the whole word alone). None for more
 * than one word.
 */
export function toNameSearch(field: FieldDefinition, typed: string): { label: string; text: string } | undefined {
  // More words, of which the last is still being typed, are no whole words yet: as a phrase
  // they would find nothing (`person:"hendrick swaa"`)
  return /^[\p{L}\p{N}]+$/u.test(typed)
    ? { label: `Any ${field.label.toLowerCase()} whose name has a word starting with “${typed}”`, text: `${field.name}:${typed}*` }
    : undefined;
}

export function toPillChoices({ type, id, label }: EntityToken, { isValue = false } = {}): PillChoices {
  const name = toFieldName(type);
  const field = name ? findField(name) : undefined;
  const text = toPill(type, id, label);
  if (!field) {
    return { typeLabel: type, specific: { label: 'This record', explanation: 'Only what was picked.', text } };
  }

  const noun = field.label.toLowerCase();
  return {
    typeLabel: field.label,
    recordUri: toRecordUri(field, id),
    specific: { label: `This ${noun}`, explanation: explainSpecific(field), text },
    ...(takesName(field) && !isValue && {
      any: {
        label: toNameContainsLabel(field, label),
        explanation: explainByName(field, noun),
        text: toFieldText(field.name, label),
      },
    }),
  };
}

// Whether the value of a field can be the label of a pill as text. The fields of the earlier query
// language take an id
function takesName({ kind, earlier }: FieldDefinition): boolean {
  return !earlier && kind !== 'year' && kind !== 'translation';
}

// The address of what was picked from the records or the thesaurus. A value of another kind, such
// as a part of the archive, has no record
function toRecordUri(field: FieldDefinition, id: string): string | undefined {
  const { documentId, localId } = toRecordId(id);
  switch (field.suggest?.from) {
    case 'records':
      return parseObjectCardSplat(documentId) ?? undefined;
    case 'concepts':
      // The id of a concept is written with `thesaurus:` (the suggestions) or without (the filters)
      return `${thesaurusBase}${localId}`;
    default:
      return undefined;
  }
}

/**
 * A text in the place of a pill, with a space where it would run into what is next to the pill.
 * A pill is a term by itself, also right behind a word; a text there would be part of the word.
 * `before` and `after` are the query on both sides.
 */
export function toSeparateTerm(text: string, before: string, after: string): string {
  const lead = /[^\s(]$/.test(before) ? ' ' : '';
  // A boost or a closing bracket still belongs to the term
  const trail = /^[^\s)^~]/.test(after) ? ' ' : '';
  return `${lead}${text}${trail}`;
}

/** Whether a pill is the value of a field, as in `title:@{…}`: there a field with a value can't be written */
export function isValueOfField(before: string): boolean {
  return before.endsWith(':');
}

// What the pill itself finds: a search by identity, as the documents search it. For a person, a
// place and a ship that is the mentions that their object card lists too. The text does not name
// that card: too much of a term of the portal (Lodewijk, 12 December)
function explainSpecific(field: FieldDefinition): string {
  const search = field.search.documents;
  const onOtherTabs = Object.values(field.search).some((other) => other.by === 'record' && 'within' in other && other.within)
    ? ' On the other tabs: with the places within it.'
    : '';
  switch (search?.by) {
    case 'mention':
      if (search.linkedInClasses) {
        return 'Only this record. In the documents: the words derived from its name that are linked to it.';
      }
      // The index links few mentions of an organisation: far fewer than its object card lists
      return search.link === 'group'
        ? 'Only this record. In the documents: the few mentions that are linked to it; most mentions of an organisation are not. For its name, use the other way.'
        : `Only this record. In the documents: the mentions that are linked to it, in any spelling.${onOtherTabs}`;
    case 'link':
      return 'Only this record. In the documents: the mentions that are linked to it.';
    case 'concept':
      return search.inText
        ? 'This concept and every concept below it. In the documents: the mentions that are linked to them.'
        : 'This type and every type below it: the documents of such a type.';
    default:
      return field.suggest?.from === 'records' ? 'Only this record.' : 'Only what was picked.';
  }
}

// What the field with the label as its value finds: a search by name, as the documents search it
function explainByName(field: FieldDefinition, noun: string): string {
  const search = field.search.documents;
  switch (search?.by) {
    case 'mention':
      return `By name. In the documents: these words inside a tagged ${noun}, linked to a record or not.`;
    case 'link':
      return `Every ${noun} with this name. In the documents: the mentions that are linked to one of them.`;
    case 'concept':
      return search.classes
        ? `By name. In the documents: these words inside a tagged ${noun}, and every ${noun} with this label.`
        : `Every ${noun} with this label, and every concept below it.`;
    default:
      return `Every ${noun} with these words in the name, not only this one.`;
  }
}
