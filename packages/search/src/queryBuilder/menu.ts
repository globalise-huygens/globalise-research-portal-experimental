import type { FieldKind, QueryEdit } from '@knaw-huc/searchfield';
import { type FieldDefinition, fieldRegistry, mentionThings } from '../fields/fieldRegistry';
import { canSearchAny } from '../indices/pills';

/** A way to search with a field: one known person, any person, a word in person mentions */
export type MenuWay = {
  label: string;
  // How it is written in a query
  code: string;
  edit: QueryEdit;
};

/** An item of the + menu of the search bar: something to search with */
export type MenuItem = {
  // As the menu shows it: the way it is written in a query, or the name of a thing
  label: string;
  // What it does and a query to try, for the line under the menu
  explanation: string;
  example?: string;
  // What choosing it writes in the bar
  edit: QueryEdit;
  // The field of the registry, for an item that is one
  field?: string;
  // The ways to search with the field, for a field with more than one
  ways?: MenuWay[];
  // Whether the values of the field are a hierarchy to pick from: the events, the concepts of the thesaurus
  hasTree?: boolean;
  // For a thing that is mentioned in the text (a person, a place): its own field, and then the
  // fields that belong to it. The second level of the menu
  fields?: MenuItem[];
};

export type MenuRow = {
  label: string;
  // What its items are for, in a few words
  hint: string;
  items: MenuItem[];
};

/** The row of the menu with what the texts mention and the reference data has records of */
export const mentionsRow = 'Mentions & records';

// How words are matched, anywhere in the text
const matchItems: MenuItem[] = [
  {
    label: '"exact phrase"', explanation: 'These words, in this order and as they are written: without spelling variants.',
    example: '"schepen ende jachten"', edit: { do: 'wrap', before: '"', after: '"', asValue: true },
  },
  {
    label: '"loose phrase"~1',
    explanation: 'These words with at most one other word between them. A higher number allows more words between them, and another order.',
    example: '"schepen jachten"~1', edit: { do: 'wrap', before: '"', after: '"~1', selects: '1' },
  },
  {
    label: '* any letters',
    explanation: '* stands for any number of letters, also none, anywhere in a word: slav* finds slaven and slavinnen.',
    example: 'slav*', edit: { do: 'append', text: '*', glued: true },
  },
  {
    label: '? one letter', explanation: '? stands for exactly one letter: p?per finds peper and paper.',
    example: 'p?per', edit: { do: 'append', text: '?', glued: true },
  },
  {
    label: 'similar~1',
    explanation: 'One letter may differ, or two with ~2. Finds other spellings, and words that were transcribed with an error.',
    example: 'timmerman~1', edit: { do: 'append', text: '~1', glued: true },
  },
];

// How terms are put together. They work on what is selected in the bar
const combineItems: MenuItem[] = [
  {
    label: 'AND', explanation: 'Both terms. Terms next to each other already mean AND.',
    example: 'peper AND nagelen', edit: { do: 'join', operator: 'AND' },
  },
  {
    label: 'OR', explanation: 'One of the terms, or both.',
    example: 'peper OR nagelen', edit: { do: 'join', operator: 'OR' },
  },
  {
    label: 'NOT', explanation: 'Without the term after it.',
    example: 'peper NOT nagelen', edit: { do: 'wrap', before: 'NOT ', asOne: true },
  },
  {
    label: '( )', explanation: 'Terms that belong together, for example to combine OR with other terms.',
    example: '(foelie OR noten) peper', edit: { do: 'wrap', before: '(', after: ')', asValue: true },
  },
  {
    label: 'within N words',
    explanation: 'Everything between the brackets close together, in any order: at most 5 words apart. Change the 5 to search wider or narrower.',
    example: '(place:Bantam event:Arriving)~5', edit: { do: 'wrap', before: '(', after: ')~5', selects: '5' },
  },
  {
    label: 'not as a …',
    explanation: 'A word where it is not tagged as a place, a person, a ship or another kind: amsterdam as a ship, or in a name.',
    example: 'amsterdam NOT IN place', edit: { do: 'append', text: 'NOT IN' },
  },
];

