import { describe, expect, it } from 'vitest';
import { getQuery } from '@knaw-huc/searchfield';
import { type FieldDefinition, fieldRegistry } from '../fields/fieldRegistry';
import { getQueryMessages } from '../indices/documents/queryMessages';
import { getItems, getMenu, mentionsRow } from './menu';

const itemsOf = (row: string, fields?: readonly FieldDefinition[]) => getMenu(fields).find(({ label }) => label === row)?.items ?? [];
const labelsOf = (row: string, fields?: readonly FieldDefinition[]) => itemsOf(row, fields).map(({ label }) => label);
const thing = (label: string, fields?: readonly FieldDefinition[]) => itemsOf(mentionsRow, fields).find((item) => item.label === label)!;

describe(getMenu.name, () => {
  it('has a row for the keywords, how terms combine, the mentions, the metadata of documents and the translation', () => {
    expect(getMenu().map(({ label }) => label)).toEqual(['Keywords', 'Combine', 'Mentions & records', 'Document metadata', 'Translation']);
    expect(labelsOf('Keywords')).toEqual(['"exact phrase"', '"loose phrase"~1', '* any letters', '? one letter', 'similar~1']);
    expect(labelsOf('Combine')).toEqual(['AND', 'OR', 'NOT', '( )', 'within N words', 'not as a …']);
    expect(getMenu().every(({ hint }) => hint.length > 10)).toBe(true);
  });

  it('lists the mentions per thing, as the tabs of the results are, and the fields of the documents as they are written', () => {
    expect(labelsOf(mentionsRow)).toEqual(['Person', 'Place', 'Ship', 'Organisation / polity', 'Concept', 'Event']);
    expect(labelsOf('Document metadata')).toEqual(['title:', 'year:', 'doctype:', 'archive:', 'inventory:', 'settlement:', 'language:']);
    expect(labelsOf('Translation')).toEqual(['translation:( … )']);
  });

  it('gives a thing its own field and the fields that are listed with it, as its second level', () => {
    expect(thing('Person').fields?.map(({ label }) => label))
      .toEqual(['person:', 'profession:', 'attribute:', 'identity:', 'status:', 'origin:']);
    // A field can be with more than one thing: a word after a place is of persons and of places
    expect(thing('Place').fields?.map(({ label }) => label)).toEqual(['place:', 'origin:', 'organisation:', 'polity:']);
    expect(thing('Ship').fields?.map(({ label }) => label)).toEqual(['ship:', 'shiptype:']);
    expect(thing('Organisation / polity').fields?.map(({ label }) => label)).toEqual(['organisation:', 'polity:']);
    expect(thing('Concept').fields?.map(({ label }) => label)).toEqual(['concept:', 'commodity:', 'document:']);
    expect(thing('Event').fields?.map(({ label }) => label)).toEqual(['event:']);
    // The thing writes its own field
    expect(thing('Person')).toMatchObject({ field: 'person', edit: { do: 'field', name: 'person' }, example: 'person:adriaan' });
    expect(thing('Organisation / polity')).toMatchObject({ field: 'organisation', edit: { do: 'field', name: 'organisation' } });
  });

  it('says in which ways a mention can be searched: a known record, any of the kind, a word in the mentions', () => {
    expect(thing('Person').ways).toEqual([
      { label: 'A known person', code: 'person:', edit: { do: 'field', name: 'person' } },
      { label: 'Any person', code: 'person:*', edit: { do: 'term', text: 'person:*', field: 'person' } },
      { label: 'A word in person mentions', code: 'person:*…*', edit: { do: 'field', name: 'person', wildcards: true } },
    ]);
    expect(thing('Place').fields?.[1].ways?.map(({ code }) => code)).toEqual(['origin:', 'origin:*', 'origin:*…*']);
    // An event is picked from the tree; the other way is any event
    expect(thing('Event').ways?.map(({ code }) => code)).toEqual(['event:*']);
    // A kind of concepts is picked from the tree, or is any mention of the kind, or a word in one
    expect(thing('Person').fields?.[1].ways?.map(({ code }) => code)).toEqual(['profession:*', 'profession:*…*']);
    // All of the thesaurus has no class of its own in the text, and a title is no mention
    expect(thing('Concept').ways).toBeUndefined();
    expect(itemsOf('Document metadata')[0].ways).toBeUndefined();
    // A polity is a known one: it has no class of its own in the text
    expect(thing('Place').fields?.[3].ways).toBeUndefined();
  });

  it('says which fields have their values in a hierarchy', () => {
    const withTree = [...new Set(getItems(getMenu()).filter(({ hasTree }) => hasTree).map(({ field }) => field))];

    expect(withTree).toEqual(['profession', 'attribute', 'identity', 'status', 'shiptype', 'concept', 'commodity', 'document', 'event', 'doctype']);
    // Their values are picked in the menu, so the bar does not list them too
    expect(thing('Event').edit).toEqual({ do: 'field', name: 'event', picksElsewhere: true });
  });

  it('has every field of the registry but those of the earlier query language and those of the records alone', () => {
    const inMenu = [...new Set(getItems(getMenu()).flatMap(({ field }) => field ?? []))];
    // What no text is tagged with and is nothing of a document: typed, or written by the + of
    // its filter (Lodewijk, 12 December)
    const ofRecordsAlone = ['country', 'scheme', 'collection'];

    expect(inMenu.sort()).toEqual(fieldRegistry.filter(({ earlier, name }) => !earlier && !ofRecordsAlone.includes(name)).map(({ name }) => name).sort());
    expect(inMenu).not.toContain('placeId');
  });

  it('gets a field that is added to the registry, with the thing that it is listed with', () => {
    const quantity: FieldDefinition = {
      name: 'quantity', label: 'Quantity', kind: 'property', explanation: 'A quantity of a commodity in the text.',
      example: 'quantity:lasten', listedWith: ['concept'], search: { documents: { by: 'mention', classes: ['cmty_quant'] } },
    };

    expect(thing('Concept', [...fieldRegistry, quantity]).fields?.map(({ label }) => label))
      .toEqual(['concept:', 'commodity:', 'document:', 'quantity:']);
    // A thing without a field is not listed
    expect(labelsOf(mentionsRow, [quantity])).toEqual(['Concept']);
    expect(thing('Concept', [quantity]))
      .toMatchObject({ explanation: 'A quantity of a commodity in the text.', example: 'quantity:lasten', edit: { do: 'field', name: 'quantity' } });
  });

  it('leaves out a row without fields', () => {
    const withoutTranslation = fieldRegistry.filter(({ kind }) => kind !== 'translation');

    expect(getMenu(withoutTranslation).map(({ label }) => label)).toEqual(['Keywords', 'Combine', 'Mentions & records', 'Document metadata']);
  });

  it('gives every item an explanation of one line, and an example that can be searched', () => {
    const items = getItems(getMenu());

    expect(items.length).toBeGreaterThan(25);
    for (const { label, explanation, example } of items) {
      expect(explanation, label).toMatch(/^[^\n]{10,220}$/);
      const { query, diagnostics } = getQuery(example!, { fields: fieldRegistry });
      expect([...diagnostics, ...getQueryMessages(query ?? undefined).errors], label).toEqual([]);
    }
  });

  // Lodewijk, 12 December: a mention is not only what the texts are tagged with, and the lines
  // that say so are alike
  it('says of every mention where it is searched, in the same words, and what a picked and a typed value find', () => {
    const mentions = itemsOf(mentionsRow).flatMap(({ fields }) => fields ?? []);
    const onOtherTabs = (name?: string) => Object.keys(fieldRegistry.find((field) => field.name === name)!.search).some((tab) => tab !== 'documents');

    expect(mentions.length).toBeGreaterThan(15);
    for (const { field, explanation } of mentions) {
      expect(explanation, field).toContain(onOtherTabs(field) ? ', in the texts and in the reference data' : ', in the texts only');
      // The values of an event are its classes, which are picked from their tree
      if (field !== 'event') {
        expect(explanation, field).toMatch(/\. Picked: [^.]+\. Typed: [^.]+\./);
      }
      expect(explanation, field).not.toMatch(/object card/i);
    }
    expect(getMenu().find(({ label }) => label === mentionsRow)!.hint).toContain('in the reference data');
  });

  it('writes the translation with its brackets: what is between them is searched in the translation', () => {
    const row = getMenu().find(({ label }) => label === 'Translation')!;
    const [translation] = row.items;
    // Lodewijk, 12 December: that no mention is searched in the translation is said before it is tried
    expect(row.hint).toContain('not tagged');
    expect(translation.explanation).toContain('not tagged: a person, place or event is not searched in it');

    expect(translation).toMatchObject({
      example: 'translation:(pepper cloves)',
      edit: { do: 'field', name: 'translation', brackets: true },
    });
  });
});
