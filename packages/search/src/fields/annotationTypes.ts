// The annotations in the text of the documents index, as found in the live index of 10 December
// 2026 (DECISIONS.md, decision 385). The text has tokens at every word that is tagged:
//
// - a thing has its type and its class, `ner:Person` and `nerClass:per_name`, and where it is linked
//   to the reference data the id of what it is: `person:Person_26312`, `place:GLOB_816`,
//   `ship:DAS_ship1718`, `group:ORG_1`, `polity:Polity_96`, or `thesaurus:<id>` for a concept;
// - an event has its class of the event ontology and the category of that class: `events:Arriving`
//   and `eventClass:thesaurus:<id of the category>`.
//
// This file is the one place that knows how the index writes them. The classes of the events, their
// labels, their categories and their order are those of the content page `event-ontology`
// (`content/pages/research-responsibly/data/event-ontology.md`).

export type EventCategory = {
  label: string;
  dutchLabel: string;
  // The id of the category in the thesaurus, which the text has at every event of the category
  concept: string;
};

export const eventCategories = {
  movement: { label: 'Movement & transport', dutchLabel: 'Verplaatsing en vervoer', concept: '1259f09e-5379-4629-beb1-0cc94fb413de' },
  possession: { label: 'Possession, trade, finances', dutchLabel: 'Bezit, handel, financiën', concept: 'c5ce9be3-1e95-4b90-a71b-f564e38b2f9f' },
  communication: { label: 'Communication & meetings', dutchLabel: 'Communicatie en ontmoetingen', concept: '1814b29d-2c6b-46dc-88a7-5ced1b524f8d' },
  relations: { label: 'Relations, employment, leadership', dutchLabel: 'Relaties, beroep, leiderschap', concept: 'bf031330-bd86-4633-bb40-fe602d63b3c4' },
  coercion: { label: 'Coercion, control, punishment', dutchLabel: 'Dwang, controle, bestraffing', concept: '6e14977b-5eaf-4294-a67a-ac209a4ca095' },
  conflict: { label: 'Conflict & violence', dutchLabel: 'Conflict en geweld', concept: '9f5c88ad-278c-4e83-9b65-15678a02ac7d' },
  condition: { label: 'Improvement & deterioration', dutchLabel: 'Verbetering en verslechtering', concept: '32205ca1-8866-4c92-ac23-ec5cb1fe05e4' },
} as const satisfies Record<string, EventCategory>;

export type EventCategoryKey = keyof typeof eventCategories;

export const eventCategoryKeys = Object.keys(eventCategories) as EventCategoryKey[];

export type EventType = {
  // The class of the event ontology, as the index writes it
  type: string;
  label: string;
  dutchLabel: string;
  category: EventCategoryKey;
  // A static event: a situation that holds for some time (a presence at a place, a possession).
  // The other classes are dynamic events, which change such a situation
  isState?: true;
};

