import { describe, expect, it } from 'vitest';
import { idBase, thesaurusBase } from '@globalise/common/uri';
import { getQuery } from '@knaw-huc/searchfield';
import { fieldRegistry } from './fieldRegistry';
import { isValueOfField, toNameSearch, toPillChoices, toSeparateTerm } from './pillChoices';

const swaardecroon = { type: 'person', id: 'person:Person_26454', label: 'Hendrick Swaardecroon' };

describe(toPillChoices.name, () => {
  it('names a pill by the label of its field', () => {
    expect(toPillChoices(swaardecroon).typeLabel).toBe('Person');
    expect(toPillChoices({ type: 'profession', id: 'thesaurus:abc', label: 'koopman' }).typeLabel).toBe('Occupation');
  });

  it('knows a field by another name of it, regardless of case', () => {
    expect(toPillChoices({ type: 'Occupation', id: 'thesaurus:abc', label: 'koopman' }).any?.text).toBe('profession:koopman');
  });

  it('gives the address of the record of a pill, from either form of its id', () => {
    const uri = `${idBase}/person:Person_26454`;

    expect(toPillChoices(swaardecroon).recordUri).toBe(uri);
    expect(toPillChoices({ ...swaardecroon, id: 'https://id.globalise.nl/hdl:20.500.14722/person:Person_26454' }).recordUri).toBe(uri);
  });

  it('gives the address of the concept of a concept pill, whatever its field', () => {
    for (const type of ['concept', 'profession', 'status', 'identity', 'doctype']) {
      expect(toPillChoices({ type, id: 'thesaurus:abc', label: 'koopman' }).recordUri).toBe(`${thesaurusBase}abc`);
    }
  });

  it('gives the address of a concept that a filter wrote, by its id without `thesaurus:`', () => {
    expect(toPillChoices({ type: 'doctype', id: 'abc', label: 'letter' }).recordUri).toBe(`${thesaurusBase}abc`);
  });

  it('has no record for a pill of records with an id that is no address', () => {
    expect(toPillChoices({ ...swaardecroon, id: 'Person_26454' }).recordUri).toBeUndefined();
  });

  it('has no record for a part of the archive', () => {
    const choices = toPillChoices({ type: 'archive', id: '1.04.02/1/1.1', label: 'Kamer Zeeland' });

    expect(choices.recordUri).toBeUndefined();
    expect(choices.any?.text).toBe('archive:"Kamer Zeeland"');
  });

  it('offers the pill itself, and everything with its label in the name', () => {
    const { specific, any } = toPillChoices(swaardecroon);

    expect(specific).toMatchObject({ label: 'This person', text: '@{person|person%3APerson_26454|Hendrick%20Swaardecroon}' });
    expect(any).toMatchObject({
      label: 'Any person whose name contains “Hendrick Swaardecroon”',
      text: 'person:"Hendrick Swaardecroon"',
    });
  });

  it('says what each way finds', () => {
    // The pill is a search by identity, the field with its label a search by name
    expect(toPillChoices(swaardecroon).specific.explanation)
      .toBe('Only this record. In the documents: the mentions that are linked to it, in any spelling, as its object card lists them.');
    expect(toPillChoices(swaardecroon).any?.explanation)
      .toBe('By name. In the documents: these words inside a tagged person, linked to a record or not.');

    const status = toPillChoices({ type: 'status', id: 'thesaurus:abc', label: 'weduwe' });
    expect(status.specific.explanation).toBe('This concept and every concept below it. In the documents: the mentions that are linked to them.');
    expect(status.any?.explanation).toBe('By name. In the documents: these words inside a tagged status, and every status with this label.');

    expect(toPillChoices({ type: 'polity', id: 'polity:Polity_96', label: 'Tidore' }).any?.explanation)
      .toBe('Every polity with this name. In the documents: the mentions that are linked to one of them.');
    // What a pill finds is said as the documents search it: not every record has a list of mentions
    expect(toPillChoices({ type: 'polity', id: 'polity:Polity_96', label: 'Tidore' }).specific.explanation)
      .toBe('Only this record. In the documents: the mentions that are linked to it.');
    expect(toPillChoices({ type: 'origin', id: 'place:GLOB2_1795', label: 'Java' }).specific.explanation)
      .toBe('Only this record. In the documents: the words derived from its name that are linked to it.');
    expect(toPillChoices({ type: 'place', id: 'place:GLOB2_894', label: 'Batavia' }).specific.explanation)
      .toBe('Only this record. In the documents: the mentions that are linked to it, in any spelling, as its object card lists them. On the other tabs: with the places within it.');
    expect(toPillChoices({ type: 'doctype', id: 'thesaurus:abc', label: 'letter' }).specific.explanation)
      .toBe('This type and every type below it: the documents of such a type.');
    expect(toPillChoices({ type: 'concept', id: 'thesaurus:abc', label: 'weduwe' }).any?.explanation)
      .toBe('Every concept with this label, and every concept below it.');
  });

  it('writes a search by name for a word that is typed as its label says: the start of a word', () => {
    const person = fieldRegistry.find(({ name }) => name === 'person')!;

    expect(toNameSearch(person, 'swaard')).toEqual({ label: 'Any person whose name has a word starting with “swaard”', text: 'person:swaard*' });
    // None for more words, of which the last is still being typed: as a phrase of whole words
    // they find nothing (`person:"hendrick swaa"`). And none for a word with a sign in it
    expect(toNameSearch(person, 'hendrick swaa')).toBeUndefined();
    expect(toNameSearch(person, "d'almeida")).toBeUndefined();
  });

  it('does not say of an organisation that the search finds what its object card lists: the index links few of its mentions', () => {
    expect(toPillChoices({ type: 'organisation', id: 'organization:ORG_1', label: 'VOC' }).specific.explanation)
      .toBe('Only this record. In the documents: the few mentions that the index links to it; its object card lists more. For its name, use the other way.');
  });

  it('writes a label of one word without quotes', () => {
    expect(toPillChoices({ type: 'place', id: 'place:GLOB2_894', label: 'Batavia' }).any?.text).toBe('place:Batavia');
  });

  it('only offers the pill itself for a field that the search does not know, or that takes no name', () => {
    for (const type of ['region', 'placeId', 'year', 'translation']) {
      const choices = toPillChoices({ type, id: 'GLOB2_894', label: 'Batavia' });

      expect(choices.any).toBeUndefined();
      expect(choices.recordUri).toBeUndefined();
      expect(choices.specific.text).toBe(`@{${type}|GLOB2_894|Batavia}`);
    }
    expect(toPillChoices({ type: 'region', id: 'x', label: 'y' }).typeLabel).toBe('region');
    expect(toPillChoices({ type: 'placeId', id: 'x', label: 'y' }).typeLabel).toBe('Place id');
  });

  // The card writes these in the bar: both have to be a query without problems
  it('offers texts that the query language reads without a problem, for every field', () => {
    const labels = ['Batavia', 'Hendrick Swaardecroon', 'Jan "de Oude" (1650)', 'tot slaaf gemaakt: man'];
    for (const field of fieldRegistry) {
      for (const label of labels) {
        const { specific, any } = toPillChoices({ type: field.name, id: 'thesaurus:abc', label });
        for (const text of [specific.text, ...(any ? [any.text] : [])]) {
          const { query, diagnostics } = getQuery(`peper ${text} nagelen`, { fields: fieldRegistry });

          expect(diagnostics, text).toEqual([]);
          expect(query, text).toMatchObject({ type: 'and' });
        }
      }
    }
  });

  it('only offers the pill itself when the pill is the value of a field, and still knows its record', () => {
    const choices = toPillChoices(swaardecroon, { isValue: true });

    expect(choices.any).toBeUndefined();
    expect(choices.recordUri).toBe(`${idBase}/person:Person_26454`);
    expect(choices.specific.text).toBe('@{person|person%3APerson_26454|Hendrick%20Swaardecroon}');
  });
});

