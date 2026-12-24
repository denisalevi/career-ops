// Per-install "always keep" words (nightly.config.json "always_keep"): a role whose title
// or place contains one is never dropped for its location, neither by the nightly triage
// nor by the closed-posting gate. Case-insensitive, accents ignored, whole words.
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function alwaysKeepMatcher(list = []) {
  const words = (Array.isArray(list) ? list : []).map((w) => fold(w).trim()).filter(Boolean);
  if (!words.length) return () => '';
  const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${words.map(esc).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'u');
  return (...texts) => { const m = re.exec(fold(texts.join(' | '))); return m ? m[1] : ''; };
}
// A triage reason that is about where the role is.
export const LOCATION_REASON = /\b(locat|region|country|countries|outside|europe|us\b|u\.s\.|usa|united states|canada|latin|asia|india|china|japan|australia|africa|remote|on-?site|relocat)/i;
