/** Saved replies and reactions: shared by the server and the chat page, so nothing here may need the server. */
/** One emoji (with its skin tone or joined parts), or '' to take the reaction back. */
export const isEmoji = (s: string) => s === '' || (s.length <= 24 && /^(\p{Extended_Pictographic}|\p{Emoji_Component})+$/u.test(s) && /\p{Extended_Pictographic}/u.test(s));
export type QuickReply = { id: string; title: string; text: string };
/** Saved replies as typed by staff → a clean list. */
export function readReplies(value: unknown): QuickReply[] {
  const seen = new Set<string>(), out: QuickReply[] = [];
  for (const v of Array.isArray(value) ? value.slice(0, 60) : []) {
    const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, str = (x: unknown) => typeof x === 'string' ? x : '', title = str(r.title).trim().slice(0, 40), text = str(r.text).replace(/\r/g, '').trim().slice(0, 1000), id = /^[\w-]{1,40}$/.test(str(r.id)) ? str(r.id) : `r${out.length + 1}`;
    if (title && text && !seen.has(id)) { seen.add(id); out.push({ id, title, text }); }
  }
  return out;
}
export const fillReply = (text: string, values: { name?: string; order?: string }) => text.replace(/\{الاسم\}/g, values.name || 'عزيزنا').replace(/\{رقم_الطلب\}/g, values.order || '').replace(/[ \t]{2,}/g, ' ').trim();
