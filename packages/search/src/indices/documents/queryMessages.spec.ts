import { describe, expect, it } from 'vitest';
import { getQuery } from '@knaw-huc/searchfield';
import { fieldRegistry } from '../../fields/fieldRegistry';
import { getQueryMessages } from './queryMessages';

const allMessages = (source: string) => getQueryMessages(getQuery(source, { fields: fieldRegistry }).query ?? undefined);

// The messages without their places in the query
const messages = (source: string) => {
  const { errors, notices } = allMessages(source);
  return { errors: errors.map(({ message }) => message), notices };
};

describe(getQueryMessages.name, () => {
  it('has nothing to say about a query that is searched as it reads', () => {
    expect(messages('(place:Batavia event:Arriving)~5 year:1680-1690 profession:koopman ship:*')).toEqual({ errors: [], notices: [] });
    expect(messages('')).toEqual({ errors: [], notices: [] });
  });

  it('has nothing to say about a search in the translations', () => {
    expect(messages('translation:((pepper cloves)~5) place:Batavia')).toEqual({ errors: [], notices: [] });
    expect(messages('translation:* place:Batavia')).toEqual({ errors: [], notices: [] });
  });

  it('has nothing to say about a polity: it is searched as the line under the bar reads it', () => {
    expect(messages('polity:Siam peper @{Polity|polity:Polity_10|Siam} (polity:Siam olifant)~5')).toEqual({ errors: [], notices: [] });
  });

  it('says that a picked place without a record of its own is linked nowhere, and how its name is searched', () => {
    // A place of GeoNames that the gazetteer does not have, from the Place filter of another tab
    expect(messages('@{place|http://sws.geonames.org/2673730/|Stockholm}').notices)
      .toEqual(['“Stockholm” has no record of its own, so no text is linked to it. For its name as words, write place:Stockholm.']);
    expect(messages('@{place|place:GLOB2_894|Batavia}').notices).toEqual([]);
  });

  it('says that a pill of a type that is no field is searched as text', () => {
    expect(messages('@{voyage|v1|retour}')).toEqual({ errors: [], notices: ['“voyage” is not a field; “retour” is searched as text.'] });
  });

  it('says which event is no event class or category', () => {
    expect(messages('event:(Buying OR feest)').errors).toEqual(['“feest” is not an event class or an event category.']);
    expect(messages('event:kermis').errors).toHaveLength(1);
    // A type of the index before is no class of the ontology
    expect(messages('event:Payment').errors).toHaveLength(1);
    expect(messages('event:"Bezit, handel, financiën" event:Communication event:betaling').errors).toEqual([]);
  });

  it('says which "any" can’t be searched', () => {
    expect(messages('polity:*').errors).toEqual(['“polity:*” can’t be searched. Give “polity:” a value, as in polity:Mataram.']);
    expect(messages('batavia NOT IN concept').errors).toEqual(['“concept:*” can’t be searched. Give “concept:” a value, as in concept:koopman.']);
  });

  it('says which value a field can’t take', () => {
    expect(messages('settlement:Ternate~1').errors).toEqual(['“settlement:” takes a word, a phrase or a word with a wildcard, not “Ternate~1”.']);
    expect(messages('profession:/koop.*/').errors).toHaveLength(1);
    expect(messages('settlement:(Ternate OR java*) title:missive~1 person:adriaan~1').errors).toEqual([]);
  });

  it('says that NOT has no meaning inside a pill that is one place in the text', () => {
    expect(messages('polity:(siam NOT mataram)').errors).toEqual(['NOT can’t be used inside “polity:( … )”. Put it outside the brackets, as in polity:a NOT polity:b.']);
    expect(messages('person:(jan NOT coen)').errors).toHaveLength(1);
    expect(messages('settlement:(java* NOT Ternate)').errors).toEqual([]);
  });

  it('says that the value of a field of words takes words: no field, year, NOT IN or, in a title, a pill', () => {
    expect(messages('person:(year:1680)').errors).toEqual(['“person:( … )” takes words, not “year:1680”.']);
    expect(messages('person:(title:missive)').errors).toHaveLength(1);
    expect(messages('person:(jan translation:(x))').errors).toHaveLength(1);
    expect(messages('batavia NOT IN person:(year:1680)').errors).toHaveLength(1);
    expect(messages('title:(batavia NOT IN place:*)').errors).toEqual(['“title:( … )” takes words, not “batavia NOT IN place:*”.']);
    expect(messages('title:(person:jan)').errors).toHaveLength(1);
    expect(messages('title:@{person|person:Person_1|Jan%20Coen}').errors).toHaveLength(1);
    // Words in every form, and a pill of a field of its own between the brackets of a mention
    expect(messages('person:(jan OR "pieter both" OR coen* OR adriaen~1) title:(missive OR (generale brieven)~3)').errors).toEqual([]);
    expect(messages('person:(@{person|person:Person_1|Jan%20Coen} OR coen)').errors).toEqual([]);
    // A pill of another field is no value of this one
    expect(messages('person:(jan OR @{place|place:GLOB2_894|Jakarta})').errors).toHaveLength(1);
  });

  it('says that words of a mention that all have to be found can’t be next to NOT IN: they are no one place in the text', () => {
    expect(messages('pietersz NOT IN person:(jan pietersz)').errors).toEqual([
      '“person:( … )” with more than one word can’t be next to NOT IN. Write person:"…" for words that follow each other, or OR between them.',
    ]);
    expect(messages('pietersz NOT IN person:(jan OR pieter) pietersz NOT IN person:"jan pietersz"').errors).toEqual([]);
  });

  it('says that the earlier containing( … ) takes no year or NOT among what is in the text', () => {
    expect(messages('containing(type:place, year:1680)').errors).toEqual(['“year:1680” is about a document as a whole, so it can’t be inside containing( … ).']);
    expect(messages('notcontaining(type:place, NOT batavia)').errors).toHaveLength(1);
    expect(messages('containing(type:place, batavia) containing(title, missive)').errors).toEqual([]);
  });

  it('says where in the query an error is, once per message', () => {
    const source = 'peper event:feest OR event:feest';
    const [error, ...others] = allMessages(source).errors;

    expect(source.slice(error.from, error.to)).toBe('feest');
    expect(error).toMatchObject({ from: 12, severity: 'error' });
    expect(others).toEqual([]);
  });

  it('says which type is no annotation type', () => {
    expect(messages('type:constructor').errors).toEqual(['“constructor” is not an annotation type.']);
    expect(messages('type:place').errors).toEqual([]);
  });
});
