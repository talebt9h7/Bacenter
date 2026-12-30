import { and, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { db } from '@/db';
import { coupons, customers, media, orders, waCampaigns, waContacts, waMessages } from '@/db/schema';
import { cleanAudience, loadPeople, reachOf } from './audience';
import { graph, uploadHeaderSample, uploadImage } from './client';
import { isConnected, loadConfig, type WaConfig } from './config';
import { findOrCreateContact } from './contacts';
import { processQueue } from './queue';
import { ATTRIBUTION_DAYS, campaignAlarm, campaignComponents, campaignProblem, localPhone, planSends } from './rules';
import { storeBase } from './templates';

export type Campaign = typeof waCampaigns.$inferSelect;
export class CampaignError extends Error {}
/** Texts can be changed before Meta sees them or after it refuses them; an approved text is fixed. */
export const TEXT_OPEN = ['draft', 'rejected'];
const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'زبوننا';

async function jpegOf(image: string) {
  const id = /^\/api\/media\/(\d+)$/.exec(image)?.[1];
  const [row] = id ? await db.select({ data: media.data }).from(media).where(eq(media.id, Number(id))) : [];
  if (!row) throw new CampaignError('الصورة غير موجودة. ارفعها من جديد.');
  try { return await sharp(row.data).rotate().resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 86 }).toBuffer(); }
  catch { throw new CampaignError('الصورة ما تنقرا. جرب صورة ثانية.'); }
}
export async function getCampaign(id: number) { const [c] = await db.select().from(waCampaigns).where(eq(waCampaigns.id, id)); return c ?? null; }

/** Sends the text (and photo) to Meta for approval. */
export async function submitCampaign(config: WaConfig, c: Campaign) {
  if (!isConnected(config)) throw new CampaignError('اربط رقم المتجر أول من إعدادات واتساب.');
  if (!TEXT_OPEN.includes(c.status)) throw new CampaignError('نص الحملة عند Meta أصلاً.');
  const text = { body: c.body, buttonText: c.buttonText, couponCode: c.couponCode, hasImage: !!c.image }, problem = campaignProblem(text);
  if (problem) throw new CampaignError(problem);
  let handle: string | undefined;
  if (c.image) { const up = await uploadHeaderSample(config, await jpegOf(c.image)); if (!up.ok) throw new CampaignError(`ما انرفعت الصورة: ${up.error}`); handle = up.data.h; }
  const template = `ur_camp_${c.id}_${Date.now().toString(36)}`;
  // Reserved first, so Meta's answer always finds its campaign.
  const [claimed] = await db.update(waCampaigns).set({ status: 'review', template, reason: '', updatedAt: new Date() }).where(and(eq(waCampaigns.id, c.id), inArray(waCampaigns.status, TEXT_OPEN))).returning();
  if (!claimed) throw new CampaignError('الحملة تغيرت من مكان ثاني. حدّث الصفحة.');
  const r = await graph<{ status?: string }>(config, `${config.wabaId}/message_templates`, { method: 'POST', json: { name: template, language: 'ar', category: 'MARKETING', components: campaignComponents(text, await storeBase(), handle) } });
  if (!r.ok) { await db.update(waCampaigns).set({ status: c.status, template: null, reason: r.detail || r.error }).where(and(eq(waCampaigns.id, c.id), eq(waCampaigns.status, 'review'))); throw new CampaignError(r.detail ? `${r.error} (${r.detail})` : r.error); }
  if (r.data.status === 'APPROVED') await db.update(waCampaigns).set({ status: 'ready' }).where(and(eq(waCampaigns.id, c.id), eq(waCampaigns.status, 'review')));
}

