import { describe, expect, it } from 'vitest';
import { holidayHoursNotice } from './holidayHours';

describe('holiday hours notice', () => {
  it('names both periods before 24 December, 20:00 CET', () => {
    expect(holidayHoursNotice(new Date('2026-12-24T19:59:00+01:00'))).toBe(
      'Search, browsing and the MCP server are available only on 24 December until 20:00 and '
      + 'from 28 to 31 December, daily 08:00–20:00 CET. From 4 January everything works as usual.',
    );
  });

  it('leaves out 24 December once it is over', () => {
    expect(holidayHoursNotice(new Date('2026-12-26T12:00:00+01:00'))).toBe(
      'Search, browsing and the MCP server are available only from 28 to 31 December, '
      + 'daily 08:00–20:00 CET. From 4 January everything works as usual.',
    );
  });

  it('only names 4 January after 31 December, 20:00 CET', () => {
    expect(holidayHoursNotice(new Date('2026-12-31T20:00:00+01:00'))).toBe(
      'Search, browsing and the MCP server are available again from 4 January.',
    );
  });

  it('shows nothing from 4 January, 00:00 CET', () => {
    expect(holidayHoursNotice(new Date('2027-01-03T23:59:00+01:00'))).toBeDefined();
    expect(holidayHoursNotice(new Date('2027-01-04T00:00:00+01:00'))).toBeUndefined();
  });
});
