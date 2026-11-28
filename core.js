export const CATEGORIES = [
  { id: 'family', label: 'Family' },
  { id: 'close', label: 'Close friends' },
  { id: 'friends', label: 'Friends' },
  { id: 'partner', label: 'Partner' },
  { id: 'other', label: 'Other' },
];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const STORAGE_KEY = 'dayglow.birthdays.v1';
export const THEME_KEY = 'dayglow.theme.v1';
export const CUSTOM_THEME_KEY = 'dayglow.custom-palette.v1';
export const DEFAULT_THEME = 'synthwave';
export const THEMES = ['synthwave', 'cyberpunk', 'bladerunner', 'custom'];
export const DEFAULT_CUSTOM_PALETTE = Object.freeze({
  bg: '#15101f', panel: '#20182d', text: '#f6ebff', muted: '#b4a1c4',
  accent: '#f5a0e2', line: '#42314f', family: '#f7c477', close: '#f291d1',
  friends: '#7ddce8', partner: '#b69afa', other: '#a6cbb5',
});
export function validatePalette(value) {
  if (!value || typeof value !== 'object') throw new Error('Choose a color for every palette field.');
  const palette = {};
  for (const key of Object.keys(DEFAULT_CUSTOM_PALETTE)) {
    if (typeof value[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(value[key])) throw new Error('Use six-digit hex colors, such as #f291d1.');
    palette[key] = value[key].toLowerCase();
  }
  return palette;
}
const rgb = hex => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16));
const mix = (a, b, amount) => '#' + rgb(a).map((v, i) => Math.round(v * (1 - amount) + rgb(b)[i] * amount).toString(16).padStart(2, '0')).join('');
export function luminance(hex) {
  const channels = rgb(hex).map(value => { const s = value / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
export function contrastRatio(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function paletteTokens(value) {
  const palette = validatePalette(value);
  return {
    ...palette,
    raised: mix(palette.panel, palette.text, 0.06),
    cell: mix(palette.panel, palette.text, 0.1),
    'accent-ink': contrastRatio(palette.accent, '#000000') >= contrastRatio(palette.accent, '#ffffff') ? '#000000' : '#ffffff',
  };
}
export const daysInMonth = (year, month) => new Date(year, month, 0).getDate();
export const categoryLabel = id => CATEGORIES.find(c => c.id === id)?.label || 'Other';
export function validateRecord(record) {
  if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id || record.id.length > 100 || typeof record.name !== 'string' || !record.name.trim() || record.name.length > 80) throw new Error('Every birthday needs a name of 1–80 characters and a valid ID.');
  if (!Number.isInteger(record.month) || record.month < 1 || record.month > 12 || !Number.isInteger(record.day) || record.day < 1 || record.day > daysInMonth(2000, record.month)) throw new Error('Please choose a valid birthday.');
  if (record.year !== null && (!Number.isInteger(record.year) || record.year < 1000 || record.year > new Date().getFullYear() || record.day > daysInMonth(record.year, record.month))) throw new Error('Please enter a valid birth year, or leave it blank.');
  if (!CATEGORIES.some(c => c.id === record.category) || typeof record.note !== 'string' || record.note.length > 1000) throw new Error('Please check the relationship and note (maximum 1,000 characters).');
  return { id: record.id, name: record.name.trim(), month: record.month, day: record.day, year: record.year, category: record.category, note: record.note.trim() };
}
export function validateBackup(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.birthdays) || data.birthdays.length > 10000) throw new Error('Choose a Birthdays JSON backup (version 1, up to 10,000 birthdays).');
  const records = data.birthdays.map(validateRecord);
  if (new Set(records.map(r => r.id)).size !== records.length) throw new Error('This backup contains duplicate record IDs.');
  return records;
}
export function observedDate(person, year) {
  return new Date(year, person.month - 1, Math.min(person.day, daysInMonth(year, person.month)));
}
export function nextBirthday(person, today = new Date()) {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let date = observedDate(person, start.getFullYear());
  if (date < start) date = observedDate(person, start.getFullYear() + 1);
  // UTC day arithmetic avoids 23/25-hour days around daylight saving changes.
  const days = Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000);
  return { date, days, age: person.year === null ? null : date.getFullYear() - person.year };
}
export function sortUpcoming(records, today = new Date()) {
  return [...records].sort((a, b) => nextBirthday(a, today).days - nextBirthday(b, today).days || a.name.localeCompare(b.name));
}
export function mergeRecords(existing, incoming) {
  const result = [...existing];
  for (const person of incoming) {
    const samePerson = result.find(p => p.id === person.id || (p.name.toLocaleLowerCase() === person.name.toLocaleLowerCase() && p.month === person.month && p.day === person.day));
    // A merge preserves records already on the device; it never silently replaces edits.
    if (!samePerson) result.push(person);
  }
  return result;
}
