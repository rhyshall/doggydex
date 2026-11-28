// Runtime mirror of the current account's server verification, cleared on auth changes.
let audience = 'unknown';

export function classifyBirthDate({ year, month, day }, today = new Date()) {
  if (!/^\d{4}$/.test(String(year)) || !/^\d{1,2}$/.test(String(month)) || !/^\d{1,2}$/.test(String(day))) return null;
  const y = Number(year), m = Number(month), d = Number(day);
  const date = new Date(y, m - 1, d);
  if (y < 1900 || date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d || date > today) return null;
  const age = today.getFullYear() - y - (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d) ? 1 : 0);
  return age < 13 ? 'under13' : age < 18 ? 'teen' : 'adult';
}

export function getAudience() { return audience; }
export function setAudience(value) {
  if (!['unknown', 'under13', 'teen', 'adult'].includes(value)) throw new Error('Invalid age eligibility.');
  audience = value;
}
export function canRequestAudienceAds() { return audience === 'adult'; }
