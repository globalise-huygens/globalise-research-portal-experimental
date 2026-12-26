import { holidayHoursNotice, holidayHoursTitle } from './holidayHours.ts';
import './HolidayHoursBanner.css';

export function HolidayHoursBanner() {
  const notice = holidayHoursNotice(new Date());
  if (!notice) {
    return null;
  }
  return (
    <p className="holiday-hours-banner" data-test="holiday-hours-banner" suppressHydrationWarning>
      <strong>{holidayHoursTitle}</strong> {notice}
    </p>
  );
}
