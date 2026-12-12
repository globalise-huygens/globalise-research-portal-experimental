import type { EntityType } from '@globalise/design';
import type { QueryField } from '@knaw-huc/searchfield';
import type { EntityClass, RecordLink } from './annotationTypes';
import { findLanguageCodes, toLanguageCode } from './languages';
import type { RecordsTab, Tab } from './tabs';

/** The reference indexes with the records of persons, places, ships, organisations and polities */
export type RecordIndex = 'person-objects' | 'place-objects' | 'ship-objects' | 'organization-objects' | 'polity-objects';

/**
 * How the Documents index searches a field. The annotations of the text are in `annotatedText`, as
 * tokens at each of their words (fields/annotationTypes.ts): the class of a thing
 * (`nerClass:per_name`), the class and the category of an event, and the id of the record or
 * concept that a word is linked to (`place:GLOB_816`, `thesaurus:<id>`).
 */
export type DocumentsSearch =
  // Two searches, which the page tells apart. A value that is written is a search by name: its
  // words inside a mention of one of these classes. A picked record is a search by identity: the
  // words that the index links to the record (`link`), whatever their class, which are the
  // mentions that the object card of the record lists as its references. With `linkedInClasses`
  // only the links on a mention of these classes: the words derived from the name of a place.
  // A class without `link` is linked to no records, and has nothing to pick
  | { by: 'mention'; classes: readonly EntityClass[]; link?: RecordLink; linkedInClasses?: true }
  // Records that the text has no class of their own for (the polities): a picked record is the
  // words that are linked to it; a name that is written is the records with that name, each by
  // the words that are linked to it
  | { by: 'link'; link: RecordLink; records: RecordIndex }
  // A thesaurus concept and its narrower concepts: by the paths of concept ids of the document
  // (`paths`), and with `inText` by the concepts that the words of the text are linked to. The text
  // has the concept itself alone, so the narrower concepts are looked up in the thesaurus
  // (elasticsearch/thesaurus.server.ts). With `classes` the field is also the mentions of these
  // classes: a value that is written is found as words inside such a mention too, linked or not,
  // and "any …" (`commodity:*`) is every mention of them
  | { by: 'concept'; paths?: readonly string[]; inText?: true; classes?: readonly EntityClass[] }
  // An event class or category of the event ontology (fields/annotationTypes.ts)
  | { by: 'event' }
  // The words of the value in a text field of the document
  | { by: 'text'; field: string }
  // The value as it is in a field, regardless of case; `contains` for a value that is part of the field.
  // A picked value is found by its id in the field `picked`. `toValue`: what the field holds for a
  // value as it is written, where that is not the same: the code of a language for its name; and
  // `toValues`: the values that it holds for a wildcard pattern over what is written.
  // `separator`: the field joins several values with this between them (`Batavia,Surat`), and a
  // value is found as any of them
  | {
    by: 'keyword'; field: string; match: 'exact' | 'contains'; picked?: string; toValue?: (written: string) => string;
    toValues?: (pattern: string) => string[]; separator?: string;
  }
  // Documents whose dates overlap the years
  | { by: 'years'; start: string; end: string }
  // The words of the value in the English translation of the document, which has no annotations
  | { by: 'translation'; field: string }
  // The earlier query language: `type:place`, and the words that are linked to an id, by the
  // tokens of these kinds of links: `placeId:GLOB2_894`
  | { by: 'annotationType' }
  | { by: 'token'; keys: readonly string[] };

/**
 * How a tab with records (persons, places, ships, …) searches a field. Plain words are searched in
 * the names of the records of the tab.
 */