/** Why a campaign's coupon would disappoint people, or null. */
export async function couponProblem(code: string) {
  if (!code) return null;
  const [c] = await db.select().from(coupons).where(eq(coupons.code, code));
  if (!c) return `كود الخصم ${code} غير موجود.`;
  if (!c.active) return `كود الخصم ${code} متوقف. فعّله من صفحة الكوبونات.`;
  if (c.expiresAt && c.expiresAt < new Date()) return `كود الخصم ${code} انتهى.`;
  if (c.maxUses !== null && c.usedCount >= c.maxUses) return `كود الخصم ${code} خلصت مرات استخدامه.`;
  return null;
}
/** Freezes the list of people and gives each their time. Runs once per campaign, whoever calls it. */
export async function startCampaign(config: WaConfig, id: number) {
  const c = await getCampaign(id);
  if (!c || !['ready', 'scheduled'].includes(c.status)) throw new CampaignError('هذه الحملة مو جاهزة للإرسال.');
  if (config.mode !== 'live') throw new CampaignError('واتساب مو بوضع «شغّال للزباين». شغّله من الإعدادات أول.');
  const coupon = await couponProblem(c.couponCode);
  if (coupon) throw new CampaignError(coupon);
  const { list } = reachOf(await loadPeople(), cleanAudience(c.audience));
  if (!list.length) throw new CampaignError('ماكو أحد يستلم هذه الحملة حالياً: لازم يكون موافق على العروض، وما وصلته حملة خلال أسبوع، وما عنده طلب بالطريق.');
  let imageId = '';
  if (c.image) { const up = await uploadImage(config, await jpegOf(c.image)); if (!up.ok) throw new CampaignError(`ما انرفعت الصورة: ${up.error}`); imageId = up.data.id; }
  const now = new Date(), times = planSends({ sendAt: now, count: list.length, perDay: c.dailyLimit });
  await db.transaction(async tx => {
    const [mine] = await tx.update(waCampaigns).set({ status: 'sending', startedAt: now, reason: '', updatedAt: now }).where(and(eq(waCampaigns.id, id), inArray(waCampaigns.status, ['ready', 'scheduled']))).returning({ id: waCampaigns.id });
    if (!mine) throw new CampaignError('الحملة بدت من قبل.');
    for (const [i, p] of list.entries()) {
      const contactId = p.contactId ?? (await findOrCreateContact(tx, { phone: p.waId, name: p.name })).id;
      await tx.insert(waMessages).values({ contactId, direction: 'out', kind: 'campaign', campaignId: id, type: 'template', category: 'marketing', status: 'queued', dedupeKey: `campaign:${id}:${contactId}`, data: { الاسم: firstName(p.name), الكود: c.couponCode, ...(imageId ? { imageId } : {}) }, sendAfter: times[i], createdAt: now }).onConflictDoNothing();
    }
  });
  return list.length;
}
/** One real message to the shop's own test number, exactly as customers will get it. */
export async function testCampaign(config: WaConfig, c: Campaign) {
  if (!c.template || TEXT_OPEN.includes(c.status) || c.status === 'review') throw new CampaignError('التجربة تصير بعد ما توافق Meta على النص.');
  if (config.mode === 'off') throw new CampaignError('إرسال واتساب متوقف. شغّله من الإعدادات.');
  if (!config.testPhones.length) throw new CampaignError('ضيف رقمك بأرقام التجربة من إعدادات واتساب.');
  let imageId = '';
  if (c.image) { const up = await uploadImage(config, await jpegOf(c.image)); if (!up.ok) throw new CampaignError(`ما انرفعت الصورة: ${up.error}`); imageId = up.data.id; }
  const phone = config.testPhones[0];
  const id = await db.transaction(async tx => { const contact = await findOrCreateContact(tx, { phone }); const [m] = await tx.insert(waMessages).values({ contactId: contact.id, direction: 'out', kind: 'campaign', campaignId: c.id, type: 'template', category: 'marketing', status: 'queued', data: { test: '1', الاسم: firstName(contact.name || 'أحمد'), الكود: c.couponCode, ...(imageId ? { imageId } : {}) } }).returning({ id: waMessages.id }); return m.id; });
  await processQueue({ ids: [id] });
  const [m] = await db.select({ status: waMessages.status, error: waMessages.error }).from(waMessages).where(eq(waMessages.id, id));
  if (['failed', 'skipped', 'queued'].includes(m.status)) throw new CampaignError(m.error || 'ما انرسلت التجربة.');
  return localPhone(phone);
}

