import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { customers, waContacts } from '@/db/schema';
import { findOrCreateContact } from './contacts';
import { localPhone, toWaId } from './rules';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type ConsentSource = 'button' | 'keyword' | 'checkout' | 'whatsapp' | 'staff';
/**
 * Records whether someone wants offers. What a person says themselves on WhatsApp always wins: neither the
 * checkout box (anyone can type a number there) nor staff can turn a personal "no" back into a "yes".
 */
export async function setMarketing(tx: Tx, contact: typeof waContacts.$inferSelect, yes: boolean, source: ConsentSource) {
  const ownNo = contact.marketing === 'no' && contact.marketingSource !== 'staff';
  if (yes && ownNo && (source === 'checkout' || source === 'staff')) return false;
  await tx.update(waContacts).set({ marketing: yes ? 'yes' : 'no', marketingAt: new Date(), marketingSource: source }).where(eq(waContacts.id, contact.id));
  const phone = localPhone(contact.phone ?? '');
  if (phone) await tx.update(customers).set({ marketingOptIn: yes, updatedAt: new Date() }).where(eq(customers.phone, phone));
  return true;
}
export async function setMarketingByPhone(phone: string, yes: boolean, source: ConsentSource) {
  const waId = toWaId(phone);
  if (!waId) return false;
  return db.transaction(async tx => setMarketing(tx, await findOrCreateContact(tx, { phone: waId }), yes, source));
}
/** Who agreed: the person's own answer, or the older switch on the customer page when they never answered. */
export const consentSql = sql<boolean>`(${waContacts.optedOut} is not true and (${waContacts.marketing} = 'yes' or (coalesce(${waContacts.marketing}, '') = '' and ${customers.marketingOptIn} is true)))`;