export type RecordsSearch =
  // The records of the tab itself: the value in their names, and a picked record by its id. With
  // `within`, a picked record is also the records that have it in the ways of `paths`: a place
  // with the places within it, as it is on every other tab
  | { by: 'record'; within?: { records: RecordIndex; paths: readonly string[] } }
  // The value in the names of the records, as plain words are: `title:`
  | { by: 'name' }
  // The records that name a record of another index by one of its names, as a whole value of
  // `field`: the persons of a polity. The index has no id of the polity there
  | { by: 'names'; records: RecordIndex; field: string }
  // The records of the tab that a record of another index names in `field`, by their id: the
  // places of a polity. A value is a name of such records; a picked record is the record itself
  | { by: 'namedBy'; records: RecordIndex; field: string }
  // The records that name a record of another index: the ships with a place, or with an owner. A
  // value is a name of such records; a picked record is the record itself. `fields` hold the id of
  // the record as a whole value. `paths` hold the way to it (hierarchy/paths.ts): they also find
  // what names a record below it, the persons of the places within a place
  | { by: 'link'; records: RecordIndex; fields?: readonly string[]; paths?: readonly string[] }
  // The records with the concept or a narrower one in one of these fields, which hold the ways to
  // their concepts
  | { by: 'concept'; paths: readonly string[] }
  // On the Concepts tab: the concept itself with its narrower concepts, by the ways to it in `path`
  | { by: 'conceptRecord'; path: string }
  // The records whose dates overlap the years
  | { by: 'years'; start: string; end: string }
  // The value as a whole value of a field of the records, whatever its capitals: the country of a
  // place. With `labelled` the field holds the ids of records of the thesaurus that are no
  // concepts (a scheme, a collection): a picked value is such an id, and a typed one is looked
  // up in their labels
  | { by: 'value'; field: string; labelled?: true };

/**
 * Where the suggestions for the value of a field come from, while it is typed in the search bar.
 * A field without one has no suggestions.
 */
export type FieldSuggestions = {
  // The heading of the suggestions of this field: "Persons"
  heading: string;
} & (
  // The records of a reference index, by their names
  | { from: 'records'; index: RecordIndex }
  // Thesaurus concepts, with where they sit in the thesaurus. `roots` are the concepts at the top
  // of what the field is about, by their id: the field suggests them and what is below them. A
  // field without roots is all of the thesaurus, which starts at the fields that have them.
  // `persons` are the fields of the persons index that say how many persons have a concept
  | { from: 'concepts'; roots?: readonly string[]; persons?: readonly string[] }
  // The event classes and categories of fields/annotationTypes.ts
  | { from: 'events' }
  // The titles of the documents
  | { from: 'titles' }
  // The values of a field of the documents; with `separator`, the parts of its joined values
  | { from: 'values'; field: string; separator?: string }
);

export type FieldDefinition = QueryField & {
  label: string;
  // What the field finds, in a line, and a query to try: what the + menu of the search bar says
  explanation: string;
  example?: string;
  // A field of the earlier query language, kept so that old links work. It is not in the menu
  earlier?: true;
  // The things that the + menu lists the field with, where it is found in the text: a person, a
  // place (`mentionThings`). The field is in the second level of each of them, in the order of
  // this registry
  listedWith?: readonly MentionThing[];
  // The entity type whose icon and colour a pill of the field has; a field without one is not shown as a pill
  shownAs?: EntityType;
  suggest?: FieldSuggestions;
  // How each tab searches the field. A tab that is not here can't search it: a query with the
  // field has no results there, and the tab says so (indices/whyNotSearched.ts). That can be the
  // documents too: the country of a place is in no text
  search: { documents?: DocumentsSearch } & Partial<Record<RecordsTab, RecordsSearch>>;
};

/**
 * What the index writes between the settlements of a document that was sent from more than one:
 * `Batavia,Surat` (733 documents, in 132 combinations of the 35 settlements)
 */
export const settlementSeparator = ',';