const realMessages = sql`${waMessages.kind} = 'campaign' and ${waMessages.data}->>'test' is null`;
/** Starts campaigns whose time has come, stops ones that annoy people, and closes finished ones. */
export async function runCampaigns(config: WaConfig) {
  const due = await db.select({ id: waCampaigns.id }).from(waCampaigns).where(and(eq(waCampaigns.status, 'scheduled'), lte(waCampaigns.sendAt, new Date())));
  for (const { id } of due) {
    try { await startCampaign(config, id); }
    catch (error) { if (!(error instanceof CampaignError)) console.error('Campaign start failed', id, error); await db.update(waCampaigns).set({ status: 'ready', sendAt: null, reason: error instanceof CampaignError ? error.message : 'خطأ داخلي' }).where(and(eq(waCampaigns.id, id), eq(waCampaigns.status, 'scheduled'))); }
  }
  const active = await db.select({ id: waCampaigns.id, couponCode: waCampaigns.couponCode }).from(waCampaigns).where(eq(waCampaigns.status, 'sending'));
  if (!active.length) return;
  const counts = await db.select({
    id: waCampaigns.id, waiting: sql<number>`(count(*) filter (where ${waMessages.status} in ('queued','sending')))::int`,
    sent: sql<number>`(count(*) filter (where ${waMessages.sentAt} >= coalesce(${waCampaigns.resumedAt}, ${waCampaigns.startedAt}) and ${waMessages.status} in ('accepted','sent','delivered','read')))::int`,
    stops: sql<number>`(count(*) filter (where ${waMessages.sentAt} >= coalesce(${waCampaigns.resumedAt}, ${waCampaigns.startedAt}) and ${waContacts.marketing} = 'no' and ${waContacts.marketingAt} >= ${waMessages.sentAt}))::int`,
    failed: sql<number>`(count(*) filter (where ${waMessages.status} = 'failed' and ${waMessages.claimedAt} >= coalesce(${waCampaigns.resumedAt}, ${waCampaigns.startedAt})))::int`,
  }).from(waCampaigns).innerJoin(waMessages, eq(waMessages.campaignId, waCampaigns.id)).innerJoin(waContacts, eq(waContacts.id, waMessages.contactId)).where(and(inArray(waCampaigns.id, active.map(a => a.id)), realMessages)).groupBy(waCampaigns.id);
  for (const { id, couponCode } of active) {
    const s = counts.find(c => c.id === id), alarm = s?.waiting ? campaignAlarm(s) ?? await couponProblem(couponCode) : null;
    if (alarm) await db.update(waCampaigns).set({ status: 'paused', reason: alarm, updatedAt: new Date() }).where(and(eq(waCampaigns.id, id), eq(waCampaigns.status, 'sending')));
    else if (!s?.waiting) await db.update(waCampaigns).set({ status: 'done', finishedAt: new Date(), updatedAt: new Date() }).where(and(eq(waCampaigns.id, id), eq(waCampaigns.status, 'sending')));
  }
}
/** Everything the every-minute job does. */
export async function tick(options: { limit?: number; budgetMs?: number } = {}) {
  const config = await loadConfig();
  if (config.mode !== 'off') await runCampaigns(config);
  const done = await processQueue(options);
  if (config.mode !== 'off') await runCampaigns(config);
  return done;
}
/** Continues a paused campaign. What already happened does not trip the automatic stop again. */
export async function resumeCampaign(id: number) {
  const c = await getCampaign(id);
  if (c?.status !== 'paused') throw new CampaignError('هذه الحملة مو موقوفة.');
  const coupon = await couponProblem(c.couponCode);
  if (coupon) throw new CampaignError(coupon);
  await db.update(waCampaigns).set({ status: 'sending', resumedAt: new Date(), reason: '', updatedAt: new Date() }).where(and(eq(waCampaigns.id, id), eq(waCampaigns.status, 'paused')));
}
/** Stops for good: people who were not reached yet never get it. */
export async function stopCampaign(id: number, by: string) {
  await db.transaction(async tx => {
    const [c] = await tx.update(waCampaigns).set({ status: 'stopped', finishedAt: new Date(), reason: `أوقفها ${by}`, updatedAt: new Date() }).where(and(eq(waCampaigns.id, id), inArray(waCampaigns.status, ['sending', 'paused', 'scheduled', 'ready']))).returning({ id: waCampaigns.id });
    if (!c) throw new CampaignError('الحملة منتهية أصلاً.');
    await tx.update(waMessages).set({ status: 'skipped', error: 'الحملة توقفت' }).where(and(eq(waMessages.campaignId, id), eq(waMessages.status, 'queued')));
  });
}

