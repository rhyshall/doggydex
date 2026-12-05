// Substrings are reserved for unambiguous abusive roots. Ambiguous terms
// require boundaries or an all-offensive compound, preserving legitimate names.
// scripts/generate-username-rules.cjs generates the matching server policy.
export const INAPPROPRIATE_USERNAME_MESSAGE = 'This username contains inappropriate language. Please choose another.';
export const INVALID_USERNAME_ERROR_CODE = 'username/invalid';
export const USERNAME_FORMAT_MESSAGE = 'Trainer Name must be 3–25 characters, using letters, numbers, underscores, or hyphens.';

const abusiveRoots = [
  'fuck', 'phuck', 'bitch', 'biatch', 'bytch', 'btch', 'skank',
  'nigger', 'nigga', 'faggot', 'fagot', 'porn', 'hentai', 'blowjob', 'handjob',
  'cumshot', 'rimjob', 'gangbang', 'swastika', 'heilhitler', 'siegheil',
  'whitepower', 'whitesupremacist', 'whitesupremacy', 'neonazi', 'kukluxklan',
  'killall', 'killyourself', 'gasthejews', 'gasjews',
];
const offensiveWords = [
  'fuk', 'fuker', 'fukers', 'fukker', 'fukking', 'fuking', 'fuq',
  'ass', 'asses', 'asshole', 'assholes', 'arsehole', 'arseholes',
  'bastard', 'bastards', 'bullshit', 'shit', 'shits', 'shitty', 'shitting',
  'bitch', 'bitches', 'bitchy', 'bitching', 'skank', 'skanks', 'skanky',
  'cunt', 'cunts', 'twat', 'twats', 'slut', 'sluts', 'slutty', 'whore', 'whores',
  'retard', 'retards', 'retarded', 'retarding', 'tard', 'tards',
  'semen', 'cum', 'cumming', 'dick', 'dicks', 'cock', 'cocks', 'pussy', 'pussies',
  'penis', 'penises', 'vagina', 'vaginas', 'sex', 'sexy', 'sexual', 'sexually',
  'horny', 'horni', 'hornier', 'horniest', 'anal', 'anus', 'anuses',
  'rape', 'rapes', 'raping', 'rapist', 'rapists', 'molester', 'molesters',
  'dildo', 'dildos', 'orgasm', 'orgasms', 'orgasmic', 'boner', 'boners',
  'masturbate', 'masturbation', 'ejaculate', 'ejaculation', 'pedophile', 'paedophile',
  'nazi', 'nazis', 'hitler', 'kkk', 'fag', 'fags', 'dyke', 'dykes',
  'tranny', 'trannies', 'kike', 'kikes', 'chink', 'chinks', 'spic', 'spics',
  'coon', 'coons', 'gook', 'gooks', 'wetback', 'wetbacks',
];
// RE2-compatible repetition handles biiiitch without collapsing legitimate
// doubled letters (Niger is not the same word as the racial slur).
const repeated = word => [...word].map(letter => `${letter}+`).join('');
export const BLOCKED_USERNAME_PATTERN = `.*(${abusiveRoots.map(repeated).join('|')}).*`;
export const BLOCKED_USERNAME_TOKEN_PATTERN = `(^|.*[^a-z0-9])(${offensiveWords.map(repeated).join('|')})+([^a-z0-9].*|$)`;
const blocked = new RegExp(BLOCKED_USERNAME_PATTERN);
const tokens = new RegExp(BLOCKED_USERNAME_TOKEN_PATTERN);

export function normalizeUsernameForModeration(value) {
  // Compatibility characters, accents and invisible formatting are normalized
  // for moderation, but still rejected by the separate ASCII storage policy.
  return String(value ?? '').normalize('NFKD').toLowerCase()
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/0/g, 'o').replace(/[1!|]/g, 'i').replace(/3/g, 'e')
    .replace(/[4@]/g, 'a').replace(/[5$]/g, 's').replace(/[7+]/g, 't')
    .replace(/8/g, 'b').replace(/9/g, 'g');
}

export function isInappropriateUsername(value) {
  // Bound regex work; longer inputs always fail the format policy.
  if (typeof value !== 'string' || value.length > 256) return false;
  const lower = value.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{Cf}]/gu, '');
  const canonical = normalizeUsernameForModeration(value);
  // Treat leading/trailing digits as decorations as well as substitutions, but
  // not as interior word boundaries (Assass1n must remain a legitimate name).
  const unnumbered = lower.replace(/^[0-9]+|[0-9]+$/g, '');
  return [lower, canonical, unnumbered, normalizeUsernameForModeration(unnumbered)].some(name => {
    const compact = name.replace(/[^a-z0-9]/g, '');
    return blocked.test(compact) || tokens.test(name) || tokens.test(compact);
  });
}

export function getUsernameValidationError(value) {
  // Inspect original input before format checks or sanitization, so evasion
  // attempts receive the same friendly message on every form.
  if (isInappropriateUsername(value)) return INAPPROPRIATE_USERNAME_MESSAGE;
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{3,25}$/.test(value)) return USERNAME_FORMAT_MESSAGE;
  return null;
}