// What has dates that overlap the years. Every index holds the dates of a document or record in
// the same two fields
const overlappingYears = { by: 'years', start: 'dateBegin', end: 'dateEnd' } as const;
const recordName: RecordsSearch = { by: 'name' };
const ownRecord: RecordsSearch = { by: 'record' };
// The records of every object type but the places and the concepts name the places they have to do
// with, by the way to each: a place is also the places within it
const recordPlace: RecordsSearch = { by: 'link', records: 'place-objects', paths: ['place.tree'] };
// A concept is found by the ways to it, with every concept below it
const conceptItself: RecordsSearch = { by: 'conceptRecord', path: 'conceptPath.tree' };

/**
 * The concepts at the top of what a field with concepts is about, by their id in the thesaurus.
 * The thesaurus has more at its top than is tagged in the texts (`active as`, `relationship`), and
 * what is tagged as one class is spread over several tops: the occupations are those by activity
 * group, by context and by rank, and those of two glossaries (DECISIONS.md, decision 388).
 */
const conceptRoots = {
  occupations: [
    'a46f4f02-8b6b-42d2-adf0-11bfd27fa1bf', // occupations by activity group
    'afcfec2c-d887-4420-a946-b76a92c5975f', // occupations by context
    'f9b372d9-3a15-4b12-9569-35532a7db831', // rank
    '714ed93a-ba27-4b04-8000-259197d4d68c', // professions [South Asia Glossary]
    '86677c3f-1cac-4559-8d11-d62f4046a5c2', // occupations [Japan Glossary]
  ],
  // The scheme "Ethnic, Religious and Caste Categories" of the thesaurus
  identities: [
    'e4282c61-83a8-4c80-a464-0c65661a1272', // religious group
    '8350c460-ad49-40c8-9e9e-987fb30ff176', // ethnicity
    '291b10f3-409b-49b4-88c4-c374283f0f94', // demonym
    '2fec0257-f726-4364-ac83-a9be7fb5284a', // caste
    '37ffee50-ac33-4508-8307-bcabaa6675a2', // ethnic, religious and kaste categories [South Asia Glossary]
    '83c61bbe-f4a1-46a3-b6d6-dddee75c7c69', // ethnic, religious and caste categories [Japan Glossary]
  ],
  statuses: ['b62d8b24-6d20-4067-adb6-f7ca79e0caf3'], // status
  attributes: [
    '2734384b-8653-45ac-825d-619301297486', // form of address
    '96d37f5e-1258-4aa6-83de-c2a9fccf0d00', // human being
    '10eca90c-48a6-4c5e-a8be-047d5907b719', // identity
    '3cc44baf-73e5-4010-96c8-23ce525c04af', // people by relationship
  ],
  commodities: [
    'c8075ed3-cc8d-4ff6-8a42-4ee9fc80ba22', // commodities
    '567e9f31-167e-496b-b9b6-f5691023bb2a', // commodity [South Asia Glossary]
    '5bba526a-726e-48e2-8cfe-a553433b435e', // commodities [Japan Glossary]
  ],
  documents: ['540e828e-5767-44be-9293-e55904bcaae9'], // document
  shipTypes: ['511e4b40-26a7-4da2-b758-a57699c697d0'], // watercraft
} as const;

/**
 * Every field of the query language (glob-portal-infomodel#122, section 1.3): its name, the other
 * names it can be written with, its label and kind, and how each tab searches it. The parser, the
 * compilers and the messages read the fields from here, so a new field, or a field of an index
 * that appears or changes, is a change in this file only.
 */
