import { describe, expect, it } from 'vitest';
import { togglePlace, toSelectedPlaces } from './globeSelection';

// Lodewijk, 12 December 2026: a click on the globe adds a place to the filter, as a tick does
describe(togglePlace.name, () => {
  it('adds the place of a dot to what is selected, and keeps what was ticked in the facet', () => {
    expect([...togglePlace(new Set(), 'place:java|place:batavia')]).toEqual(['place:java|place:batavia']);
    expect([...togglePlace(new Set(['place:texel']), 'place:java|place:batavia')]).toEqual(['place:texel', 'place:java|place:batavia']);
  });

  it('takes a selected place out again, by whatever way it was selected', () => {
    expect([...togglePlace(new Set(['place:texel', 'place:java|place:batavia']), 'place:java|place:batavia')]).toEqual(['place:texel']);
    // The facet has the place under another place than the dot has
    expect([...togglePlace(new Set(['place:asia|place:batavia']), 'place:java|place:batavia')]).toEqual([]);
  });

  it('takes a settlement by its name', () => {
    expect([...togglePlace(new Set(['Ternate']), 'Batavia')]).toEqual(['Ternate', 'Batavia']);
    expect([...togglePlace(new Set(['Ternate', 'Batavia']), 'Ternate')]).toEqual(['Batavia']);
  });
});

describe(toSelectedPlaces.name, () => {
  it('names the selected places by the place itself, which a dot is', () => {
    expect([...toSelectedPlaces(new Set(['place:java|place:batavia', 'place:texel', 'Ternate']))]).toEqual(['place:batavia', 'place:texel', 'Ternate']);
  });
});
