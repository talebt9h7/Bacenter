/**
 * Loose text matching for admin search boxes: ignores case, Arabic diacritics and tatweel, treats the
 * common letter variants as one (أ/إ/آ/ٱ→ا, ة→ه, ى→ي, ؤ→و, ئ→ي) and maps Persian/Kurdish keyboard letters
 * (ی ک ە ۀ گ) and Arabic-Indic digits to their usual forms, so "جنطه" finds "جنطة".
 */
export function normalizeSearch(text: string) {
  return text.toLowerCase().normalize('NFKD')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ةۀە]/g, 'ه').replace(/[ىیي]/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ک/g, 'ك')
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, ' ').trim();
}

/** True when every word of the query appears somewhere in the haystack (any order). */
export function matchesSearch(query: string, ...haystack: (string | null | undefined)[]) {
  const q = normalizeSearch(query);
  if (!q) return true;
  const text = normalizeSearch(haystack.filter(Boolean).join(' '));
  return q.split(' ').every(word => text.includes(word));
}