export const fieldRegistry: readonly FieldDefinition[] = [
  // What is mentioned in the texts, in the order of the + menu: the persons and what is said of
  // them, the places, the ships, the organisations and polities
  {
    name: 'person', label: 'Person', kind: 'object', shownAs: 'person', listedWith: ['person'],
    explanation: 'A person, in the texts and in the reference data. Picked: only that person, where the texts are linked to it. Typed: every person with these words in the name, linked or not.',
    example: 'person:adriaan',
    search: {
      documents: { by: 'mention', classes: ['per_name'], link: 'person' },
      persons: ownRecord,
      // The ships that the person owned, and the polities that the person ruled
      ships: { by: 'link', records: 'person-objects', fields: ['shipOwner'] },
      polities: { by: 'link', records: 'person-objects', fields: ['polityRuler'] },
    },
    suggest: { heading: 'Persons', from: 'records', index: 'person-objects' },
  },
  // What the texts say of persons, after the persons
  {
    name: 'profession', aliases: ['occupation'], label: 'Occupation', kind: 'property', shownAs: 'concept',
    listedWith: ['person'],
    explanation: 'An occupation, rank or title, in the texts and in the reference data. Picked: that occupation and the narrower ones. Typed: every occupation with that label, and these words in a tagged occupation.',
    example: 'profession:koopman',
    search: {
      documents: { by: 'concept', inText: true, classes: ['prf'] },
      persons: { by: 'concept', paths: ['personOccupation.tree'] },
      concepts: conceptItself,
    },
    suggest: { heading: 'Occupations', from: 'concepts', roots: conceptRoots.occupations, persons: ['personOccupation.tree'] },
  },
  {
    name: 'attribute', label: 'Person attribute', kind: 'property', shownAs: 'concept', listedWith: ['person'],
    explanation: 'A form of address, a gender or a family relationship, in the texts and in the reference data. Picked: that attribute and the narrower ones. Typed: every attribute with that label, and these words in a tagged one.',
    example: 'attribute:weduwe',
    search: {
      documents: { by: 'concept', inText: true, classes: ['per_attr'] },
      concepts: conceptItself,
    },
    suggest: { heading: 'Person attributes', from: 'concepts', roots: conceptRoots.attributes },
  },
  {
    name: 'identity', aliases: ['ethnicity'], label: 'Ethno-religious appellation', kind: 'property', shownAs: 'concept',
    listedWith: ['person'],
    explanation: "An ethno-religious appellation, in the texts and in the reference data: the Company's terms, not people's own. Picked: that one and the narrower ones. Typed: every one with that label, and these words in a tagged one.",
    example: 'identity:moor',
    search: {
      documents: { by: 'concept', inText: true, classes: ['eth_rel'] },
      persons: { by: 'concept', paths: ['personIdentity.tree'] },
      concepts: conceptItself,
    },
    suggest: {
      heading: 'Ethnic, religious and caste categories', from: 'concepts', roots: conceptRoots.identities,
      persons: ['personIdentity.tree'],
    },
  },
  {
    name: 'status', label: 'Status', kind: 'property', shownAs: 'concept', listedWith: ['person'],
    explanation: 'A status of a person, such as vrijburger or slaaf, in the texts and in the reference data. Picked: that status and the narrower ones. Typed: every status with that label, and these words in a tagged status.',
    example: 'status:slaaf',
    search: {
      documents: { by: 'concept', inText: true, classes: ['status'] },
      // Every occupation of a person is also in the statuses of the index
      persons: { by: 'concept', paths: ['personStatus.tree'] },
      concepts: conceptItself,
    },
    suggest: { heading: 'Statuses', from: 'concepts', roots: conceptRoots.statuses, persons: ['personStatus.tree'] },
  },

  {
    name: 'place', label: 'Place', kind: 'object', shownAs: 'place', listedWith: ['place'],
    explanation: 'A place, in the texts and in the reference data. Picked: only that place, where the texts are linked to it, in any spelling. Typed: every place with these words in the name, linked or not.',
    example: 'place:Bantam',
    search: {
      documents: { by: 'mention', classes: ['loc_name'], link: 'place' },
      // The place and the places within it: what `place:` is on the other tabs, and what a row
      // of the filter "Place" of this tab counts
      places: { by: 'record', within: { records: 'place-objects', paths: ['place.tree'] } },
      persons: recordPlace,
      // The places of a ship include those of its voyages
      ships: { by: 'link', records: 'place-objects', paths: ['place.tree', 'shipDeparture.tree', 'shipArrival.tree'] },
      organisations: recordPlace,
      polities: recordPlace,
      conversions: recordPlace,
    },
    suggest: { heading: 'Places', from: 'records', index: 'place-objects' },
  },
  {
    // A word that is derived from the name of a place: a people, a language, where goods come from.
    // The index has these as a class of their own, linked to the place. What kind of thing the
    // word is about (a person, cloth, a ship) is not in the index
    name: 'origin', aliases: ['associated'], label: 'Associated place', kind: 'object', shownAs: 'place',
    listedWith: ['person', 'place'],
    explanation: 'A word derived from the name of a place, such as Javaan or Engels, in the texts only: mostly people, also goods and ships. Picked: the words linked to that place. Typed: the words themselves.',
    example: 'origin:engels',
    search: {
      documents: { by: 'mention', classes: ['loc_adj'], link: 'place', linkedInClasses: true },
    },
    suggest: { heading: 'Associated with a place', from: 'records', index: 'place-objects' },
  },
  {
    // The index of the places has the name of the country of today that a place is in. No text
    // is tagged with it. Not in the + menu (Lodewijk, 12 December): it is what the + of the
    // filter "Country" writes, and it can be typed
    name: 'country', label: 'Country', kind: 'metadata',
    explanation: 'The country of today that a place is in, by its English name. Only the places are searched by it.',
    example: 'country:Indonesia',
    search: { places: { by: 'value', field: 'placeCountry' } },
  },
  {
    name: 'ship', label: 'Ship', kind: 'object', shownAs: 'ship', listedWith: ['ship'],
    explanation: 'A ship, in the texts and in the reference data. Picked: only that ship, where the texts are linked to it. Typed: every ship with these words in the name, linked or not.',
    example: 'ship:hollandia',
    search: {
      documents: { by: 'mention', classes: ['ship'], link: 'ship' },
      ships: ownRecord,
    },
    suggest: { heading: 'Ships', from: 'records', index: 'ship-objects' },
  },
  {
    name: 'shiptype', label: 'Ship type', kind: 'property', shownAs: 'concept', listedWith: ['ship'],
    explanation: 'A type of ship or boat, such as jacht or fluit, in the texts and in the reference data. Picked: that type and the narrower ones. Typed: every type with that label, and these words in a tagged ship type.',
    example: 'shiptype:jacht',
    search: {
      documents: { by: 'concept', inText: true, classes: ['ship_type'] },
      concepts: conceptItself,
    },
    suggest: { heading: 'Ship types', from: 'concepts', roots: conceptRoots.shipTypes },
  },
  {
    // `Group` is the type of organisations in the autocomplete and the annotations. The texts tag
    // organisations and polities as one class
    name: 'organisation', aliases: ['organization', 'group'], label: 'Organisation', kind: 'object',
    shownAs: 'organisation', listedWith: ['place', 'organisation'],
    explanation: 'An organisation, in the texts and in the reference data. Picked: only that organisation; few mentions in the texts are linked to one. Typed: every organisation with these words in the name, linked or not.',
    example: 'organisation:compagnie',
    search: {
      documents: { by: 'mention', classes: ['org'], link: 'group' },
      organisations: ownRecord,
      // The ships that the organisation owned
      ships: { by: 'link', records: 'organization-objects', fields: ['shipOwner'] },
    },
    suggest: { heading: 'Organisations', from: 'records', index: 'organization-objects' },
  },
  {
    // The texts have no class for polities: a polity is found where a word is linked to it, and
    // few are. Its name as words is `organisation:` or `place:`
    name: 'polity', label: 'Polity', kind: 'object', shownAs: 'polity', listedWith: ['place', 'organisation'],
    explanation: 'A polity, in the texts and in the reference data. Picked: only that polity; few mentions in the texts are linked to one. Typed: every polity, dynasty or ruler of that name. Its name as words: organisation: or place:.',
    example: 'polity:Mataram',
    search: {
      documents: { by: 'link', link: 'polity', records: 'polity-objects' },
      polities: ownRecord,
      // The places that the record of the polity names as its own: not the places that share a
      // name with it
      places: { by: 'namedBy', records: 'polity-objects', field: 'place' },
      // The persons who ruled the polity or were its subjects: their records name it by a name,
      // which the index has as a way of one level. The index has no id of the polity there, so
      // this is the one field that is searched by the names of a record
      persons: { by: 'names', records: 'polity-objects', field: 'personPolity.tree' },
    },
    suggest: { heading: 'Polities', from: 'records', index: 'polity-objects' },
  },

  // Thesaurus concepts: all of them, and the kinds that are tagged in the text and have no thing
  // of their own above
  {
    name: 'concept', label: 'Concept', kind: 'concept', shownAs: 'concept', listedWith: ['concept'],
    explanation: 'A concept of the thesaurus, in the texts and in the reference data. Picked: that concept and the narrower ones. Typed: every concept with that label.',
    example: 'concept:koopman',
    search: {
      // The type of a document is `doctype:`, not this field: what is found here is marked in the text
      documents: { by: 'concept', inText: true },
      persons: { by: 'concept', paths: ['personOccupation.tree', 'personStatus.tree', 'personIdentity.tree', 'personRelation.tree'] },
      concepts: conceptItself,
      // The types of the other records, and the units and commodities of a conversion
      places: { by: 'concept', paths: ['placeClassification.tree'] },
      ships: { by: 'concept', paths: ['shipClassification.tree'] },
      organisations: { by: 'concept', paths: ['organizationClassification.tree'] },
      polities: { by: 'concept', paths: ['polityType.tree', 'polityDynastyClassification.tree'] },
      conversions: { by: 'concept', paths: ['conversionUnit.tree', 'conversionCommodity.tree'] },
    },
    suggest: {
      heading: 'Concepts', from: 'concepts',
      persons: ['personOccupation.tree', 'personStatus.tree', 'personIdentity.tree'],
    },
  },
  {
    name: 'commodity', label: 'Commodity', kind: 'property', shownAs: 'concept', listedWith: ['concept'],
    explanation: 'A commodity, such as peper or laken, in the texts and in the reference data. Picked: that commodity and the narrower ones. Typed: every commodity with that label, and these words in a tagged commodity or its quality.',
    example: 'commodity:nagelen',
    search: {
      documents: { by: 'concept', inText: true, classes: ['cmty_name', 'cmty_qual'] },
      concepts: conceptItself,
    },
    suggest: { heading: 'Commodities', from: 'concepts', roots: conceptRoots.commodities },
  },
  {
    // A document that a text names, which is another thing than the type of the document itself (`doctype:`)
    name: 'document', label: 'Document reference', kind: 'property', shownAs: 'concept', listedWith: ['concept'],
    explanation: 'A document that a text mentions (its own type is doctype:), in the texts and in the reference data. Picked: that kind and the narrower ones. Typed: every kind with that label, and these words in such a mention.',
    example: 'document:instructie',
    search: {
      documents: { by: 'concept', inText: true, classes: ['doc'] },
      concepts: conceptItself,
    },
    suggest: { heading: 'Documents', from: 'concepts', roots: conceptRoots.documents },
  },
  // What a concept is in: a scheme or a collection of the thesaurus, which are no concepts
  // themselves. The index of the thesaurus names them by their id. No text is tagged with them.
  // Not in the + menu, as `country:`: what the + of their filters writes
  {
    name: 'scheme', label: 'Concept scheme', kind: 'metadata',
    explanation: 'A scheme of the thesaurus, such as Occupations or Commodities: the concepts that are in it. Only the concepts are searched by it.',
    example: 'scheme:occupations',
    search: { concepts: { by: 'value', field: 'conceptScheme.tree', labelled: true } },
  },
  {
    name: 'collection', label: 'Collection', kind: 'metadata',
    explanation: 'A collection of the thesaurus, such as Commodities with ritual uses: the concepts that are in it. Only the concepts are searched by it.',
    example: 'collection:ritual',
    search: { concepts: { by: 'value', field: 'conceptCollection', labelled: true } },
  },

  // An event class or one of the event categories of the event ontology
  {
    name: 'event', label: 'Event', kind: 'category', shownAs: 'event', listedWith: ['event'],
    explanation: 'An event, in the texts only: a class of the event ontology or one of its seven categories. A dynamic event changes a situation (an arrival); a static event is one that holds (a possession).',
    example: 'event:Arriving',
    search: { documents: { by: 'event' } },
    suggest: { heading: 'Events', from: 'events' },
  },

  // Document metadata
  {
    name: 'title', label: 'Title', kind: 'metadata',
    explanation: 'Words in the title of a document. On the other tabs: words in the names of the records.',
    example: 'title:missive',
    search: {
      documents: { by: 'text', field: 'title' },
      persons: recordName,
      places: recordName,
      ships: recordName,
      organisations: recordName,
      polities: recordName,
      concepts: recordName,
      conversions: recordName,
    },
    suggest: { heading: 'Document titles', from: 'titles' },
  },
  {
    name: 'year', label: 'Year', kind: 'year',
    explanation: 'A year, or a period as 1610-1620: the documents and records whose dates overlap it.',
    example: 'year:1610-1620',
    search: {
      documents: overlappingYears,
      // The places and the concepts have no dates
      persons: overlappingYears,
      ships: overlappingYears,
      organisations: overlappingYears,
      polities: overlappingYears,
      conversions: overlappingYears,
    },
  },
  {
    name: 'doctype', aliases: ['documenttype'], label: 'Document type', kind: 'metadata', shownAs: 'concept',
    explanation: 'A type of document, such as a letter. Narrower types are included.',
    example: 'doctype:letter',
    search: {
      documents: { by: 'concept', paths: ['documentTypeIdPaths'] },
      concepts: conceptItself,
    },
    suggest: { heading: 'Document types', from: 'concepts', roots: conceptRoots.documents },
  },
  {
    name: 'archive', label: 'Archive', kind: 'metadata',
    explanation: 'A part of the description of the part of the archive that a document is in: these letters, anywhere in it, also inside a word.',
    example: 'archive:"kamer amsterdam"',
    // A picked part of the archive is the path to it, from the archive facet
    search: { documents: { by: 'keyword', field: 'archiveDescription', match: 'contains', picked: 'eadIdPaths.tree' } },
  },
  {
    // `inventoryNumber:` is the name of the Elasticsearch field, which the earlier query language used
    name: 'inventory', aliases: ['inventoryNumber'], label: 'Inventory', kind: 'metadata',
    explanation: 'The inventory number of the volume that a document is in.',
    example: 'inventory:1053',
    search: { documents: { by: 'keyword', field: 'inventoryNumber', match: 'exact' } },
  },
  {
    name: 'settlement', label: 'Settlement', kind: 'metadata',
    explanation: 'The settlement that a document was sent from, such as Batavia or Ternate. A document of more than one settlement is found by each of them.',
    example: 'settlement:Bantam',
    search: { documents: { by: 'keyword', field: 'settlement', match: 'exact', separator: settlementSeparator } },
    suggest: { heading: 'Settlements', from: 'values', field: 'settlement', separator: settlementSeparator },
  },
  {
    // The index has the code of a language (`nld`); it is written by its English name or its code
    name: 'language', label: 'Language', kind: 'metadata',
    explanation: 'The language of a document, by its English name or its code, such as French or fra; a wildcard fits either. Nearly all documents are Dutch; a document can have more than one language.',
    example: 'language:French',
    search: { documents: { by: 'keyword', field: 'language', match: 'exact', toValue: toLanguageCode, toValues: findLanguageCodes } },
  },

  // The English translation (#122, section 1.6): a machine translation of every document, as one
  // text in the index since 9 December 2026
  {
    name: 'translation', label: 'English translation', kind: 'translation',
    explanation: 'Words in the English translation of a document. What is between the brackets is searched in the translation, the rest of the query in the original.',
    example: 'translation:(pepper cloves)',
    search: { documents: { by: 'translation', field: 'translation' } },
  },

  // The fields of the earlier query language, so that old links keep working
  {
    name: 'type', label: 'Annotation type', kind: 'category', earlier: true,
    explanation: 'Any annotation of a type, as type:place: every word that is tagged as a place, which is place:* and origin:* together.',
    search: { documents: { by: 'annotationType' } },
  },
  {
    name: 'placeId', label: 'Place id', kind: 'object', shownAs: 'place', earlier: true,
    explanation: 'The words that are linked to the place with this id: what a place that is picked from the suggestions finds.',
    search: { documents: { by: 'token', keys: ['place'] } },
  },
  {
    // The earlier index had the concepts of a person under this name; the id of a person is found too
    name: 'personId', label: 'Person or concept id', kind: 'object', shownAs: 'person', earlier: true,
    explanation: 'The words that are linked to the person or the concept with this id, without its narrower concepts.',
    search: { documents: { by: 'token', keys: ['person', 'thesaurus'] } },
  },
];