/**
 * The + menu of the search bar: everything one can search with, in rows. The fields come from the
 * field registry, in its order, so a field that is added there is in the menu. The mentions are
 * listed per thing, as the tabs of the results are (glob-portal-infomodel#122, section 2.2): a
 * person, with at its second level the fields of what the texts tag of persons. They are searched
 * in the texts and in the reference data, and each explanation says so in the same words.
 */
export function getMenu(fields: readonly FieldDefinition[] = fieldRegistry, things = mentionThings): MenuRow[] {
  const inMenu = fields.filter(({ earlier }) => !earlier);
  const ofKinds = (...kinds: FieldKind[]) => inMenu.filter(({ kind }) => kinds.includes(kind));
  const mentions = things.flatMap(({ field: thing, label }) => {
    const listed = inMenu.filter(({ listedWith }) => listedWith?.includes(thing));
    return listed.length > 0 ? [toThingItem(label, listed)] : [];
  });
  const metadata = ofKinds('metadata', 'year');

  return [
    { label: 'Keywords', hint: 'Words, anywhere in the text', items: matchItems },
    { label: 'Combine', hint: 'How keywords and mentions go together', items: combineItems },
    // "Mentions & records" (Lodewijk, 12 December; "Mentions" before): a mention is in the texts,
    // a record in the reference data, and the row searches both
    { label: mentionsRow, hint: 'A person, a place, an event: where the texts are tagged with it, and in the reference data on the other tabs', items: mentions },
    { label: 'Document metadata', hint: 'What is known about a document as a whole', items: metadata.map(toFieldItem) },
    // The translation has no annotations: the mentions are of the original (Lodewijk, 12 December)
    { label: 'Translation', hint: 'The English text, as words: it is not tagged, so no mentions in it', items: ofKinds('translation').map(toFieldItem) },
  ].filter(({ items }) => items.length > 0);
}

/** Every item of a menu: those of its rows, and those of the second level of a thing */
export function getItems(menu: readonly MenuRow[]): MenuItem[] {
  return menu.flatMap(({ items }) => items).flatMap((item) => item.fields ?? [item]);
}

// A thing by its name ("Person"), which writes its own field: the first of the fields that are
// listed with it. Its second level has that field as it is written (`person:`), and the others
function toThingItem(label: string, listed: FieldDefinition[]): MenuItem {
  const fields = listed.map(toFieldItem);
  return { ...fields[0], label, fields };
}

function toFieldItem(field: FieldDefinition): MenuItem {
  const { name, kind, explanation, example, suggest } = field;
  // A search in the translation is everything between its brackets
  const brackets = kind === 'translation';
  const ways = toWays(field);
  // The values of such a field are picked in the menu, which shows them as a tree
  const hasTree = suggest?.from === 'concepts' || suggest?.from === 'events';
  return {
    label: brackets ? `${name}:( … )` : `${name}:`,
    explanation,
    example,
    edit: { do: 'field', name, ...(brackets && { brackets }), ...(hasTree && { picksElsewhere: true }) },
    field: name,
    // One way is the field itself, unless its other values are in the tree
    ways: ways.length > 1 || (hasTree && ways.length > 0) ? ways : undefined,
    hasTree: hasTree || undefined,
  };
}

// The ways to search what is tagged in the text: a record that the tags were linked to, every tag
// of the kind, and a word inside the tags
function toWays({ name, label, kind, search: { documents }, suggest }: FieldDefinition): MenuWay[] {
  const isTagged = kind !== 'metadata' && kind !== 'year' && kind !== 'translation';
  const hasRecords = isTagged && suggest?.from === 'records';
  const hasAny = isTagged && suggest !== undefined && canSearchAny(documents);
  // The words of a value are looked for inside the mentions of the classes of the field
  const hasWords = documents?.by === 'mention' || (documents?.by === 'concept' && documents.classes !== undefined);
  const named = label.toLowerCase();
  const ways: (MenuWay | false)[] = [
    hasRecords && { label: `A known ${named}`, code: `${name}:`, edit: { do: 'field', name } },
    hasAny && { label: `Any ${named}`, code: `${name}:*`, edit: { do: 'term', text: `${name}:*`, field: name } },
    hasWords && { label: `A word in ${named} mentions`, code: `${name}:*…*`, edit: { do: 'field', name, wildcards: true } },
  ];
  return ways.filter((way) => way !== false);
}
