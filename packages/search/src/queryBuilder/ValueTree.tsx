import { useState } from 'react';
import { Button, Group } from 'react-aria-components';
import { cn, ExpandCollapseIcon, Tooltip } from '@globalise/design';
import { useQuery } from '@tanstack/react-query';
import type { QueryEdit } from '@knaw-huc/searchfield';
import suggestQueryOptions from '../queries/suggestQueryOptions';
import { toFieldText, toPill } from '../suggestions/pillText';
import type { FoundSuggestion } from '../suggestions/suggestionTypes';
import { toNumberText } from '../utils/pages';
import Hint from '../Hint';
import classes from './QueryBuilder.module.css';

/**
 * The values of a field as a tree to pick from, in the + menu of the search bar: the categories
 * and classes of the events, the concepts of the thesaurus. A line per level: the top, and under a
 * value that is opened the values below it. They are the suggestions of the field (suggest.server.ts),
 * so a level is fetched when it is opened, and has what a search finds something for.
 *
 * A value has its own field: the top of all concepts is the kinds of concepts that the texts are
 * tagged with (occupations, commodities), and what is picked below a kind is written with the
 * field of that kind.
 */
export default function ValueTree({ field, takesTab = false, onPick }: {
  field: string;
  // Whether its first value is the stop of the menu for Tab: the values are reached with the arrows
  takesTab?: boolean;
  // Writes a value in the bar
  onPick: (edit: QueryEdit) => void;
}) {
  // The values that are opened, from the top
  const [opened, setOpened] = useState<FoundSuggestion[]>([]);

  // Opens a value at a level, or closes it and what is under it
  const toggle = (value: FoundSuggestion, level: number) =>
    setOpened(opened[level]?.id === value.id ? opened.slice(0, level) : [...opened.slice(0, level), value]);
  const pick = ({ field: ofValue, id, label, value }: FoundSuggestion) =>
    onPick({ do: 'term', field: ofValue, text: value === undefined ? toPill(ofValue, id, label) : toFieldText(ofValue, value) });

  return [undefined, ...opened].map((parent, level) => (
    <TreeLevel key={parent?.id ?? 'top'} field={field} parent={parent} opened={opened[level]} takesTab={takesTab && level === 0}
      onPick={pick} onToggle={(value) => toggle(value, level)}/>
  ));
}

function TreeLevel({ field, parent, opened, takesTab, onPick, onToggle }: {
  field: string;
  // The value whose narrower values these are; none at the top
  parent?: FoundSuggestion;
  opened?: FoundSuggestion;
  takesTab: boolean;
  onPick: (value: FoundSuggestion) => void;
  onToggle: (value: FoundSuggestion) => void;
}) {
  const { data, isPending, isError } = useQuery(suggestQueryOptions(
    parent ? { text: '', open: { field: parent.field, id: parent.id, inTree: true } } : { text: '', field }));
  const values = parent ? data?.hierarchy?.narrower : data?.groups.flatMap(({ suggestions }) => suggestions);
  // The classes of a category of events are of two kinds: those that change a situation, and the
  // situations that they lead to
  const hasKinds = values?.some(({ isState }) => isState !== undefined) ?? false;
  const states = values?.filter(({ isState }) => isState) ?? [];
  const others = values?.filter(({ isState }) => !isState) ?? [];
  const first = others[0] ?? states[0];
  const toButton = (value: FoundSuggestion) => {
    const button = (
      <Button key={value.id} className={classes.item} excludeFromTabOrder={!takesTab || value !== first} data-test="query-builder-value"
        aria-expanded={value.hasNarrower ? value.id === opened?.id : undefined}
        onPress={() => (value.hasNarrower ? onToggle(value) : onPick(value))}>
        {value.label}
        {/* The arrow of everything on the page that opens: to the side when closed, down when open */}
        {value.hasNarrower && <ExpandCollapseIcon isExpanded={value.id === opened?.id} className={classes.opens}/>}
      </Button>
    );
    // How much a search for the value finds, in a tooltip as those of the viewer
    const counts = toCountText(value);
    return counts ? <Tooltip key={value.id} label={counts} placement="top">{button}</Tooltip> : button;
  };

  return (
    <Group className={classes.row} aria-label={parent ? `Below ${parent.label}` : 'Values to pick'} data-test="query-builder-tree">
      <div className={classes.label}>{parent ? <Hint label={parent.label}>{parent.label}</Hint> : 'Pick one'}</div>
      <div className={classes.items}>
        {isPending && <span className={classes.note} role="status">Loading…</span>}
        {isError && <span className={classes.note} role="status">These could not be loaded. Type a value in the search bar instead.</span>}
        {values?.length === 0 && <span className={classes.note}>Nothing below this.</span>}
        {parent && values && values.length > 0 && canBePicked(parent) && (
          <Button className={classes.item} excludeFromTabOrder data-test="query-builder-all" onPress={() => onPick(parent)}>All of “{parent.label}”</Button>
        )}
        {hasKinds && <Hint className={classes.kind} label={kinds.dynamic}>dynamic</Hint>}
        {others.map(toButton)}
        {states.length > 0 && <Hint className={cn(classes.kind, classes.divided)} label={kinds.static}>static</Hint>}
        {states.map(toButton)}
      </div>
    </Group>
  );
}

// A value with more below it than one search can name has no number (conceptSuggestions.server.ts):
// it is opened, and what is below it is picked
const canBePicked = ({ value, documents, persons }: FoundSuggestion) => value !== undefined || documents !== undefined || persons !== undefined;

// The two kinds of events of the event ontology (the content page `event-ontology`)
const kinds = {
  dynamic: 'Dynamic events change a situation: an arrival, a purchase.',
  static: 'Static events are situations that hold for some time, and that dynamic events lead to: a presence at a place, a possession.',
};

// How much a search for a value finds, as the suggestions of the search bar say it
function toCountText({ documents, persons }: FoundSuggestion): string | undefined {
  const counts = [
    ...(documents ? [`${toNumberText(documents)} documents`] : []),
    ...(persons ? [`${toNumberText(persons)} persons`] : []),
  ];
  return counts.join(' · ') || undefined;
}