/**
 * The things that the + menu lists the mentions by: the tabs of the results that have records of
 * what is tagged in the text, and the events. A thing is named by its own field, which is the
 * first of its second level; the organisations and the polities, which the texts tag as one class,
 * are one thing.
 */
export type MentionThing = 'person' | 'place' | 'ship' | 'organisation' | 'concept' | 'event';

export const mentionThings: readonly { field: MentionThing; label: string }[] = [
  { field: 'person', label: 'Person' },
  { field: 'place', label: 'Place' },
  { field: 'ship', label: 'Ship' },
  { field: 'organisation', label: 'Organisation / polity' },
  { field: 'concept', label: 'Concept' },
  { field: 'event', label: 'Event' },
];

const fieldsByName = new Map(fieldRegistry.map((field) => [field.name, field]));

/** The field with this name, as the parser writes it in the query tree: by its name, not an alias */
export function findField(name: string): FieldDefinition | undefined {
  return fieldsByName.get(name);
}

/** The field of the documents index with the English translation */
export function findTranslationField(): string | undefined {
  const search = findField('translation')?.search.documents;
  return search?.by === 'translation' ? search.field : undefined;
}

/**
 * The fields of the kinds of annotation in the text: a person, an occupation, a place, an event.
 * These can follow `NOT IN`: a word where it is not tagged as one
 */
export function getAnnotationFields(fields: readonly FieldDefinition[] = fieldRegistry): FieldDefinition[] {
  return fields.filter(({ earlier, search: { documents } }) =>
    !earlier && (documents?.by === 'mention' || documents?.by === 'event' || (documents?.by === 'concept' && documents.classes !== undefined)));
}

/** The name of the field with this name or alias, regardless of case: `inventoryNumber` is `inventory` */
export function toFieldName(nameOrAlias: string): string | undefined {
  const wanted = nameOrAlias.toLowerCase();
  return fieldRegistry
    .find(({ name, aliases = [] }) => [name, ...aliases].some((known) => known.toLowerCase() === wanted))
    ?.name;
}

/** How a tab with records searches a field, when it can */
export function findSearch(field: string, tab: RecordsTab): RecordsSearch | undefined {
  return findField(field)?.search[tab];
}

/** Whether a tab can search a field: the documents, or a tab with records */
export function canSearch(field: string, tab: Tab): boolean {
  return findField(field)?.search[tab] !== undefined;
}

/** The tabs that can search a field */
export function findTabs(field: string): Tab[] {
  return Object.keys(findField(field)?.search ?? {}) as Tab[];
}