export type CampaignStats = { total: number; waiting: number; sent: number; delivered: number; read: number; clicked: number; failed: number; skipped: number; stops: number; paid: number; orders: number; revenue: number; direct: number; directRevenue: number };
/**
 * Results. "Direct" orders came through the campaign's button or used its code; the wider number is every order a
 * recipient placed within a week, some of which would have come anyway.
 */
export async function campaignStats(ids: number[]): Promise<Map<number, CampaignStats>> {
  const out = new Map<number, CampaignStats>();
  if (!ids.length) return out;
  const n = (where: ReturnType<typeof sql>) => sql<number>`(count(*) filter (where ${where}))::int`, s = waMessages.status, within = sql.raw(`interval '${ATTRIBUTION_DAYS} days'`);
  const [rows, sales] = await Promise.all([
    db.select({
      id: waMessages.campaignId, total: sql<number>`count(*)::int`, waiting: n(sql`${s} in ('queued','sending')`), sent: n(sql`${s} in ('accepted','sent','delivered','read')`), delivered: n(sql`${s} in ('delivered','read')`), read: n(sql`${s} = 'read'`), clicked: n(sql`${waMessages.clickedAt} is not null`), failed: n(sql`${s} = 'failed'`), skipped: n(sql`${s} = 'skipped'`), paid: n(sql`${waMessages.billable}`),
      stops: n(sql`${waContacts.marketing} = 'no' and ${waContacts.marketingAt} >= ${waMessages.sentAt} and ${waContacts.marketingAt} < ${waMessages.sentAt} + ${within}`),
    }).from(waMessages).innerJoin(waContacts, eq(waContacts.id, waMessages.contactId)).where(and(inArray(waMessages.campaignId, ids), realMessages)).groupBy(waMessages.campaignId),
    db.select({
      id: waMessages.campaignId, orders: sql<number>`count(distinct ${orders.id})::int`, revenue: sql<number>`coalesce(sum(${orders.subtotalCents} - ${orders.discountCents}), 0)::bigint`,
      direct: sql<number>`(count(distinct ${orders.id}) filter (where ${waMessages.clickedAt} <= ${orders.createdAt} or (${waCampaigns.couponCode} <> '' and ${orders.couponCode} = ${waCampaigns.couponCode})))::int`,
      directRevenue: sql<number>`coalesce(sum(${orders.subtotalCents} - ${orders.discountCents}) filter (where ${waMessages.clickedAt} <= ${orders.createdAt} or (${waCampaigns.couponCode} <> '' and ${orders.couponCode} = ${waCampaigns.couponCode})), 0)::bigint`,
    }).from(waMessages).innerJoin(waCampaigns, eq(waCampaigns.id, waMessages.campaignId)).innerJoin(waContacts, eq(waContacts.id, waMessages.contactId))
      .innerJoin(orders, sql`${orders.phone} = '0' || substr(${waContacts.phone}, 4) and ${orders.createdAt} >= ${waMessages.sentAt} and ${orders.createdAt} < ${waMessages.sentAt} + ${within} and ${orders.source} <> 'wholesale' and ${orders.status} not in ('cancelled','returned')`)
      .where(and(inArray(waMessages.campaignId, ids), realMessages, inArray(waMessages.status, ['accepted', 'sent', 'delivered', 'read']))).groupBy(waMessages.campaignId),
  ]);
  for (const r of rows) { const x = sales.find(y => y.id === r.id); out.set(r.id!, { ...r, orders: x?.orders ?? 0, revenue: Number(x?.revenue ?? 0), direct: x?.direct ?? 0, directRevenue: Number(x?.directRevenue ?? 0) }); }
  return out;
}
/** Why some people did not get it, most common first. */
export async function campaignIssues(id: number) {
  const rows = await db.select({ reason: waMessages.error, n: sql<number>`count(*)::int` }).from(waMessages).where(and(eq(waMessages.campaignId, id), realMessages, inArray(waMessages.status, ['failed', 'skipped']))).groupBy(waMessages.error).orderBy(sql`count(*) desc`).limit(6);
  return rows.map(r => ({ reason: r.reason ?? 'سبب غير معروف', n: r.n }));
}
/** When the last waiting message is due, for the campaign page. */
export async function campaignEnd(id: number) {
  const [r] = await db.select({ at: sql<string | null>`max(${waMessages.sendAfter})` }).from(waMessages).where(and(eq(waMessages.campaignId, id), eq(waMessages.status, 'queued')));
  return r?.at ? new Date(`${String(r.at).replace(' ', 'T')}Z`).toISOString() : null;
}
/** One campaign with everything its page shows. */
export async function campaignView(id: number) {
  const [c, stats, issues, end] = await Promise.all([getCampaign(id), campaignStats([id]), campaignIssues(id), campaignEnd(id)]);
  if (!c) return null;
  const iso = (d: Date | null) => d?.toISOString() ?? null;
  return { campaign: { id: c.id, name: c.name, status: c.status, audience: cleanAudience(c.audience), body: c.body, image: c.image, buttonText: c.buttonText, target: c.target, couponCode: c.couponCode, dailyLimit: c.dailyLimit, reason: c.reason, sendAt: iso(c.sendAt), startedAt: iso(c.startedAt), finishedAt: iso(c.finishedAt), createdBy: c.createdBy }, stats: stats.get(id) ?? null, issues, end };
}
export type CampaignView = NonNullable<Awaited<ReturnType<typeof campaignView>>>;
export async function listCampaigns() {
  const rows = await db.select().from(waCampaigns).orderBy(desc(waCampaigns.id)).limit(100), stats = await campaignStats(rows.map(r => r.id));
  return rows.map(c => ({ ...c, stats: stats.get(c.id) ?? null }));
}
/** How permission for offers was given, for the audience page. */
export async function consentSources() {
  const [contacts, older] = await Promise.all([
    db.select({ marketing: waContacts.marketing, source: waContacts.marketingSource, n: sql<number>`count(*)::int` }).from(waContacts).where(sql`${waContacts.marketing} <> ''`).groupBy(waContacts.marketing, waContacts.marketingSource),
    db.select({ n: sql<number>`count(*)::int` }).from(customers).leftJoin(waContacts, sql`${waContacts.phone} = '964' || substr(${customers.phone}, 2)`).where(and(eq(customers.marketingOptIn, true), sql`coalesce(${waContacts.marketing}, '') = ''`)),
  ]);
  const yes: Record<string, number> = {}; let no = 0;
  for (const r of contacts) if (r.marketing === 'yes') yes[r.source] = (yes[r.source] ?? 0) + r.n; else no += r.n;
  if (older[0]?.n) yes.staff = (yes.staff ?? 0) + older[0].n;
  return { yes, no };
}

