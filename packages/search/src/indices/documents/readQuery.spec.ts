import { describe, expect, it } from 'vitest';
import { getQuery } from '@knaw-huc/searchfield';
import { fieldRegistry } from '../../fields/fieldRegistry';
import readQuery from './readQuery';

const read = (source: string) => readQuery(getQuery(source, { fields: fieldRegistry }).query ?? undefined);

describe(readQuery.name, () => {
  // Every query of the table of task 2 (TASKS.md), as in fields/queryLanguage.spec.ts
  it.each([
    ['peper', 'Documents with “peper”'],
    ['"prins eugenius"', 'Documents with the exact phrase “prins eugenius”'],
    ['peper nagelen', 'Documents with “peper” and “nagelen”'],
    ['peper OR nagelen', 'Documents with “peper” or “nagelen”'],
    ['peper NOT nagelen', 'Documents with “peper”, but not “nagelen”'],
    ['(peper OR nagelen) AND Banda', 'Documents with (“peper” or “nagelen”) and “Banda”'],
    ['slav*', 'Documents with words starting with “slav”'],
    ['*javaans*', 'Documents with words containing “javaans”'],
    ['j?cob', 'Documents with words matching “j?cob”'],
    ['timmerman~1', 'Documents with words like “timmerman” (at most 1 letter different)'],
    ['"slaven Batavia"~5', 'Documents with the words “slaven Batavia” within 5 words of each other'],
    ['person:adriaan', 'Documents with “adriaan” (as a person)'],
    ['person:"Hendrick Swaardecroon"', 'Documents with “Hendrick Swaardecroon” (as a person)'],
    ['title:missive', 'Documents with “missive” in the title'],
    ['ship:*', 'Documents with any ship'],
    ['event:Arriving', 'Documents with the event “Arriving”'],
    ['event:"Movement & transport"', 'Documents with an event of the category “Movement & transport”'],
    ['@{person|person:Person_100901|Hendrick%20Swaardecroon}', 'Documents with the person “Hendrick Swaardecroon” (linked mentions)'],
    ['year:1680', 'Documents from 1680'],
    ['year:1680-1690', 'Documents from 1680–1690'],
    ['(place:Batavia event:Arriving)~5', 'Documents with “Batavia” (as a place) within 5 words of the event “Arriving”'],
    [
      '(slaa* OR slav* place:*javaans*)~5',
      'Documents with (words starting with “slaa” or words starting with “slav”) within 5 words of a place containing “javaans”',
    ],
    ['batavia NOT IN place:*', 'Documents with “batavia” (not as a place)'],
    ['batavia NOT IN place', 'Documents with “batavia” (not as a place)'],
    ['occupation:koopman', 'Documents with the occupation “koopman” (as a word or a concept, with narrower concepts)'],
    ['ethnicity:Chinees', 'Documents with the ethno-religious appellation “Chinees” (as a word or a concept, with narrower concepts)'],
    [
      'translation:((pepper cloves)~5) place:Batavia',
      'Documents with “pepper” within 5 words of “cloves” in the English translation, and “Batavia” (as a place)',
    ],
    ['translation:*', 'Documents with an English translation'],
  ])('reads %s', (source, sentence) => {
    expect(read(source)).toBe(sentence);
  });

  it('says how many spelling variants are searched with a plain word, and with no other word', () => {
    const counts: Record<string, number> = { peper: 30, nagelen: 1, batavia: 11 };
    const withVariants = (source: string) =>
      readQuery(getQuery(source, { fields: fieldRegistry }).query ?? undefined, { countVariants: (word) => counts[word.toLowerCase()] ?? 0 });

    expect(withVariants('peper nagelen kaneel'))
      .toBe('Documents with “peper” (+30 variants), “nagelen” (+1 variant) and “kaneel”');
    expect(withVariants('(Peper banda)~5 NOT nagelen'))
      .toBe('Documents with “Peper” (+30 variants) within 5 words of “banda”, but not “nagelen” (+1 variant)');
    // As the search: no variants in quotes, in a field, with a wildcard or on either side of NOT IN
    expect(withVariants('"peper" place:batavia title:peper peper* batavia NOT IN place')).toBe(
      'Documents with the exact word “peper”, “batavia” (as a place), “peper” in the title, words starting with “peper”, and “batavia” (not as a place)',
    );
  });

  it('reads the example of the task', () => {
    expect(read('(place:Batavia event:Arriving)~5 year:1680-1690'))
      .toBe('Documents with “Batavia” (as a place) within 5 words of the event “Arriving”, from 1680–1690');
  });

  it('reads the other worked examples of #122', () => {
    expect(read('doctype:letter settlement:Ternate slav*'))
      .toBe('Documents with the document type “letter” (with narrower ones), the settlement “Ternate” and words starting with “slav”');
    expect(read('profession:"Military occupations"'))
      .toBe('Documents with the occupation “Military occupations” (as a word or a concept, with narrower concepts)');
    expect(read('concept:binna')).toBe('Documents with a concept named “binna” (linked mentions, with narrower concepts)');
  });

  // `country:` and `scheme:` were fields of the records alone until 12 December 2026
  it('reads a name that is no field any more as the words that it is searched as', () => {
    expect(read('country:Indonesia')).toBe('Documents with “country:Indonesia”');
    expect(read('batavia scheme:occupations')).toBe('Documents with “batavia” and “scheme:occupations”');
  });

  it('has no sentence for no query', () => {
    expect(readQuery(undefined)).toBe('');
    expect(read('')).toBe('');
    expect(read(' - ')).toBe('');
  });

  describe('what is not wanted', () => {
    it('says “without” when nothing else is asked for', () => {
      expect(read('NOT nagelen')).toBe('Documents without “nagelen”');
      expect(read('NOT (peper OR nagelen)')).toBe('Documents without (“peper” or “nagelen”)');
    });

    it('lists what is not wanted after what is', () => {
      expect(read('peper NOT nagelen NOT foelie Banda')).toBe('Documents with “peper” and “Banda”, but not “nagelen” or “foelie”');
      expect(read('peper NOT (nagelen foelie)')).toBe('Documents with “peper”, but not (“nagelen” and “foelie”)');
      expect(read('peper NOT (nagelen NOT foelie)')).toBe('Documents with “peper”, but not (“nagelen”, but not “foelie”)');
    });

    it('reads brackets inside brackets of the same kind as one list', () => {
      expect(read('(peper nagelen) Banda')).toBe('Documents with “peper”, “nagelen” and “Banda”');
      expect(read('(peper NOT nagelen) Banda')).toBe('Documents with “peper” and “Banda”, but not “nagelen”');
      expect(read('peper OR (nagelen OR foelie)')).toBe('Documents with “peper”, “nagelen” or “foelie”');
    });

    it('says “not” inside brackets and after “or”', () => {
      expect(read('(peper NOT nagelen) OR Banda')).toBe('Documents with (“peper”, but not “nagelen”) or “Banda”');
      expect(read('peper OR NOT nagelen')).toBe('Documents with “peper” or not “nagelen”');
    });
  });

  describe('years', () => {
    it('ends the sentence with the years, after a comma', () => {
      expect(read('year:1680 peper')).toBe('Documents with “peper”, from 1680');
      expect(read('peper NOT nagelen year:1680-1690')).toBe('Documents with “peper”, but not “nagelen”, from 1680–1690');
    });

    it('reads a year as a date where it is one of more possibilities, or not wanted', () => {
      expect(read('peper OR year:1680')).toBe('Documents with “peper” or a date in 1680');
      expect(read('peper NOT year:1680-1690')).toBe('Documents with “peper”, but not a date in 1680–1690');
    });
  });

  describe('words', () => {
    it('says that a word in quotes is searched as written', () => {
      expect(read('"peper"')).toBe('Documents with the exact word “peper”');
    });

    it('reads a wildcard by where it is in the word', () => {
      expect(read('*burg')).toBe('Documents with words ending with “burg”');
      expect(read('ba*ia')).toBe('Documents with words matching “ba*ia”');
    });

    it('reads a word with a ~ without a number, and a regular expression', () => {
      expect(read('timmerman~')).toBe('Documents with words like “timmerman”');
      expect(read('timmerman~2')).toBe('Documents with words like “timmerman” (at most 2 letters different)');
      expect(read('/pe+per/')).toBe('Documents with words matching the pattern “pe+per”');
    });

    it('leaves out what is only punctuation', () => {
      expect(read('peper - nagelen')).toBe('Documents with “peper” and “nagelen”');
    });
  });

  describe('near each other', () => {
    it('reads more than two terms as near each other', () => {
      expect(read('(peper nagelen foelie)~10')).toBe('Documents with “peper”, “nagelen” and “foelie” within 10 words of each other');
      expect(read('(peper nagelen)~1')).toBe('Documents with “peper” within 1 word of “nagelen”');
    });

    it('keeps what follows apart with a comma', () => {
      expect(read('(peper nagelen)~5 Banda')).toBe('Documents with “peper” within 5 words of “nagelen”, and “Banda”');
      expect(read('Banda (peper nagelen)~5 OR foelie'))
        .toBe('Documents with “Banda” and (“peper” within 5 words of “nagelen”, or “foelie”)');
    });

    it('reads the earlier near( … )', () => {
      expect(read('near(paard, zadel, 5)')).toBe('Documents with “paard” within 5 words of “zadel”');
    });
  });

  describe('fields', () => {
    it('reads the words inside an annotation as that kind of thing', () => {
      expect(read('ship:hollandia')).toBe('Documents with “hollandia” (as a ship)');
      expect(read('origin:javaan')).toBe('Documents with “javaan” (as an associated place)');
      expect(read('person:adria*')).toBe('Documents with a person starting with “adria”');
      expect(read('person:adriaen~1')).toBe('Documents with a person like “adriaen” (at most 1 letter different)');
    });

    it('reads a picked record as a search by identity: the mentions that are linked to it', () => {
      expect(read('@{place|https://id.globalise.nl/hdl:20.500.14722/place:GLOB2_894|Batavia}'))
        .toBe('Documents with the place “Batavia” (linked mentions)');
      // Of the words that are derived from the name of a place, only those
      expect(read('@{origin|place:GLOB2_1795|Java}')).toBe('Documents with the associated place “Java” (linked derived words)');
      expect(read('@{polity|polity:Polity_10|Siam}')).toBe('Documents with the polity “Siam” (linked mentions)');
      expect(read('(@{person|person:Person_1|Jan%20Coen} batavia)~5'))
        .toBe('Documents with the person “Jan Coen” (linked mentions) within 5 words of “batavia”');
    });

    it('reads a name that is written as a search by name, and never as a record', () => {
      expect(read('person:"Jan Coen"')).toBe('Documents with “Jan Coen” (as a person)');
      expect(read('place:batavia')).toBe('Documents with “batavia” (as a place)');
    });

    it('reads a picked concept with what is searched with it: the concepts below it', () => {
      expect(read('@{profession|d1e8f0a2|koopman}')).toBe('Documents with the occupation “koopman” (linked mentions, with narrower concepts)');
      expect(read('@{commodity|thesaurus:c1|peper}')).toBe('Documents with the commodity “peper” (linked mentions, with narrower concepts)');
      expect(read('@{concept|thesaurus:c1|peper}')).toBe('Documents with the concept “peper” (linked mentions, with narrower concepts)');
    });

    it('reads a concept that is written by the two ways it is searched, and a wildcard as the words alone', () => {
      expect(read('commodity:peper')).toBe('Documents with the commodity “peper” (as a word or a concept, with narrower concepts)');
      expect(read('profession:*coopm*')).toBe('Documents with an occupation containing “coopm”');
      // All of the thesaurus has no class of mentions: the concepts with the label
      expect(read('concept:koopman')).toBe('Documents with a concept named “koopman” (linked mentions, with narrower concepts)');
      expect(read('concept:koop*')).toBe('Documents with a concept starting with “koop” (linked mentions, with narrower concepts)');
    });

    it('reads a polity that is written as every polity with that name', () => {
      // By its names, among which the index has those of its dynasties and rulers
      expect(read('polity:Siam')).toBe('Documents with a polity with “Siam” among its names or rulers (linked mentions)');
      expect(read('polity:Mat*')).toBe('Documents with a polity starting with “Mat” (linked mentions)');
    });

    it('reads a picked suggestion of a type that is no field as its label', () => {
      expect(read('@{voyage|v1|retour}')).toBe('Documents with “retour”');
    });

    it('gives the field to each part of a value in brackets', () => {
      expect(read('event:(Buying OR Selling) peper')).toBe('Documents with (the event “Buying” or the event “Selling”) and “peper”');
      expect(read('event:(Buying Selling)')).toBe('Documents with the event “Buying” and the event “Selling”');
      expect(read('settlement:(Ternate OR Ambon)')).toBe('Documents with the settlement “Ternate” or the settlement “Ambon”');
      expect(read('doctype:(letter NOT missive)'))
        .toBe('Documents with the document type “letter” (with narrower ones), but not the document type “missive” (with narrower ones)');
    });

    it('reads words of a mention that all have to be found as a mention each, and alternatives together', () => {
      // The text has no ends of a mention: both words are tagged, wherever they are
      expect(read('person:(jan pietersz)')).toBe('Documents with “jan” (as a person) and “pietersz” (as a person)');
      // A part without a letter is not searched, and not read
      expect(read('person:(jan -)')).toBe('Documents with “jan” (as a person)');
      // Near something else each of them is near it
      expect(read('(person:(jan pietersz) batavia)~10'))
        .toBe('Documents with “jan” (as a person), “pietersz” (as a person) and “batavia” within 10 words of each other');
      expect(read('place:(batavia OR jacatra)')).toBe('Documents with (“batavia” or “jacatra”) (as a place)');
    });

    it('reads a pill of a field whose values are no pills as the field with its label', () => {
      expect(read('@{event|Arriving|Arriving}')).toBe('Documents with the event “Arriving”');
      expect(read('@{title|x|Generale%20missive}')).toBe('Documents with “Generale missive” in the title');
      expect(read('@{year|1700|1700}')).toBe('');
    });

    it('reads any of the values where the search takes any of them, whatever is between them', () => {
      expect(read('polity:(Siam Mataram)'))
        .toBe('Documents with a polity with “Siam” among its names or rulers (linked mentions) or a polity with “Mataram” among its names or rulers (linked mentions)');
      expect(read('type:(person place)')).toBe('Documents with the annotation type “person” or the annotation type “place”');
      // In the text an event is one place, so two events are either of them
      expect(read('(event:(Buying Selling) peper)~5')).toBe('Documents with (the event “Buying” or the event “Selling”) within 5 words of “peper”');
      expect(read('batavia NOT IN event:(Buying Selling)'))
        .toBe('Documents with “batavia” (not as part of (the event “Buying” or the event “Selling”))');
    });

    it('reads an event class by its label, however it is written: by its name, or by its label in English or Dutch', () => {
      expect(read('event:betaling')).toBe('Documents with the event “Financial transaction”');
      expect(read('event:BeingAtAPlace')).toBe('Documents with the event “Being at a place”');
      expect(read('event:"Improved state"')).toBe('Documents with the event “Improved state”');
      expect(read('event:*')).toBe('Documents with any event');
    });

    it('reads the fields of the documents', () => {
      expect(read('doctype:letter')).toBe('Documents with the document type “letter” (with narrower ones)');
      expect(read('inventory:1053')).toBe('Documents with the inventory “1053”');
      expect(read('archive:"kamer zeeland"')).toBe('Documents with “kamer zeeland” in the archive');
      expect(read('archive:(kamer zeeland) peper')).toBe('Documents with “kamer” in the archive, “zeeland” in the archive, and “peper”');
      // A wildcard is for the whole description, not for a word in it
      expect(read('archive:kamer*')).toBe('Documents with an archive starting with “kamer”');
      expect(read('inventory:105*')).toBe('Documents with an inventory starting with “105”');
      expect(read('title:"generale missive"')).toBe('Documents with the exact phrase “generale missive” in the title');
      expect(read('title:(missive OR brief) peper')).toBe('Documents with (“missive” or “brief”) in the title, and “peper”');
      expect(read('peper title:missive')).toBe('Documents with “peper”, and “missive” in the title');
    });

    it('reads “any” of a field', () => {
      expect(read('doctype:*')).toBe('Documents with any document type');
      expect(read('origin:*')).toBe('Documents with any associated place');
      expect(read('translation:* place:Batavia')).toBe('Documents with an English translation and “Batavia” (as a place)');
    });

    it('reads “any” of what the texts say of persons as that kind of mention', () => {
      expect(read('profession:*')).toBe('Documents with any occupation');
      expect(read('identity:*')).toBe('Documents with any ethno-religious appellation');
      expect(read('commodity:*')).toBe('Documents with any commodity');
      expect(read('batavia NOT IN profession:*')).toBe('Documents with “batavia” (not as an occupation)');
    });

    it('reads a search in the translation', () => {
      expect(read('translation:(pepper cloves)')).toBe('Documents with (“pepper” and “cloves”) in the English translation');
      expect(read('translation:pepper')).toBe('Documents with “pepper” in the English translation');
    });
  });

  describe('not as part of', () => {
    it('reads a value after NOT IN as what the word is not part of', () => {
      expect(read('batavia NOT IN ship:batavia')).toBe('Documents with “batavia” (not as part of “batavia” (as a ship))');
      expect(read('batavia NOT IN event:*')).toBe('Documents with “batavia” (not as an event)');
    });

    it('reads the earlier containing( … ) and notcontaining( … )', () => {
      expect(read('containing(type:person, adriaan)')).toBe('Documents with “adriaan” (as part of the annotation type “person”)');
      expect(read('notcontaining(type:place, batavia)')).toBe('Documents with “batavia” (not as part of the annotation type “place”)');
      expect(read('containing(title, missive)')).toBe('Documents with “missive” in the title');
      expect(read('notcontaining(title, missive)')).toBe('Documents without “missive” in the title');
      expect(read('containing(settlement, Ternate)')).toBe('Documents with the settlement “Ternate”');
    });
  });

  describe('a query that is not read', () => {
    it('has no sentence for quotes or brackets without a word between them', () => {
      expect(read('peper ""')).toBe('');
      expect(read('polity:""')).toBe('');
      expect(read('(- -)~5')).toBe('');
      expect(read('(Payment (. . .)~5)~5')).toBe('');
      expect(read('(- -) OR peper')).toBe('');
    });

    it('reads what is left of ( … )~N without its punctuation', () => {
      expect(read('(peper -)~5')).toBe('Documents with “peper”');
    });

    it('has no sentence for the earlier containing( … ) with a field that is no text of the document', () => {
      expect(read('containing(person, adriaan)')).toBe('');
      expect(read('notcontaining(event, Payment)')).toBe('');
      expect(read('containing(foo, missive)')).toBe('');
    });

    it('has no sentence for a pill as the value of a title, which the bar reports; a pill of the title itself is read as the title', () => {
      expect(read('title:@{place|p1|Jakarta}')).toBe('');
      expect(read('@{title|t1|Generale%20missive}')).toBe('Documents with “Generale missive” in the title');
    });
  });

  it('reads every field of the registry that the documents search, so a new field needs no change here', () => {
    for (const { name, kind } of fieldRegistry.filter(({ search }) => search.documents)) {
      const value = kind === 'year' ? '1700' : 'iets';
      expect(read(`${name}:${value}`), name).toMatch(/^Documents (with|from) /);
      expect(read(`${name}:*`), name).toMatch(/^Documents with (any|an) /);
      if (kind !== 'year') {
        expect(read(`${name}:(iets anders)`), name).toMatch(/^Documents with /);
      }
    }
  });
});
