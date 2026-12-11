import type { Client } from '@elastic/elasticsearch';
import { toTotal } from '../elasticsearch/requestSize.server';
import { failIfNotWhole } from '../elasticsearch/searchMessages';
import {
  atOrBelowConcepts, findBelow, findPathsFrom, getThesaurus, isTagged, type Thesaurus, thesaurusIndex,
} from '../elasticsearch/thesaurus.server';
import { createTimedCache, oneHour } from '../elasticsearch/timedCache';
import { toTextField } from '../hierarchy/paths';
import countDocuments from './countDocuments.server';
import { findDutchLabels } from './dutchLabels.server';
import { findMatchingName, matchScore } from './matchScore';
import { toNameQuery } from './nameQuery';
import { anyValue, toFieldText, toPill } from './pillText';
import type { FoundSuggestion, Hierarchy, HierarchyNode } from './suggestionTypes';

// The index with the persons, whose ways to concepts say how many persons a concept has
const personsIndex = 'person-objects';
const idPrefix = 'thesaurus:';
// What is in the place of a concept at the top of all concepts: the kinds of concepts, each a field
const groupPrefix = 'group:';

// The thesaurus is asked for more concepts than are counted, and more are counted than are shown.
// A concept with many labels is far down the answer of the index, also when one of its labels is
// the text: the ones whose label fits the text best are counted, and of those the ones that a
// document or person has are shown
const found = 50;
const minimumCandidates = 10;
const candidatesPerShown = 2;
// How long the suggestions wait for the Dutch labels, in milliseconds
const patienceForDutch = 200;
const maxUnused = 3;
// As many concepts below a concept as the list of the search bar shows, and as a level of the tree
// of the + menu does
const maxNarrower = 8;
const maxNarrowerInTree = 60;

type Concept = {
  uuid: string;
  label: string;
};

type Counts = {
  documents: number;
  persons?: number;
};

/** A field with concepts, as the suggestions need it: from its entry in the field registry */
export type ConceptField = {
  // The name of the field in the registry
  name: string;
  // What its concepts are called together: "Occupations"
  heading: string;
  // The concepts at the top of what the field is about; without them, all of the thesaurus
  roots?: readonly string[];
  // The fields of the persons index that say how many persons have a concept
  persons?: readonly string[];
  // Whether a search for a concept of the field looks in the texts, where only the concepts that
  // are tagged are found; else in what is known of a document as a whole
  inText: boolean;
  // For a field that is all of the thesaurus: the fields with the kinds of concepts, which are its top
  groups?: readonly ConceptField[];
};

/**
 * The concepts of a field with a label that starts with the text, or has a word that does, with
 * where each sits in the thesaurus. A concept that no document and no person has is left out,
 * because a search for it finds nothing; with `keepUnused` a few of them follow the others, marked
 * as known to the thesaurus only. Without a text: the top of the field, as a way in.
 */