/** The 75 classes of the event ontology: 57 dynamic events and 18 static ones */
export const eventTypes: readonly EventType[] = [
  { type: 'Translocation', label: 'Translocation', dutchLabel: 'Verplaatsing', category: 'movement' },
  { type: 'Leaving', label: 'Leaving', dutchLabel: 'Vertrek', category: 'movement' },
  { type: 'Arriving', label: 'Arriving', dutchLabel: 'Aankomst', category: 'movement' },
  { type: 'Voyage', label: 'Voyage', dutchLabel: 'Reis', category: 'movement' },
  { type: 'Transportation', label: 'Transportation', dutchLabel: 'Vervoer', category: 'movement' },
  { type: 'BeingAtAPlace', label: 'Being at a place', dutchLabel: 'Aanwezigheid op een plaats', category: 'movement', isState: true },
  { type: 'ChangeOfPossession', label: 'Change of possession', dutchLabel: 'Overgang van bezit', category: 'possession' },
  { type: 'Giving', label: 'Giving', dutchLabel: 'Geven', category: 'possession' },
  { type: 'Getting', label: 'Getting', dutchLabel: 'Ontvangen', category: 'possession' },
  { type: 'Trade', label: 'Trade', dutchLabel: 'Handel', category: 'possession' },
  { type: 'Buying', label: 'Buying', dutchLabel: 'Aankoop', category: 'possession' },
  { type: 'Selling', label: 'Selling', dutchLabel: 'Verkoop', category: 'possession' },
  { type: 'FinancialTransaction', label: 'Financial transaction', dutchLabel: 'Betaling', category: 'possession' },
  { type: 'LosingPossession', label: 'Losing possession', dutchLabel: 'Verlies van bezit', category: 'possession' },
  { type: 'Production', label: 'Production', dutchLabel: 'Productie', category: 'possession' },
  { type: 'HavingInPossession', label: 'Having in possession', dutchLabel: 'Bezit', category: 'possession', isState: true },
  { type: 'BeingInDebt', label: 'Being in debt', dutchLabel: 'Schuld', category: 'possession', isState: true },
  { type: 'Communication', label: 'Communication', dutchLabel: 'Communicatie', category: 'communication' },
  { type: 'Request', label: 'Request', dutchLabel: 'Verzoek', category: 'communication' },
  { type: 'Encounter', label: 'Encounter', dutchLabel: 'Ontmoeting', category: 'communication' },
  { type: 'Visit', label: 'Visit', dutchLabel: 'Bezoek', category: 'communication' },
  { type: 'SocialInteraction', label: 'Social interaction', dutchLabel: 'Overige interactie', category: 'communication' },
  { type: 'BeginningARelationship', label: 'Beginning a relationship', dutchLabel: 'Begin van een relatie', category: 'relations' },
  { type: 'AlteringARelationship', label: 'Altering a relationship', dutchLabel: 'Opzettelijke verandering in een relatie', category: 'relations' },
  { type: 'RelationshipChange', label: 'Relationship change', dutchLabel: 'Verandering in een relatie (algemeen)', category: 'relations' },
  { type: 'EndingARelationship', label: 'Ending a relationship', dutchLabel: 'Einde van een relatie', category: 'relations' },
  { type: 'BeginningContractualAgreement', label: 'Beginning contractual agreement', dutchLabel: 'Sluiten van een overeenkomst', category: 'relations' },
  { type: 'ExtendingContractualAgreement', label: 'Extending contractual agreement', dutchLabel: 'Verlengen van een overeenkomst', category: 'relations' },
  { type: 'EndingContractualAgreement', label: 'Ending contractual agreement', dutchLabel: 'Beëindigen of verbreken van een overeenkomst', category: 'relations' },
  { type: 'SocialStatusChange', label: 'Social status change', dutchLabel: 'Verandering in status', category: 'relations' },
  { type: 'JoiningAnOrganization', label: 'Joining an organization', dutchLabel: 'In dienst treden', category: 'relations' },
  { type: 'LeavingAnOrganization', label: 'Leaving an organization', dutchLabel: 'Uit dienst treden', category: 'relations' },
  { type: 'Replacing', label: 'Replacing', dutchLabel: 'Vervanging', category: 'relations' },
  { type: 'Mismanagement', label: 'Mismanagement', dutchLabel: 'Wanbestuur', category: 'relations' },
  { type: 'BeingInARelationship', label: 'Being in a relationship', dutchLabel: 'Relatie', category: 'relations', isState: true },
  { type: 'Collaboration', label: 'Collaboration', dutchLabel: 'Samenwerking', category: 'relations', isState: true },
  { type: 'HavingContractualAgreement', label: 'Having contractual agreement', dutchLabel: 'Overeenkomst', category: 'relations', isState: true },
  { type: 'BeingAtPeace', label: 'Being at peace', dutchLabel: 'Vrede', category: 'relations', isState: true },
  { type: 'BeingLeader', label: 'Being leader', dutchLabel: 'Leiderschap', category: 'relations', isState: true },
  { type: 'BeingEmployed', label: 'Being employed', dutchLabel: 'Dienstverband', category: 'relations', isState: true },
  { type: 'TakingUnderControl', label: 'Taking under control', dutchLabel: 'Inbeslagname of arrestatie', category: 'coercion' },
  { type: 'Enslaving', label: 'Enslaving', dutchLabel: 'Tot slaaf maken', category: 'coercion' },
  { type: 'ForceToAct', label: 'Force to act', dutchLabel: 'Dwang', category: 'coercion' },
  { type: 'Punishing', label: 'Punishing', dutchLabel: 'Bestraffing', category: 'coercion' },
  { type: 'Occupation', label: 'Occupation', dutchLabel: 'Bezetting', category: 'coercion', isState: true },
  { type: 'StartingConflict', label: 'Starting conflict', dutchLabel: 'Ontstaan van een conflict', category: 'conflict' },
  { type: 'EndingConflict', label: 'Ending conflict', dutchLabel: 'Einde van een conflict', category: 'conflict' },
  { type: 'StartingAWar', label: 'Starting a war', dutchLabel: 'Uitbreken van een oorlog', category: 'conflict' },
  { type: 'ViolentContest', label: 'Violent contest', dutchLabel: 'Gewelddadige confrontatie', category: 'conflict' },
  { type: 'Attacking', label: 'Attacking', dutchLabel: 'Aanval', category: 'conflict' },
  { type: 'Besieging', label: 'Besieging', dutchLabel: 'Belegering', category: 'conflict' },
  { type: 'Invasion', label: 'Invasion', dutchLabel: 'Inval', category: 'conflict' },
  { type: 'Killing', label: 'Killing', dutchLabel: 'Doden', category: 'conflict' },
  { type: 'Uprising', label: 'Uprising', dutchLabel: 'Opstand', category: 'conflict' },
  { type: 'Mutiny', label: 'Mutiny', dutchLabel: 'Muiterij', category: 'conflict' },
  { type: 'BeingInConflict', label: 'Being in conflict', dutchLabel: 'Conflict', category: 'conflict', isState: true },
  { type: 'Unrest', label: 'Unrest', dutchLabel: 'Onrust', category: 'conflict', isState: true },
  { type: 'Damaging', label: 'Damaging', dutchLabel: 'Beschadiging', category: 'condition' },
  { type: 'Repairing', label: 'Repairing', dutchLabel: 'Reparatie', category: 'condition' },
  { type: 'Destroying', label: 'Destroying', dutchLabel: 'Vernieling', category: 'condition' },
  { type: 'Sinking', label: 'Sinking', dutchLabel: 'Zinken', category: 'condition' },
  { type: 'InternalChange', label: 'Internal change', dutchLabel: 'Verandering van toestand', category: 'condition' },
  { type: 'ScalarChange', label: 'Scalar change', dutchLabel: 'Geleidelijke verandering', category: 'condition' },
  { type: 'QuantityChange', label: 'Quantity change', dutchLabel: 'Verandering in hoeveelheid of prijs', category: 'condition' },
  { type: 'Increasing', label: 'Increasing', dutchLabel: 'Toename', category: 'condition' },
  { type: 'Decreasing', label: 'Decreasing', dutchLabel: 'Afname', category: 'condition' },
  { type: 'FallingIll', label: 'Falling ill', dutchLabel: 'Ziek of gewond raken', category: 'condition' },
  { type: 'Healing', label: 'Healing', dutchLabel: 'Genezing', category: 'condition' },
  { type: 'Dying', label: 'Dying', dutchLabel: 'Overlijden', category: 'condition' },
  { type: 'BeingDamaged', label: 'Being damaged', dutchLabel: 'Beschadigde staat', category: 'condition', isState: true },
  { type: 'BeingDestroyed', label: 'Being destroyed', dutchLabel: 'Vernielde staat', category: 'condition', isState: true },
  { type: 'HavingAMedicalCondition', label: 'Having a medical condition', dutchLabel: 'Ziekte of letsel', category: 'condition', isState: true },
  { type: 'HavingInternalState+', label: 'Improved state', dutchLabel: 'Verbeterde toestand', category: 'condition', isState: true },
  { type: 'HavingInternalState-', label: 'Deteriorated state', dutchLabel: 'Verslechterde toestand', category: 'condition', isState: true },
  { type: 'BeingDead', label: 'Being dead', dutchLabel: 'Overleden zijn', category: 'condition', isState: true },
];

