import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import { waCampaigns, waTemplates } from '@/db/schema';
import { getSettings } from '@/lib/settings';
import { graph } from './client';
import type { WaConfig } from './config';
import { bodyProblem, EVENT_DEFS, templateComponents, type TemplateUpdate, type WaEvent } from './rules';

export type Template = typeof waTemplates.$inferSelect;
export const storeBase = async () => ((await getSettings()).canonicalBaseUrl || 'https://ur-leather.shop').replace(/\/$/, '');

/** The text in use for an event: the newest one Meta approved. */
export async function approvedTemplate(event: WaEvent) {
  const [row] = await db.select().from(waTemplates).where(and(eq(waTemplates.event, event), eq(waTemplates.status, 'APPROVED'))).orderBy(desc(waTemplates.version)).limit(1);
  return row ?? null;
}
export async function submitTemplate(config: WaConfig, event: WaEvent, body: string): Promise<{ ok: true; template: Template } | { ok: false; error: string }> {
  const text = body.replace(/\r/g, '').trim(), problem = bodyProblem(event, text);
  if (problem) return { ok: false, error: problem };
  const [{ last }] = await db.select({ last: sql<number>`coalesce(max(${waTemplates.version}), 0)::int` }).from(waTemplates).where(eq(waTemplates.event, event));
  const version = last + 1, name = `ur_${event}_v${version}`, category = EVENT_DEFS[event].category;
  const r = await graph<{ id?: string; status?: string; category?: string }>(config, `${config.wabaId}/message_templates`, { method: 'POST', json: { name, language: 'ar', category, components: templateComponents(event, text, await storeBase()) } });
  if (!r.ok) return { ok: false, error: r.detail ? `${r.error} (${r.detail})` : r.error };
  const [template] = await db.insert(waTemplates).values({ event, version, name, body: text, category: r.data.category || category, status: r.data.status || 'PENDING' }).returning();
  return { ok: true, template };
}
export async function applyTemplateUpdate(u: TemplateUpdate) {
  if (!u.name) return;
  await db.update(waTemplates).set({ ...(u.status ? { status: u.status, reason: u.reason ?? '' } : {}), ...(u.category ? { category: u.category } : {}), updatedAt: new Date() }).where(eq(waTemplates.name, u.name));
  if (!u.status) return;
  const campaign = (from: string[], status: string, reason = '') => db.update(waCampaigns).set({ status, reason, updatedAt: new Date() }).where(and(eq(waCampaigns.template, u.name), inArray(waCampaigns.status, from)));
  if (u.status === 'APPROVED') await campaign(['review'], 'ready');
  else if (u.status === 'REJECTED') await campaign(['review', 'ready', 'scheduled'], 'rejected', u.reason || 'رفضته Meta');
  else if (['PAUSED', 'DISABLED'].includes(u.status)) { await campaign(['sending'], 'paused', 'Meta أوقفت نص الحملة لأن زباين بلغوا عنه أو حظروا الرقم.'); await campaign(['ready', 'scheduled'], 'rejected', 'Meta أوقفت هذا النص.'); }
}
/** Reads the current state of our texts from Meta (in case a webhook was missed). */
export async function syncTemplates(config: WaConfig) {
  const [events, campaigns] = await Promise.all([db.select({ name: waTemplates.name }).from(waTemplates), db.select({ name: waCampaigns.template }).from(waCampaigns)]);
  const ours = new Set([...events, ...campaigns].map(t => t.name).filter(Boolean));
  if (!ours.size) return { ok: true as const };
  const r = await graph<{ data?: { name: string; status: string; category: string; rejected_reason?: string }[] }>(config, `${config.wabaId}/message_templates?fields=name,status,category,rejected_reason&name=ur_&limit=200`);
  if (!r.ok) return { ok: false as const, error: r.error };
  for (const t of r.data.data ?? []) if (ours.has(t.name)) await applyTemplateUpdate({ name: t.name, status: t.status, category: t.category, reason: t.rejected_reason && t.rejected_reason !== 'NONE' ? t.rejected_reason : '' });
  return { ok: true as const };
}
