import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useIsFetching, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useFilterFacetSelection } from '@knaw-huc/faceted-search-react';
import type { Feature, FeatureCollection, Point } from 'geojson';
import { isInternalUri } from '@globalise/common/uri';
import { EntityIcon, EntityPreviewCard } from '@globalise/design';
import { WorldMap } from '@globalise/map';
import { entityResourceQueryOptions, getResourcePreview } from '@globalise/object-card';
import type { ResultPoint } from './elasticsearch/resultPoints.server';
import { toLastLevel } from './hierarchy/paths';
import { togglePlace, toSelectedPlaces } from './places/globeSelection';
import resultPointsQueryOptions, { resultPointsQueryKey } from './queries/resultPointsQueryOptions';
import type { GlobaliseSearchState } from './utils/getSearchState';
import { useActiveIndex } from './utils/useActiveIndex';
import { useLatestGlobaliseSearchState } from './utils/useGlobaliseSearchState';
import Facet from './Facet';
import classes from './ResultsGlobe.module.css';

// A place on the globe: the value of the place facet that it is, its label, the address of its
// record, and its number of results, which its dot is sized by
type Place = { value: string; label: string; uri?: string; count?: number };

// What the globe of `@globalise/map` can be asked to do
type Globe = { rotateTo: (coordinates: [number, number]) => void };

// The dot of a place with one result. Small dots when there are many places, which then lie close
// together; a few places have dots that are easy to find and to click
const toSmallestDot = (places: number) => (places > 500 ? 2 : places > 50 ? 3 : 4);
const largestDot = 16;

/**
 * The radius of the dot of a place: its area says how many results it has. The place with the most
 * has the largest dot, which is as many times the area of the smallest as it has results, up to
 * the largest that fits: two persons are not a dot of 16 pixels, and 50,000 documents are.
 */
function toSizedRadius(count: number, most: number, smallest: number): number {
  const largest = Math.min(largestDot, smallest * Math.sqrt(most));
  return smallest + (largest - smallest) * Math.sqrt(count / most);
}

type ResultsGlobeProps = {
  // The heading of the filter: "Settlement map" or "Place map"
  label: string;
  // The key in the url of the place facet of the tab, which a click on a dot sets
  stateKey: string;
};

/**
 * The places of the results of the open tab on a globe (the design of glob-portal-infomodel#158):
 * every place with coordinates is a dot, as large as its number of results, counted as the place
 * filter counts its rows: for the query and the other filters; on the Documents tab
 * a dot is a settlement. It is the place filter as a map: a click on a dot adds its place to the
 * filter, as a tick does, and a click on a dot that is selected (white, with a ring) takes it out
 * again; its chip above the results does the same. The pointer on a dot shows
 * the small card of the place, which leads to its full card. Drag to turn the globe, scroll to zoom.
 */
export default function ResultsGlobe({ label, ...props }: ResultsGlobeProps) {
  const activeIndex = useActiveIndex();
  const isFetching = useIsFetching({ queryKey: resultPointsQueryKey(activeIndex) }) > 0;

  return (
    <Facet label={label} isPending={isFetching}>
      <GlobeOfSearch {...props}/>
    </Facet>
  );
}

function GlobeOfSearch(props: Omit<ResultsGlobeProps, 'label'>) {
  // While the spelling variants of a new query load, the globe of the search before stays
  const searchState = useLatestGlobaliseSearchState();
  return searchState ? <PlacesOnGlobe {...props} searchState={searchState}/> : null;
}

