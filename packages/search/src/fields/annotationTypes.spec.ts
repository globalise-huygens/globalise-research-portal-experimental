import { describe, expect, it } from 'vitest';
import {
  anyEventTokens, eventCategories, eventCategoryKeys, eventTypes, findAnnotationType, findEventCategory, findEventToken,
  findEventType, toAnnotationToken, toCategoryToken, toClassToken, toConceptToken, toRecordToken,
} from './annotationTypes';

describe('the event ontology', () => {
  it('has 57 dynamic and 18 static classes, each in one of the seven categories', () => {
    expect(eventTypes).toHaveLength(75);
    expect(eventTypes.filter(({ isState }) => isState)).toHaveLength(18);
    expect(eventCategoryKeys).toHaveLength(7);
    expect(eventCategoryKeys.every((key) => eventTypes.some(({ category }) => category === key))).toBe(true);
  });

  it('names every class and category once, in English and in Dutch', () => {
    const names = [
      ...eventTypes.flatMap(({ type, label, dutchLabel }) => [...new Set([type, label, dutchLabel].map((name) => name.toLowerCase()))]),
      ...Object.values(eventCategories).flatMap(({ label, dutchLabel }) => [label.toLowerCase(), dutchLabel.toLowerCase()]),
    ];

    expect(names.filter((name, position) => names.indexOf(name) !== position)).toEqual([]);
  });
});

describe(findEventToken.name, () => {
  it('finds the token of an event class by its name or label, regardless of case', () => {
    expect(findEventToken('Arriving')).toBe('events:Arriving');
    expect(findEventToken('aankomst')).toBe('events:Arriving');
    expect(findEventToken('being at a place')).toBe('events:BeingAtAPlace');
    // A class with a sign in its name is also written by its label
    expect(findEventToken('Improved state')).toBe('events:HavingInternalState+');
  });

  it('finds the token of a category by its English or Dutch label: the id of the category in the thesaurus', () => {
    expect(findEventToken('Movement & transport')).toBe('eventClass:thesaurus:1259f09e-5379-4629-beb1-0cc94fb413de');
    expect(findEventToken('verplaatsing en vervoer')).toBe(findEventToken('Movement & transport'));
    expect(findEventToken('Coercion, control, punishment')).toBe(toCategoryToken('coercion'));
  });

  it('does not know other values', () => {
    expect(findEventToken('feest')).toBeUndefined();
    expect(findEventToken('Place')).toBeUndefined();
    // A type of the index before, which the ontology does not have
    expect(findEventToken('Payment')).toBeUndefined();
  });

  it('has a token of every category for any event', () => {
    expect(anyEventTokens).toHaveLength(7);
    expect(anyEventTokens).toContain(toCategoryToken('conflict'));
  });
});

describe(findEventType.name, () => {
  it('finds an event class with its labels, and not a category', () => {
    expect(findEventType('betaling')).toMatchObject({ type: 'FinancialTransaction', label: 'Financial transaction', category: 'possession' });
    expect(findEventType('Bezit')).toMatchObject({ type: 'HavingInPossession', isState: true });
    expect(findEventType('Movement & transport')).toBeUndefined();
  });
});

describe(findEventCategory.name, () => {
  it('finds an event category by its English or Dutch label, and not an event class', () => {
    expect(findEventCategory('movement & transport')).toBe('movement');
    expect(findEventCategory('Conflict en geweld')).toBe('conflict');
    expect(findEventCategory('Arriving')).toBeUndefined();
  });
});

describe(findAnnotationType.name, () => {
  it('finds an annotation type regardless of case', () => {
    expect(findAnnotationType('humanmadeobject')).toBe('HumanMadeObject');
    expect(findAnnotationType('arriving')).toBe('Arriving');
    expect(findAnnotationType('constructor')).toBeUndefined();
  });
});

describe('the tokens of the index', () => {
  it('writes the type of a thing and the class of an event as the index has them in the text', () => {
    expect(toAnnotationToken('Place')).toBe('ner:Place');
    expect(toAnnotationToken('HumanMadeObject')).toBe('ner:HumanMadeObject');
    expect(toAnnotationToken('Arriving')).toBe('events:Arriving');
  });

  it('writes the class of a thing, and what a word is linked to', () => {
    expect(toClassToken('per_name')).toBe('nerClass:per_name');
    expect(toConceptToken('8b40ffef-9d82-45d2-8b5b-2554edc6e754')).toBe('thesaurus:8b40ffef-9d82-45d2-8b5b-2554edc6e754');
    expect(toRecordToken('place', 'GLOB_816')).toBe('place:GLOB_816');
    expect(toRecordToken('group', 'ORG_1')).toBe('group:ORG_1');
  });
});
