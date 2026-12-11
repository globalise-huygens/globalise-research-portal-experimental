/**
 * As many bytes as the search server takes in the body of a request, zipped as the client sends
 * it (client.server.ts). The server in front of the index answers a larger request with an error
 * page of its own (413), before the index sees it. Measured on 11 December 2026: it takes
 * 1,035,053 bytes and refuses 1,048,853, so its limit is 1 MiB. From 9 to 11 December it took
 * 10,000 bytes only (DECISIONS.md, task 22). What was built for that (requestSize.server.ts)
 * keeps a request under the limit whatever it is: this is the one number to change. It is in a
 * file of its own so that the tests can run with a small one.
 */
export const maxRequestBytes = 1_000_000;