function PlacesOnGlobe({ stateKey, searchState }: Omit<ResultsGlobeProps, 'label'> & { searchState: GlobaliseSearchState }) {
  const activeIndex = useActiveIndex();
  const globe = useRef<Globe>(null);
  const { selected, onSelect } = useFilterFacetSelection(stateKey);
  // What is selected in the place facet, as the places that the dots are
  const selectedPlaces = useMemo(() => toSelectedPlaces(selected), [selected]);
  const isSelected = useCallback(
    ({ properties }: Feature<Point, Place>) => selectedPlaces.has(toLastLevel(properties.value)), [selectedPlaces],
  );
  // A click on a dot is a tick in the place facet: it adds the place to what is selected, and a
  // click on a selected dot takes it out again (Lodewijk, 12 December; a click was that place
  // alone before, and dropped what was ticked in the facet)
  const toggle = ({ properties }: Feature<Point, Place>) => onSelect(togglePlace(selected, properties.value));
  const { data: points } = useSuspenseQuery(resultPointsQueryOptions(activeIndex, useDeferredValue(searchState)));
  const places = useMemo(() => toFeatures(points), [points]);
  // The dots are sized by the results of their places, from the place with the most down
  const most = useMemo(() => Math.max(0, ...points.map(([, , , , , count = 0]) => count)), [points]);
  const placeRadius = useMemo(() => {
    const smallest = toSmallestDot(points.length);
    return most > 0 ? ({ properties }: Feature<Point, Place>) => toSizedRadius(properties.count ?? 0, most, smallest) : smallest;
  }, [most, points.length]);

  // Turns to where the places are: the middle of them
  useEffect(() => {
    if (points.length > 0) {
      globe.current?.rotateTo(toMiddle(points));
    }
  }, [points]);

  if (points.length === 0) {
    return <p className={classes.note} data-test="globe-empty">No places on the map for these results.</p>;
  }

  return (
    <div data-test="results-globe" data-places={points.length} data-selected={selectedPlaces.size}>
      <WorldMap ref={globe} className={classes.globe} places={places} placeRadius={placeRadius}
        // The globe is for a pointer; the filter with the same places is a list for the keyboard
        label={`Globe with the ${points.length === 1 ? 'place' : `${points.length.toLocaleString('en-US')} places`} of these results${selectedPlaces.size > 0 ? `, ${selectedPlaces.size} selected` : ''}. The filter next to it lists them.`}
        // A card of its own for every place: each waits its own moment before it reads its record
        renderPopoverPlace={({ properties }) => <PlaceCard key={properties.value} uri={properties.uri} label={properties.label}/>}
        isPlaceSelected={isSelected} onClickPlace={toggle}/>
    </div>
  );
}

// How long the pointer is on a dot before the record of its place is read: the pointer passes
// many dots on its way
const readAfter = 150;

/**
 * The small card of a place under the pointer, as a place that is tagged in the viewer has it:
 * its name at once, and what its record says once that is read, with the link to its full card.
 * The card stays while the pointer goes onto it (`WorldMap`). A place outside the gazetteer has
 * no record, and is its name. A click on the dot itself is the filter.
 */
function PlaceCard({ uri, label }: { uri?: string; label: string }) {
  const [hasStayed, setHasStayed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setHasStayed(true), readAfter);
    return () => clearTimeout(timer);
  }, []);
  const hasRecord = uri !== undefined && isInternalUri(uri);
  const { data: record } = useQuery({ ...entityResourceQueryOptions(uri ?? ''), enabled: hasRecord && hasStayed });
  const card = record && uri
    ? getResourcePreview(record, uri)
    : { type: 'place' as const, title: label, icon: <EntityIcon type="place"/> };

  return <div data-test="place-card"><EntityPreviewCard data={card}/></div>;
}

function toFeatures(points: readonly ResultPoint[]): FeatureCollection<Point, Place> {
  return {
    type: 'FeatureCollection',
    features: points.map(([value, label, longitude, latitude, uri, count]): Feature<Point, Place> => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: { value, label, uri, count },
    })),
  };
}

// The middle of the points on the globe: the mean of their directions, which also holds across
// the date line, where the mean of the longitudes itself is on the other side of the world
function toMiddle(points: readonly ResultPoint[]): [longitude: number, latitude: number] {
  const toRadians = Math.PI / 180;
  const sum = points.reduce(([x, y, z], [, , longitude, latitude]) => [
    x + Math.cos(latitude * toRadians) * Math.cos(longitude * toRadians),
    y + Math.cos(latitude * toRadians) * Math.sin(longitude * toRadians),
    z + Math.sin(latitude * toRadians),
  ], [0, 0, 0]);
  return [Math.atan2(sum[1], sum[0]) / toRadians, Math.atan2(sum[2], Math.hypot(sum[0], sum[1])) / toRadians];
}