export type CampaignInput = { name: string; audience: unknown; body: string; image: string; buttonText: string; target: string; couponCode: string; dailyLimit: number };
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/**
 * Creates a campaign or saves changes to one. After Meta has seen the text it is fixed, except the audience and the
 * daily limit, which stay open until sending starts.
 */
export async function saveCampaign(id: number | null, raw: unknown, by: string): Promise<Campaign> {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const name = text(b.name, 80), limit = Math.round(Number(b.dailyLimit));
  if (!name) throw new CampaignError('اكتب اسم للحملة حتى تعرفها بعدين.');
  const open = { name, audience: cleanAudience(b.audience) as unknown as Record<string, unknown>, dailyLimit: Number.isFinite(limit) ? Math.min(2000, Math.max(10, limit)) : 200, updatedAt: new Date() };
  const content = { body: text(b.body, 1000), image: text(b.image, 200), buttonText: text(b.buttonText, 40), target: text(b.target, 200) || '/', couponCode: text(b.couponCode, 40).toUpperCase() };
  if (content.image && !/^\/api\/media\/\d+$/.test(content.image)) throw new CampaignError('ارفع الصورة من جهازك أو اختارها من مكتبة الموقع.');
  if (!/^\/(?!\/)[^\s\\]*$/.test(content.target) || /^\/(admin|api)(\/|$)/.test(content.target)) throw new CampaignError('رابط الزر لازم يكون صفحة من المتجر.');
  const coupon = content.couponCode && await couponProblem(content.couponCode);
  if (!id) { if (coupon) throw new CampaignError(coupon); const [c] = await db.insert(waCampaigns).values({ ...open, ...content, createdBy: by }).returning(); return c; }
  const now = await getCampaign(id);
  if (!now) throw new CampaignError('الحملة غير موجودة.');
  if (!['draft', 'rejected', 'review', 'ready', 'scheduled'].includes(now.status)) throw new CampaignError('الحملة بدت، وما تتعدل بعد.');
  const textOpen = TEXT_OPEN.includes(now.status);
  if (textOpen && coupon) throw new CampaignError(coupon);
  const [c] = await db.update(waCampaigns).set({ ...open, ...(textOpen ? content : {}) }).where(and(eq(waCampaigns.id, id), eq(waCampaigns.status, now.status))).returning();
  if (!c) throw new CampaignError('الحملة تغيرت من مكان ثاني. حدّث الصفحة.');
  return c;
}
/** A new draft with the same message and audience. */
export async function copyCampaign(id: number, by: string) {
  const c = await getCampaign(id);
  if (!c) throw new CampaignError('الحملة غير موجودة.');
  const [n] = await db.insert(waCampaigns).values({ name: `${c.name} (نسخة)`.slice(0, 80), audience: c.audience, body: c.body, image: c.image, buttonText: c.buttonText, target: c.target, couponCode: c.couponCode, dailyLimit: c.dailyLimit, createdBy: by }).returning();
  return n;
}
/** Picks the time a ready campaign starts by itself; null cancels it. */
export async function scheduleCampaign(config: WaConfig, id: number, at: Date | null) {
  if (at) {
    if (config.mode !== 'live') throw new CampaignError('واتساب مو بوضع «شغّال للزباين». شغّله من الإعدادات أول.');
    if (Number.isNaN(at.getTime()) || at.getTime() < Date.now() + 60e3) throw new CampaignError('اختار وقت بعد هسه.');
    if (at.getTime() > Date.now() + 90 * 86400e3) throw new CampaignError('اختار وقت خلال 3 أشهر.');
  }
  const [c] = await db.update(waCampaigns).set({ status: at ? 'scheduled' : 'ready', sendAt: at, reason: '', updatedAt: new Date() }).where(and(eq(waCampaigns.id, id), inArray(waCampaigns.status, at ? ['ready', 'scheduled'] : ['scheduled']))).returning({ id: waCampaigns.id });
  if (!c) throw new CampaignError('هذه الحملة مو جاهزة للجدولة.');
}
