export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatDateUTC(date) {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function parseDateUTC(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function getMonthRange(year, month) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${year}-${pad2(month)}-01`,
    endDate: `${year}-${pad2(month)}-${pad2(daysInMonth)}`,
    daysInMonth,
  };
}

export function enumerateDates(startDate, endDate) {
  const result = [];
  let cursor = parseDateUTC(startDate);
  const end = parseDateUTC(endDate);
  while (cursor <= end) {
    result.push(formatDateUTC(cursor));
    cursor = new Date(cursor.getTime() + 86400000);
  }
  return result;
}

export function isWeekend(dateStr, workweekType = 'mon_fri') {
  const day = parseDateUTC(dateStr).getUTCDay();
  if (workweekType === 'mon_sat') {
    return day === 0; // Sunday only
  }
  return day === 0 || day === 6; // Saturday & Sunday
}

export function getWorkingDaysInMonth(year, month, holidayDates = [], workweekType = 'mon_fri') {
  const holidaySet = holidayDates instanceof Set ? holidayDates : new Set(holidayDates);
  const { startDate, endDate } = getMonthRange(year, month);
  const workingDates = enumerateDates(startDate, endDate).filter(
    (d) => !isWeekend(d, workweekType) && !holidaySet.has(d)
  );
  return { workingDates, count: workingDates.length };
}

export function countWorkingDaysBetween(startDate, endDate, holidayDates = [], workweekType = 'mon_fri') {
  const holidaySet = holidayDates instanceof Set ? holidayDates : new Set(holidayDates);
  return enumerateDates(startDate, endDate).filter(
    (d) => !isWeekend(d, workweekType) && !holidaySet.has(d)
  ).length;
}