/** The types of the things that are tagged: persons, places, things and measures */
export const entityTypes = ['Person', 'Place', 'Group', 'HumanMadeObject', 'PersistentItem', 'Dimension', 'TimeSpan'] as const;

/**
 * The classes of the things that are tagged, each with what it is. A class says more than a type: a
 * `Person` is a name (`per_name`), an occupation (`prf`), a status or another attribute
 */
export const entityClasses = {
  per_name: 'the name of a person',
  prf: 'an occupation or title',
  per_attr: 'another attribute of a person',
  eth_rel: 'an ethno-religious appellation',
  status: 'a civic status',
  loc_name: 'the name of a place',
  loc_adj: 'a word that is derived from the name of a place',
  org: 'an organisation',
  ship: 'the name of a ship',
  ship_type: 'a type of ship',
  cmty_name: 'the name of a commodity',
  cmty_qual: 'a quality of a commodity',
  cmty_quant: 'a quantity of a commodity',
  doc: 'a document',
  date: 'a date',
} as const;

export type EntityClass = keyof typeof entityClasses;

/** What a tagged word can be linked to: the kinds of records of the reference data */
export type RecordLink = 'person' | 'place' | 'ship' | 'group' | 'polity';

const eventTypeNames: ReadonlySet<string> = new Set(eventTypes.map(({ type }) => type));

