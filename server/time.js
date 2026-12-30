const OFFSET = 5.5 * 3600_000;
const DAY = 86_400_000;

export const istDay = (d = new Date()) => new Date(+d + OFFSET).toISOString().slice(0, 10);
export const istHM = (d = new Date()) => new Date(+d + OFFSET).toISOString().slice(11, 16);
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const monthStart = (day) => `${day.slice(0, 7)}-01`;
export const daysInMonth = (day) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).getUTCDate();
export const ageDays = (iso, now = Date.now()) => Math.floor((now - Date.parse(iso)) / DAY);
export const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s));
