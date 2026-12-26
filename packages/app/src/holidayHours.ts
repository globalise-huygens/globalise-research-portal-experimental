// The hours over the holidays of 2026 in which the search, browsing and the MCP server run.
// All times are CET (UTC+1). A period leaves the banner once it is over; the banner goes once
// everything runs as usual again.

type OpenPeriod = { end: string; text: string };

const openPeriods: OpenPeriod[] = [
  { end: '2026-12-24T20:00:00+01:00', text: 'on 24 December until 20:00' },
  { end: '2026-12-31T20:00:00+01:00', text: 'from 28 to 31 December, daily 08:00–20:00' },
];

const backAsUsual = '2027-01-04T00:00:00+01:00';

const services = 'Search, browsing and the MCP server';

export const holidayHoursTitle = 'Limited availability over the holidays.';

/** The text of the banner at the time `now`, or undefined when there is none to show. */
export function holidayHoursNotice(now: Date): string | undefined {
  if (now >= new Date(backAsUsual)) {
    return undefined;
  }
  const periods = openPeriods
    .filter(({ end }) => now < new Date(end))
    .map(({ text }) => text);
  if (!periods.length) {
    return `${services} are available again from 4 January.`;
  }
  return `${services} are available only ${periods.join(' and ')} CET. `
    + 'From 4 January everything works as usual.';
}
