import { describe, expect, it } from 'vitest';
import { getQuery } from '@knaw-huc/searchfield';
import {
  failIfNotWhole, isSearchMessage, searchTooSlowMessage, toTimeoutMessage, toTooManyMessage, wildcardTooBroadMessage,
} from './searchMessages';

const query = (source: string) => getQuery(source).query ?? undefined;

describe(toTimeoutMessage.name, () => {
  it('blames a wildcard when the query has one', () => {
    expect(toTimeoutMessage(query('*a*'))).toBe('This wildcard is too broad to search quickly; add more letters.');
    expect(toTimeoutMessage(query('(peper a*)~5'))).toBe(wildcardTooBroadMessage);
  });

  it('asks for a more specific search otherwise, also when a phrase reads like a wildcard', () => {
    expect(toTimeoutMessage(query('"type":"wildcard"'))).toBe(searchTooSlowMessage);
    expect(toTimeoutMessage(undefined)).toBe(searchTooSlowMessage);
  });
});

describe(isSearchMessage.name, () => {
  it('knows the messages for the user from other errors', () => {
    expect(isSearchMessage(new Error(wildcardTooBroadMessage))).toBe(true);
    expect(isSearchMessage(new Error('search_phase_execution_exception'))).toBe(false);
    expect(isSearchMessage(wildcardTooBroadMessage)).toBe(false);
  });

  it('knows the message for a name that too many records have, whatever the name and the numbers', () => {
    const message = toTooManyMessage('pieter', 46373, 300);

    expect(message).toBe('“pieter” is the name of 46,373 records: more than the 300 that a search looks up. Write more of it, or pick one from the suggestions.');
    expect(isSearchMessage(new Error(message))).toBe(true);
  });
});

describe(failIfNotWhole.name, () => {
  it('takes an answer of every part of the index', () => {
    expect(() => failIfNotWhole({ _shards: { failed: 0 } })).not.toThrow();
  });

  it('fails for an answer that a part of the index did not give, with the reason', () => {
    const shards = { failed: 1, failures: [{ reason: { reason: 'The length [2129534] of field [translation] exceeds the limit' } }] };

    expect(() => failIfNotWhole({ _shards: shards })).toThrow('A part of the index failed: The length [2129534] of field [translation] exceeds the limit');
    expect(() => failIfNotWhole({ _shards: { failed: 2 } })).toThrow('A part of the index failed: unknown reason');
  });
});