/** The types of annotation that the earlier `type:` knows: those of the things, and the event classes */
export const annotationTypes: readonly string[] = [...entityTypes, ...eventTypes.map(({ type }) => type)];

/** The token of a type of annotation: `ner:Place` for a thing, `events:Arriving` for an event */
export function toAnnotationToken(type: string): string {
  return `${eventTypeNames.has(type) ? 'events' : 'ner'}:${type}`;
}

/** The token of the class of a thing: `nerClass:per_name` */
export const toClassToken = (entityClass: EntityClass) => `nerClass:${entityClass}`;

/** The token of every event of a category */
export const toCategoryToken = (category: EventCategoryKey) => `eventClass:thesaurus:${eventCategories[category].concept}`;

/** The token of a concept of the thesaurus that a word is linked to, by the id of the concept */
export const toConceptToken = (conceptId: string) => `thesaurus:${conceptId}`;

/** The token of a record that a word is linked to: `place:GLOB_816` */
export const toRecordToken = (link: RecordLink, localId: string) => `${link}:${localId}`;

const normalize = (text: string) => text.trim().toLowerCase();

/** The annotation type with this name, regardless of case: `place` is `Place` */
export function findAnnotationType(name: string): string | undefined {
  return annotationTypes.find((type) => normalize(type) === normalize(name));
}

/** The event class with this name or label in English or Dutch: `Arriving`, `Aankomst`, `Being at a place` */
export function findEventType(value: string): EventType | undefined {
  const wanted = normalize(value);
  return eventTypes.find(({ type, label, dutchLabel }) => [type, label, dutchLabel].some((name) => normalize(name) === wanted));
}

/** The event category with this label in English or Dutch: `Movement & transport`, `Bezit, handel, financiën` */
export function findEventCategory(value: string): EventCategoryKey | undefined {
  const wanted = normalize(value);
  return eventCategoryKeys.find((key) =>
    [eventCategories[key].label, eventCategories[key].dutchLabel].some((label) => normalize(label) === wanted));
}

/**
 * The token of an event class or an event category, by any of the names above. No class has a
 * name of a category
 */
export function findEventToken(value: string): string | undefined {
  const eventType = findEventType(value);
  if (eventType) {
    return toAnnotationToken(eventType.type);
  }
  const category = findEventCategory(value);
  return category && toCategoryToken(category);
}

/** The tokens of every event: those of the categories, which every event has one of */
export const anyEventTokens = eventCategoryKeys.map(toCategoryToken);