describe(toSeparateTerm.name, () => {
  const pill = '@{place|place%3AGLOB2_894|Batavia}';
  const read = (query: string) => getQuery(query, { fields: fieldRegistry });

  it('leaves a text between spaces, at the ends and between brackets as it is', () => {
    expect(toSeparateTerm('place:Batavia', 'peper ', ' nagelen')).toBe('place:Batavia');
    expect(toSeparateTerm('place:Batavia', '', '')).toBe('place:Batavia');
    expect(toSeparateTerm('place:Batavia', '(', ')~5')).toBe('place:Batavia');
    expect(toSeparateTerm('place:Batavia', 'peper OR ', '^2')).toBe('place:Batavia');
  });

  it('puts a space between the text and a word, a phrase or another pill that the pill touched', () => {
    expect(toSeparateTerm('place:Batavia', 'peper', '')).toBe(' place:Batavia');
    expect(toSeparateTerm('place:Batavia', '', 'nagelen')).toBe('place:Batavia ');
    expect(toSeparateTerm('place:Batavia', '"prins eugenius"', pill)).toBe(' place:Batavia ');
    expect(toSeparateTerm('place:Batavia', '(a b)', '(c d)')).toBe(' place:Batavia ');
  });

  // What the card writes is read as the pill was: a term of its own, of the same field
  it('gives a query that reads as the query with the pill did', () => {
    // The query tree without what is below a field or a pill, and a pill as its field
    const shape = (query: unknown) => JSON.stringify(query, (key, value: unknown) => {
      if (['span', 'raw', 'id', 'label', 'entityType', 'clause'].includes(key)) {return undefined;}
      return value === 'entity' ? 'field' : value;
    });
    for (const [before, after] of [['peper', ''], ['', 'nagelen'], ['peper', 'nagelen'], ['(peper ', ')~5'], ['peper NOT ', ''], ['', '^2']]) {
      const withPill = read(`${before}${pill}${after}`);
      const withText = read(`${before}${toSeparateTerm('place:Batavia', before, after)}${after}`);

      expect(withText.diagnostics, `${before}|${after}`).toEqual([]);
      expect(shape(withText.query), `${before}|${after}`).toBe(shape(withPill.query));
    }
  });
});

describe(isValueOfField.name, () => {
  it('knows a pill right after the colon of a field', () => {
    expect(isValueOfField('peper title:')).toBe(true);
    expect(isValueOfField('peper ')).toBe(false);
    expect(isValueOfField('')).toBe(false);
  });
});
