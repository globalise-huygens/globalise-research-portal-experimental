import { toLastLevel } from '../hierarchy/paths';

/**
 * The places that are selected in the place facet of a tab, by the place itself. The facet names
 * a place by a way to it (`region|place`), or for a settlement by its name; a dot of the globe has
 * the first of the ways to its place.
 */
export function toSelectedPlaces(selected: ReadonlySet<string>): Set<string> {
  return new Set([...selected].map(toLastLevel));
}

/**
 * What is selected after a click on the dot of a place: with the place, as a tick in the facet
 * adds it, or without it when it was selected, by whatever way.
 */
export function togglePlace(selected: ReadonlySet<string>, value: string): Set<string> {
  const place = toLastLevel(value);
  const others = [...selected].filter((other) => toLastLevel(other) !== place);
  return new Set(others.length < selected.size ? others : [...selected, value]);
}
