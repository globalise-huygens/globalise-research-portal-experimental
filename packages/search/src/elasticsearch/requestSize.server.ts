import type { Client } from '@elastic/elasticsearch';
import type { MsearchRequestItem } from '@elastic/elasticsearch/lib/api/types';
import { maxRequestBytes } from './requestLimit';
import { searchTooLargeMessage } from './searchMessages';

export { maxRequestBytes };

/*
 * What the search server takes in a request, and how the larger requests of the search are made to
 * fit. The pages load this file in the browser too, with the indexes that they use
 * (indices/index.ts): nothing here is of Node alone, and nothing loads the client.
 */

// What a request that is made to fit aims for: a little under what the server takes
const maxBatchBytes = 0.9 * maxRequestBytes;

/** The size of the body of a request as the client sends it: zipped */
export async function toRequestBytes(body: unknown): Promise<number> {
  const zipped = new Blob([JSON.stringify(body)]).stream().pipeThrough(new CompressionStream('gzip'));
  return (await new Response(zipped).arrayBuffer()).byteLength;
}

/**
 * The items in their order, in parts of which the request is small enough for the search server.
 * `toRequest` is the request for some of the items. A part of one item is not made smaller: its
 * request is as large as it is.
 */
export async function toRequestBatches<T>(items: readonly T[], toRequest: (items: readonly T[]) => unknown): Promise<T[][]> {
  if (items.length === 0) {
    return [];
  }
  // As many parts as the size of the whole asks for. A part can still be too large, when its
  // items are larger than the others: then it is divided again
  const parts = Math.min(Math.ceil(await toRequestBytes(toRequest(items)) / maxBatchBytes), items.length);
  if (parts === 1) {
    return [[...items]];
  }
  const perPart = Math.ceil(items.length / parts);
  const divided = await Promise.all(Array.from({ length: Math.ceil(items.length / perPart) }, (_, part) =>
    toRequestBatches(items.slice(part * perPart, (part + 1) * perPart), toRequest)));
  return divided.flat();
}

/** A search of a request with more searches (`_msearch`): where it searches, and what */
export type JoinedSearch = [header: MsearchRequestItem, body: MsearchRequestItem];

/**
 * The answers of searches that are sent together, in their order: in one request, or in as many
 * as the search server takes them in. A search that is too large by itself is not sent, and has
 * no answer: null.
 */
export async function searchTogether(elastic: Client, searches: readonly JoinedSearch[]): Promise<unknown[]> {
  const batches = await toRequestBatches(searches, (batch) => batch.flat());
  const answers: unknown[][] = await Promise.all(batches.map(async (batch) => {
    try {
      return (await elastic.msearch({ searches: batch.flat() })).responses;
    } catch (error) {
      if (error instanceof RequestTooLargeError) {
        return batch.map(() => null);
      }
      throw error;
    }
  }));
  return answers.flat();
}

/**
 * The error of a request that is not sent, because it is larger than the search server takes
 * (sizedConnection.server.ts). Its message is for the user (searchMessages.ts).
 */
export class RequestTooLargeError extends Error {
  constructor() {
    super(searchTooLargeMessage);
    this.name = 'RequestTooLargeError';
  }
}

/**
 * The number of hits of one search of an `_msearch`. Elasticsearch answers a search that failed
 * with an error in its place; that is a failure here, so that it is not shown, and not kept, as
 * "nothing found". So is an answer that a part of the index did not give: its number is that of
 * the other parts. A search that was not sent (`searchTogether`) has no answer, and no hits.
 */
export function toTotal(response: unknown): number {
  const { error, hits, _shards: shards } = (response ?? {}) as {
    error?: { reason?: string }; hits?: { total?: number | { value: number } }; _shards?: { failed?: number };
  };
  if (error || (shards?.failed ?? 0) > 0) {
    throw new Error(`A count failed: ${error?.reason ?? 'a part of the index did not answer'}`);
  }
  return typeof hits?.total === 'number' ? hits.total : hits?.total?.value ?? 0;
}
