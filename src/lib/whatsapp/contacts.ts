import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { waContacts, waMessages } from '@/db/schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Contact = typeof waContacts.$inferSelect;

/**
 * The person behind a number and/or a WhatsApp id. A customer first known by number who later writes with a
 * hidden number (or the other way round) is joined into one row as soon as both are seen together.
 */
export async function findOrCreateContact(tx: Tx, who: { phone?: string; bsuid?: string; name?: string; username?: string }): Promise<Contact> {
  const phone = who.phone || null, bsuid = who.bsuid || null;
  if (!phone && !bsuid) throw new Error('NO_CONTACT');
  const [byPhone] = phone ? await tx.select().from(waContacts).where(eq(waContacts.phone, phone)).for('update') : [];
  const [byId] = bsuid ? await tx.select().from(waContacts).where(eq(waContacts.bsuid, bsuid)).for('update') : [];
  let row = byPhone ?? byId;
  if (byPhone && byId && byPhone.id !== byId.id) {
    if (byId.phone) await tx.update(waContacts).set({ bsuid: null }).where(eq(waContacts.id, byId.id)); // the id moved to another number
    else {
      await tx.update(waMessages).set({ contactId: byPhone.id }).where(eq(waMessages.contactId, byId.id));
      await tx.delete(waContacts).where(eq(waContacts.id, byId.id));
      const latest = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : a ?? b);
      const newer = (byId.lastMessageAt?.getTime() ?? 0) > (byPhone.lastMessageAt?.getTime() ?? 0) ? byId : byPhone;
      await tx.update(waContacts).set({ unread: byPhone.unread + byId.unread, optedOut: byPhone.optedOut || byId.optedOut, lastInboundAt: latest(byPhone.lastInboundAt, byId.lastInboundAt), lastMessageAt: newer.lastMessageAt, lastPreview: newer.lastPreview, lastDirection: newer.lastDirection }).where(eq(waContacts.id, byPhone.id));
    }
    row = byPhone;
  }
  if (!row) {
    const [created] = await tx.insert(waContacts).values({ phone, bsuid, name: who.name ?? '', username: who.username ?? '' }).onConflictDoNothing().returning();
    if (created) return created;
    const [other] = await tx.select().from(waContacts).where(phone ? eq(waContacts.phone, phone) : eq(waContacts.bsuid, bsuid!)); // made by another request a moment ago
    row = other;
  }
  // The number is only replaced when the row had none; a stored name (from an order) wins over the WhatsApp profile name.
  const patch = { ...(phone && !row.phone ? { phone } : {}), ...(bsuid && row.bsuid !== bsuid ? { bsuid } : {}), ...(who.name && !row.name ? { name: who.name } : {}), ...(who.username && row.username !== who.username ? { username: who.username } : {}) };
  if (!Object.keys(patch).length) return (await tx.select().from(waContacts).where(eq(waContacts.id, row.id)))[0];
  const [updated] = await tx.update(waContacts).set(patch).where(eq(waContacts.id, row.id)).returning();
  return updated;
}
/** Keeps the conversation list in step with the newest message. */
export async function touchContact(tx: Tx | typeof db, id: number, m: { at: Date; preview: string; direction: 'in' | 'out'; unread?: boolean; /** false: does not reopen the 24-hour window (a reaction). */ opens?: boolean }) {
  const preview = m.preview.replace(/\s+/g, ' ').trim().slice(0, 140), iso = m.at.toISOString();
  const newest = sql`(${waContacts.lastMessageAt} is null or ${waContacts.lastMessageAt} <= ${iso}::timestamp)`;
  await tx.update(waContacts).set({
    lastPreview: sql`case when ${newest} then ${preview} else ${waContacts.lastPreview} end`,
    lastDirection: sql`case when ${newest} then ${m.direction} else ${waContacts.lastDirection} end`,
    lastMessageAt: sql`greatest(coalesce(${waContacts.lastMessageAt}, ${iso}::timestamp), ${iso}::timestamp)`,
    ...(m.direction === 'in' && m.opens !== false ? { lastInboundAt: sql`greatest(coalesce(${waContacts.lastInboundAt}, ${iso}::timestamp), ${iso}::timestamp)` } : {}),
    ...(m.unread ? { unread: sql`${waContacts.unread} + 1` } : {}),
  }).where(eq(waContacts.id, id));
}
