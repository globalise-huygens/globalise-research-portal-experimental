import { describe, expect, it } from 'vitest';
import { findEvents, getEventHierarchy } from './eventSuggestions';

const labels = (text: string) => findEvents(text).map(({ label }) => label);

describe(findEvents.name, () => {
  it('finds an event class by its Dutch label, with its category after it', () => {
    expect(labels('aankomst')).toEqual(['Arriving', 'Movement & transport']);
  });

  it('finds an event class by its English label or its name in the index', () => {
    expect(labels('arriv')).toEqual(['Arriving', 'Movement & transport']);
    expect(labels('beingAtA')).toEqual(['Being at a place', 'Movement & transport']);
  });

  it('finds a category by a word of its English or Dutch label', () => {
    expect(labels('finance')).toEqual(['Possession, trade, finances']);
    expect(labels('financiën')).toEqual(['Possession, trade, finances']);
    // A word that is a class too: the class, and its category by its own label
    expect(labels('handel')).toEqual(['Trade', 'Possession, trade, finances']);
  });

  it('lists the categories without a text, and nothing for a text that fits nothing', () => {
    expect(labels('')).toHaveLength(7);
    expect(labels('')[0]).toBe('Movement & transport');
    expect(labels('swaard')).toEqual([]);
  });

  it('writes a class by its name in the index and a category by its label', () => {
    const [arriving, movement] = findEvents('aankomst');

    expect(arriving).toMatchObject({ field: 'event', id: 'Arriving', value: 'Arriving', also: 'Aankomst', hasNarrower: false });
    expect(arriving.paths).toEqual([[{ id: 'category:movement', label: 'Movement & transport' }]]);
    expect(movement).toMatchObject({ id: 'category:movement', value: 'Movement & transport', also: 'Verplaatsing en vervoer', hasNarrower: true });
  });

  it('writes a class with a sign in its name by its label', () => {
    expect(findEvents('improved')[0]).toMatchObject({ id: 'HavingInternalState+', value: 'Improved state' });
  });
});

describe(getEventHierarchy.name, () => {
  it('has the event classes of a category below it', () => {
    const hierarchy = getEventHierarchy('category:movement')!;

    expect(hierarchy.of.label).toBe('Movement & transport');
    expect(hierarchy.broader).toEqual([]);
    expect(hierarchy.narrower.map(({ label }) => label))
      .toEqual(['Translocation', 'Leaving', 'Arriving', 'Voyage', 'Transportation', 'Being at a place']);
  });

  it('lists the dynamic events of a category first, and then the static events', () => {
    const kindsOf = (category: string) => getEventHierarchy(category)!.narrower.map(({ label, isState }) => [label, isState]);

    expect(kindsOf('category:possession').slice(-3)).toEqual([['Production', false], ['Having in possession', true], ['Being in debt', true]]);
    expect(kindsOf('category:coercion').slice(-2)).toEqual([['Punishing', false], ['Occupation', true]]);
    expect(kindsOf('category:communication').every(([, isState]) => isState === false)).toBe(true);
    expect(kindsOf('category:movement').at(-1)).toEqual(['Being at a place', true]);
    // A category is neither
    expect(findEvents('').every(({ isState }) => isState === undefined)).toBe(true);
  });

  it('has the category of an event class above it', () => {
    const hierarchy = getEventHierarchy('Buying')!;

    expect(hierarchy.broader.map(({ label }) => label)).toEqual(['Possession, trade, finances']);
    expect(hierarchy.narrower).toEqual([]);
  });

  it('has nothing for what is no event', () => {
    expect(getEventHierarchy('category:feest')).toBeUndefined();
    expect(getEventHierarchy('Feest')).toBeUndefined();
  });
});