export async function findConcepts(
  elastic: Client, field: ConceptField, text: string, { size, keepUnused }: { size: number; keepUnused: boolean },
): Promise<FoundSuggestion[]> {
  const thesaurus = await getThesaurus(elastic);
  if (!text.trim()) {
    return findTop(elastic, thesaurus, field, maxNarrowerInTree);
  }
  const named = toNameQuery(text);
  const result = await elastic.search<{ title?: string[] }>({
    index: thesaurusIndex,
    size: found,
    _source: ['title'],
    // Of a field with roots: the concepts at or below them
    query: field.roots ? { bool: { must: [named], filter: [atOrBelowConcepts(field.roots)] } } : named,
  });
  failIfNotWhole(result);
  const scored = result.hits.hits
    .map((hit) => {
      const uuid = toUuid(hit._id!);
      const names = hit._source?.title ?? [];
      const concept = { uuid, label: thesaurus.labels.get(uuid) ?? names[0] ?? uuid };
      return { concept, names, score: matchScore([concept.label, ...names], text) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(minimumCandidates, size * candidatesPerShown));
  const concepts = scored.map(({ concept }) => concept);
  // The Dutch labels are asked for at once, so that they are there when the counts are
  const [counts, dutch] = await Promise.all([
    countConcepts(elastic, field, concepts),
    findDutchLabels(concepts.map(({ uuid }) => uuid), patienceForDutch),
  ]);

  const counted = scored
    .map((candidate, position) => ({ ...candidate, counts: counts[position] }))
    .sort((a, b) => b.score - a.score || total(b.counts) - total(a.counts));
  const used = counted.filter((candidate) => total(candidate.counts) > 0).slice(0, size);
  const unused = keepUnused ? counted.filter((candidate) => total(candidate.counts) === 0).slice(0, maxUnused) : [];

  return [...used, ...unused].map(({ concept, names, counts: ofConcept }) => ({
    ...toSuggestion(thesaurus, field, concept, ofConcept),
    also: toOtherLabel(concept, names, text, dutch.get(concept.uuid)),
  }));
}

/**
 * The concepts above and below a concept, each with its counts, so that a whole group or a more
 * specific concept can be searched instead. Below it are the concepts that a search finds
 * something for, the most found first; with `inTree` as many as a level of the tree of the + menu
 * shows. `id` is the id of a concept, or of the field itself (`toGroupId`), whose level is its top.
 */
export async function getConceptHierarchy(
  elastic: Client, field: ConceptField, id: string, { inTree = false } = {},
): Promise<Hierarchy | undefined> {
  const thesaurus = await getThesaurus(elastic);
  const size = inTree ? maxNarrowerInTree : maxNarrower;
  if (id.startsWith(groupPrefix)) {
    const group = [field, ...(field.groups ?? [])].find(({ name }) => toGroupId(name) === id);
    return group && {
      of: (await toGroups(elastic, [group]))[0],
      broader: [],
      narrower: await findTop(elastic, thesaurus, group, size),
    };
  }

  const uuid = toUuid(id);
  const label = thesaurus.labels.get(uuid);
  const paths = findPathsFrom(thesaurus, uuid, field.roots);
  // Only a concept of the thesaurus, and of this field: an id from a request is not searched unseen
  if (label === undefined || paths.length === 0) {
    return undefined;
  }
  const self = { uuid, label };
  const broader = toConcepts(thesaurus, [...new Set(paths.flat())]);
  const [[of], above, narrower, dutch] = await Promise.all([
    countConcepts(elastic, field, [self]),
    countConcepts(elastic, field, broader),
    findNarrower(elastic, thesaurus, field, uuid, size),
    findDutchLabels([uuid, ...broader.map((concept) => concept.uuid)], patienceForDutch),
  ]);
  const withDutch = (suggestion: FoundSuggestion, concept: Concept) => ({ ...suggestion, also: toOtherLabel(concept, [], '', dutch.get(concept.uuid)) });

  return {
    of: withDutch(toSuggestion(thesaurus, field, self, of), self),
    broader: broader
      .map((concept, position) => withDutch(toSuggestion(thesaurus, field, concept, above[position]), concept))
      .filter((suggestion) => !suggestion.thesaurusOnly),
    narrower,
  };
}

/** The id of the top of a field with concepts, in the place of the id of a concept */
export const toGroupId = (fieldName: string) => `${groupPrefix}${fieldName}`;

// The top of a field: the kinds of concepts for all of the thesaurus; else its roots, and for a
// field with one root what is right below it
async function findTop(elastic: Client, thesaurus: Thesaurus, field: ConceptField, size: number): Promise<FoundSuggestion[]> {
  if (field.groups) {
    return (await toGroups(elastic, field.groups)).filter(({ documents = 0 }) => documents > 0);
  }
  const roots = field.roots ?? [];
  if (roots.length === 1) {
    return findNarrower(elastic, thesaurus, field, roots[0], size);
  }
  const concepts = toConcepts(thesaurus, roots);
  const counts = await countConcepts(elastic, field, concepts);
  return concepts
    .map((concept, position) => toSuggestion(thesaurus, field, concept, counts[position]))
    .filter((suggestion) => !suggestion.thesaurusOnly);
}

// A kind of concepts as a line to pick: every mention of the kind, with the top of its field below it
async function toGroups(elastic: Client, fields: readonly ConceptField[]): Promise<FoundSuggestion[]> {
  const counts = await countDocuments(elastic, fields.map(({ name }) => toFieldText(name, anyValue)));
  return fields.map(({ name, heading }, position): FoundSuggestion => ({
    field: name, id: toGroupId(name), label: heading, value: anyValue, documents: counts[position], paths: [], hasNarrower: true,
  }));
}

// The concepts right below a concept that a search finds something for, the most found first
async function findNarrower(
  elastic: Client, thesaurus: Thesaurus, field: ConceptField, uuid: string, size: number,
): Promise<FoundSuggestion[]> {
  const children = [...thesaurus.children.get(uuid) ?? []];
  // In the texts only what is tagged is found: of the concepts that are, the ones with the most
  // tagged documents below them are counted. Elsewhere each one is counted
  const candidates = field.inText
    ? children
      .map((child) => ({ child, weight: toWeight(thesaurus, child) }))
      .filter(({ weight }) => weight > 0)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, size)
      .map(({ child }) => child)
    : children;
  const concepts = toConcepts(thesaurus, candidates);
  const [counts, dutch] = await Promise.all([
    countConcepts(elastic, field, concepts),
    findDutchLabels(candidates, patienceForDutch),
  ]);
  return concepts
    .map((concept, position) => ({
      ...toSuggestion(thesaurus, field, concept, counts[position]),
      also: toOtherLabel(concept, [], '', dutch.get(concept.uuid)),
    }))
    .filter((suggestion) => !suggestion.thesaurusOnly)
    .sort((a, b) => (b.documents ?? Infinity) - (a.documents ?? Infinity))
    .slice(0, size);
}

// How much the texts are tagged with a concept and what is below it: the documents of each of
// them, added up. More than the documents that a search finds, as one document can have several
const toWeight = (thesaurus: Thesaurus, uuid: string) =>
  [uuid, ...findBelow(thesaurus, [uuid])].reduce((sum, concept) => sum + (thesaurus.tagged.get(concept) ?? 0), 0);

function toSuggestion(thesaurus: Thesaurus, field: ConceptField, concept: Concept, counts: Counts): FoundSuggestion {
  const toNodes = (path: string[]): HierarchyNode[] =>
    path.flatMap((uuid) => (thesaurus.labels.has(uuid) ? [{ id: toId(uuid), label: thesaurus.labels.get(uuid)! }] : []));
  const children = [...thesaurus.children.get(concept.uuid) ?? []];
  // A concept that the texts are tagged with, and that no search counted: a group with more
  // concepts below it than the search server takes in one search (requestSize.server.ts). It is
  // shown without a number, so that what is below it can be reached
  const isUncounted = total(counts) === 0 && field.inText && isTagged(thesaurus, concept.uuid);

  return {
    field: field.name,
    id: toId(concept.uuid),
    label: concept.label,
    ...(isUncounted ? {} : counts),
    ...(total(counts) === 0 && !isUncounted && { thesaurusOnly: true }),
    paths: findPathsFrom(thesaurus, concept.uuid, field.roots).map(toNodes).filter((path) => path.length > 0),
    hasNarrower: field.inText ? children.some((child) => isTagged(thesaurus, child)) : children.length > 0,
  };
}

const toConcepts = (thesaurus: Thesaurus, uuids: readonly string[]): Concept[] =>
  uuids.flatMap((uuid) => (thesaurus.labels.has(uuid) ? [{ uuid, label: thesaurus.labels.get(uuid)! }] : []));

/**
 * The label to show next to the preferred one, which is in English: the Dutch one. When neither
 * shows what was typed, the label that matched it is shown instead, so that it is clear why the
 * concept is suggested.
 */
function toOtherLabel({ label }: Concept, names: string[], text: string, dutchLabel: string | undefined): string | undefined {
  const isSame = (name: string) => name.toLowerCase() === label.toLowerCase();
  if (text && matchScore([label, dutchLabel ?? ''], text) === 0) {
    return findMatchingName(names.filter((name) => !isSame(name)), text) ?? dutchLabel;
  }
  return dutchLabel && !isSame(dutchLabel) ? dutchLabel : undefined;
}

// How many documents and persons a search for each concept finds, in this field
async function countConcepts(elastic: Client, field: ConceptField, concepts: Concept[]): Promise<Counts[]> {
  const personFields = (field.persons ?? []).map(toTextField);
  const [documents, persons] = await Promise.all([
    countDocuments(elastic, concepts.map(({ uuid, label }) => toPill(field.name, toId(uuid), label))),
    personFields.length > 0 ? countPersons(elastic, personFields, concepts) : undefined,
  ]);
  return concepts.map((_, position) => ({ documents: documents[position], ...(persons && { persons: persons[position] }) }));
}

const countedPersons = createTimedCache({ maxAge: oneHour, maxEntries: 5000, maxKeyLength: 300 });

async function countPersons(elastic: Client, fields: string[], concepts: Concept[]): Promise<number[]> {
  const uncounted: string[] = [];
  let counted: Promise<number[]> | undefined;
  const countAll = async () => {
    const { responses } = await elastic.msearch({
      searches: uncounted.flatMap((uuid) => [{ index: personsIndex }, {
        size: 0,
        track_total_hits: true,
        // Anywhere in a way: the persons with the concept, or with a concept below it
        query: { bool: { should: fields.map((name) => ({ match_phrase: { [name]: toId(uuid) } })), minimum_should_match: 1 } },
      }]),
    });
    return responses.map(toTotal);
  };

  return Promise.all(concepts.map(({ uuid }) => countedPersons(`${fields.join()}|${uuid}`, async () => {
    const position = uncounted.push(uuid) - 1;
    await Promise.resolve();
    counted ??= countAll();
    return (await counted)[position];
  })));
}

const toUuid = (id: string) => id.slice(id.lastIndexOf(':') + 1);
const toId = (uuid: string) => `${idPrefix}${uuid}`;

const total = ({ documents, persons = 0 }: Counts) => documents + persons;
